import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, TextDecoder } from 'node:util';
import { assistedNote, assistedRecordKey, exposedFamilyNote, hasAssistanceMarker, hasDirectAssistance,
  invalidAssistanceMarker, isAssistanceExposure } from '../scripts/assistance-markers.mjs';
import { assessmentCount } from '../scripts/assessment-policy.mjs';
import { exposureKeys, readJsonl, validateDataset } from '../scripts/validate.mjs';
import { emptyTruth, fields, newRecord, setAssessment } from './model.mjs';
import { openStorage, workspacePath } from './storage.mjs';
import { planImport } from './batch-import.mjs';
import { applyProposal, assistanceExposure, checkBundle, checkProposal, exposureEvent, proposalContext,
  requireProposalIdentity, retainExposureIdentities } from './proposals.mjs';

export const schema = JSON.parse(new TextDecoder('utf-8', { fatal: true })
  .decode(readFileSync(new URL('../schema/record.v1.schema.json', import.meta.url))));
const load = path => readJsonl(fileURLToPath(new URL(path, import.meta.url)));
const categories = schema.definitions.category.enum;
const statements = schema.definitions.statement.enum;
const cells = categories.flatMap(category => statements.map(statement => [category, statement]));
const idPattern = new RegExp(schema.definitions.id.pattern, 'u');
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u;
const fixtureNames = [
  'Direct finding and Unicode', 'Direct and precautionary milk', 'Ambiguous ingredient',
  'Complete disclosure with no findings', 'Partial disclosure', 'Missing ingredient data',
  'Multiple source representations', 'Precautionary warning across array entries',
];

const asRows = (values, id) => values.map(value => ({ value, origin: value?.[id] ?? 'draft' }));
const fail = (message, status = 400, code) => { throw Object.assign(new Error(message), { status, code }); };

function draftShapeIssues(issues, record) {
  return issues.filter(({ code, at }) => {
    if (code !== 'schema' || !/\((type|required|additionalProperties|enum|const)\)$/u.test(at)) return false;
    const event = /^\/ground_truth\/(findings|absence_claims)\/(\d+)\/(category_id|statement|scope) \(enum\)$/u.exec(at);
    return !event || record.ground_truth[event[1]][Number(event[2])][event[3]] !== null;
  });
}

function validateDraftShape(record, mode) {
  return draftShapeIssues(validateDataset({ records: asRows([record], 'sample_id'), sources: [],
    exposure: [], mode }), record);
}

function fixtureRows() {
  return [
    ...load('../fixtures/source-manifest.jsonl').map(({ value }) => ({ type: 'source', source: value, notes: '' })),
    ...load('../fixtures/valid.jsonl').map(({ value }, index) => {
      for (const [category, statement] of cells) {
        if (!value.ground_truth.assessments.some(cell => cell.category_id === category && cell.statement === statement)) {
          setAssessment(value, category, statement, value.ground_truth.default_assessment);
        }
      }
      return {
        type: 'record', id: value.sample_id, name: fixtureNames[index], fixture: true,
        draft: value, history: [], blind: null, completed: value,
      };
    }),
  ];
}

function startupCheck(rows, mode) {
  const [header, ...entries] = rows;
  if (header?.type !== 'workspace' || header.version !== 1 || header.mode !== mode ||
      !Number.isSafeInteger(header.revision) || header.revision < 0 ||
      (mode === 'demo' ? header.datasetVersion !== 'example-only' : !semver.test(header.datasetVersion))) {
    throw new Error('Workspace metadata is invalid or belongs to a different mode. Use a separate directory.');
  }
  const keys = new Set();
  const sources = [];
  const completed = [];
  const validationMode = mode === 'demo' ? 'illustrative' : 'working';
  for (const entry of entries) {
    const id = entry?.type === 'source' ? entry.source?.source_id : entry?.id;
    if (!['record', 'source'].includes(entry?.type) || typeof id !== 'string' || !idPattern.test(id) ||
        keys.has(`${entry.type}:${id}`)) throw new Error('Workspace contains an invalid or duplicate row. Inspect the backup.');
    keys.add(`${entry.type}:${id}`);
    if (entry.type === 'source') {
      if ((entry.source.kind === 'illustrative') !== (mode === 'demo') || typeof entry.notes !== 'string' ||
          (mode === 'research' && entry.source.representation === 'ingredientsTextRu' && entry.source.origin !== 'source_provided')) {
        throw new Error('Workspace contains an invalid source row. Inspect the backup.');
      }
      sources.push(entry.source);
      continue;
    }
    if (!Array.isArray(entry.history) || typeof entry.name !== 'string' || !entry.draft ||
        (entry.blind !== null && (!entry.blind?.record || entry.history.length !== 1)) ||
        (entry.fixture && mode !== 'demo')) {
      throw new Error('Workspace contains an invalid annotation row. Inspect the backup.');
    }
    const check = [entry.draft, ...entry.history.map(pass => pass?.record)];
    if (entry.blind) check.push(entry.blind.record);
    if (entry.completed) {
      check.push(entry.completed);
      completed.push(entry.completed);
    }
    for (const record of check) {
      if (record?.sample_id !== id || record.dataset_version !== header.datasetVersion ||
          record.record_kind !== (mode === 'demo' ? 'illustrative' : 'research') || record.split !== null ||
          validateDraftShape(record, validationMode).length) {
        throw new Error('Workspace contains an invalid annotation row. Inspect the backup.');
      }
    }
  }
  const openView = header.proposalView;
  if (openView !== undefined && (mode !== 'research' || !openView ||
      typeof openView.token !== 'string' || !/^[0-9a-f-]{36}$/u.test(openView.token) ||
      !entries.some(entry => entry.type === 'record' && entry.id === openView.id && entry.assistance?.viewed) ||
      entries.some(entry => entry.blind))) {
    throw new Error('Workspace proposal-view state is invalid. Inspect the backup.');
  }
  if (entries.some(entry => entry.assistance && !Array.isArray(entry.assistance.exposures))) {
    throw new Error('Workspace assistance history is invalid. Inspect the backup.');
  }
  const issues = validateDataset({ records: asRows(completed, 'sample_id'), sources: asRows(sources, 'source_id'),
    exposure: asRows(assistanceExposure(entries), 'exposure_id'), mode: validationMode });
  if (issues.some(issue => issue.code !== 'empty_dataset')) throw new Error('Saved records or source links failed validation. Inspect the backup.');
}

const phase = entry => entry.fixture ? 'synthetic fixture' : entry.blind ? 'blind review draft' :
  (entry.history.at(-1)?.kind === 'adjudication' ? 'adjudicated' : entry.history.length > 1 ?
    (entry.completed ? 'reviewed' : 'reconciliation required') : entry.history.length ? 'first pass saved' : 'draft');

function equivalent(left, right) {
  const truth = record => ({
    ...record.ground_truth,
    assessments: [...record.ground_truth.assessments].sort((a, b) =>
      `${a.category_id}/${a.statement}`.localeCompare(`${b.category_id}/${b.statement}`)),
  });
  return isDeepStrictEqual(truth(left), truth(right)) && isDeepStrictEqual(
    [left.quality.status, left.quality.ingredients, left.quality.warnings, left.quality.source_conflict, left.input.reviewed_language],
    [right.quality.status, right.quality.ingredients, right.quality.warnings, right.quality.source_conflict, right.input.reviewed_language],
  );
}

function linkIds(record) {
  return [record.provenance.primary_source_id, ...Object.values(record.provenance.representation_source_ids)];
}

function reconciliationDraft(record, mode) {
  const draft = structuredClone(record);
  if (mode === 'research') {
    Object.assign(draft.annotation, { status: 'draft', passes: [], adjudication: null });
  }
  return draft;
}

export async function openWorkspace({ path, mode, datasetVersion, developmentImport, developmentAssistance, clearClosedProposalView }) {
  if (!['research', 'demo'].includes(mode)) fail('Choose demo or research mode.');
  if (clearClosedProposalView && !developmentAssistance) fail('Proposal-view recovery requires an authorized development workspace.');
  const development = developmentAssistance ?? developmentImport;
  if (development !== undefined) {
    if (mode !== 'research' || !['development_only', 'synthetic_demo'].includes(development) ||
        (developmentImport !== undefined && developmentImport !== development)) fail('Invalid development workspace mode.');
    const blocked = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'TazaScanResearch', 'TAZA-13-pilot');
    const insideBlocked = candidate => {
      if (!blocked || typeof candidate !== 'string' || !isAbsolute(candidate)) return false;
      const subpath = relative(blocked, candidate);
      return !isAbsolute(subpath) && subpath !== '..' && !subpath.startsWith(`..${sep}`);
    };
    if (insideBlocked(path) || insideBlocked(await workspacePath(path, mode))) fail('The protected pilot workspace is outside development scope.');
  }
  const registered = load('../sources/exposure-register.jsonl');
  const storage = await openStorage(path, mode);
  let rows;
  try {
    rows = await storage.read();
    if (!rows) {
      const version = mode === 'demo' ? 'example-only' : datasetVersion;
      if (mode === 'research' && (typeof version !== 'string' || !semver.test(version))) {
        fail('Set an approved --dataset-version (for example 0.1.0) when creating a research workspace.');
      }
      rows = [{ type: 'workspace', version: 1, mode, revision: 0, datasetVersion: version },
        ...(mode === 'demo' ? fixtureRows() : [])];
      await storage.write(rows);
    }
    startupCheck(rows, mode);
    if (development && ((development === 'synthetic_demo') !== (rows[0].datasetVersion === '0.0.0') ||
        (rows[0].collectionClassification && rows[0].collectionClassification !== development) ||
        (rows.length > 1 && (developmentAssistance || development === 'synthetic_demo') &&
          rows[0].collectionClassification !== development))) {
      fail('Use a separate workspace with matching development classification. Synthetic workspaces require dataset version 0.0.0.');
    }
    if (mode === 'research' && datasetVersion && datasetVersion !== rows[0].datasetVersion) {
      fail('The configured dataset version differs from this workspace.');
    }
    if (clearClosedProposalView && rows[0].proposalView) {
      const next = structuredClone(rows);
      delete next[0].proposalView;
      await storage.write(next, rows);
      rows = next;
    }
  } catch (error) {
    await storage.close();
    throw error;
  }
  const modeFor = mode === 'demo' ? 'illustrative' : 'working';
  const sourcesIn = state => state.filter(row => row.type === 'source');
  const recordsIn = state => state.filter(row => row.type === 'record');
  const completedIn = state => recordsIn(state).map(row => row.completed).filter(Boolean);
  const getRecord = (state, id) => recordsIn(state).find(row => row.id === id);
  const blindActive = state => recordsIn(state).some(row => row.blind);
  const registeredAssistance = async () => [...(mode === 'demo' ? [] : registered), ...await storage.exposure()]
    .map(row => row.value).filter(isAssistanceExposure);
  const assistanceRelationship = (state, entry, sidecar = [], record = entry.draft) => {
    if (entry.assistance?.exposures.length || hasDirectAssistance(entry.draft) ||
        sidecar.some(event => event.provenance.includes(assistedRecordKey(entry.id)))) return assistedNote;
    const keys = new Set([entry.draft, record].flatMap(value => exposureKeys({
      barcodes: [value.product.barcode].filter(Boolean), product_ids: [value.product.id].filter(Boolean),
      source_ids: linkIds(value).filter(Boolean), group_ids: [value.group_id].filter(Boolean), ingredients_texts: [], ingredient_arrays: [],
    })));
    return hasAssistanceMarker(entry.draft) || [...assistanceExposure(state), ...sidecar].some(event =>
      exposureKeys(event).some(key => keys.has(key))) ? exposedFamilyNote : null;
  };

  function withAssistanceNote(record, marker) {
    const notes = record.annotation.notes.filter(note => note !== assistedNote && note !== exposedFamilyNote);
    return { ...record, annotation: { ...record.annotation, notes: marker ? [...notes, marker] : notes } };
  }

  function summary() {
    const blind = blindActive(rows);
    const records = recordsIn(rows).filter(row => !blind || row.blind);
    return {
      mode, revision: rows[0].revision, datasetVersion: rows[0].datasetVersion,
      blind,
      ...(developmentImport && !blind ? { developmentImport } : {}),
      records: records.map(row => {
        const record = row.blind?.record ?? row.draft;
        return { id: row.id, name: row.name, phase: phase(row),
          language: (record.input.reviewed_language === 'und' ? record.input.ingredientsTextOriginalLanguage ?? 'und'
            : record.input.reviewed_language).toLowerCase().split('-')[0],
          assessed: assessmentCount(record) };
      }),
      sources: sourcesIn(rows).map(row => ({ source: row.source, notes: blind ? '' : row.notes })),
    };
  }

  function display(id) {
    const entry = getRecord(rows, id);
    if (!entry) fail('Record not found.', 404);
    const blind = entry.blind;
    if (blindActive(rows) && !blind) fail('Only the active blind draft is available during blind review.', 403);
    const context = developmentAssistance && !blind && !entry.history.length && entry.collectionImport
      ? proposalContext(entry.draft, sourcesIn(rows)) : null;
    return {
      id, revision: rows[0].revision, name: entry.name, phase: phase(entry), fixture: !!entry.fixture,
      record: blind?.record ?? entry.draft,
      history: blind ? [] : entry.history,
      reviewKind: blind?.kind ?? null,
      ...(!blind ? { assistance: assistanceRelationship(rows, entry) } : {}),
      ...(context ? { proposalContext: context, hasProposals: Boolean(entry.assistance?.bundle) } : {}),
    };
  }

  async function validate(state, records, sources = sourcesIn(state).map(row => row.source), validationMode = modeFor, blindDraft = false) {
    const exposure = [...(mode === 'demo' ? [] : registered), ...await storage.exposure()];
    return validateDataset({
      records: asRows(records, 'sample_id'), sources: asRows(sources, 'source_id'),
      exposure: blindDraft ? exposure.filter(row => !isAssistanceExposure(row.value)) :
        [...exposure, ...asRows(assistanceExposure(state), 'exposure_id')], mode: validationMode,
    });
  }

  function draftDiagnostics(record) {
    return cells.filter(([category, statement]) => !record.ground_truth.assessments.some(cell =>
      cell.category_id === category && cell.statement === statement))
      .map(([category, statement]) => ({ origin: record.sample_id, code: 'unassessed_cell', at: `${category}/${statement}` }));
  }

  function checkStoredRecord(record, current) {
    if (!record || record.sample_id !== current.sample_id || record.schema_version !== current.schema_version ||
        record.dataset_version !== current.dataset_version || record.taxonomy_version !== current.taxonomy_version ||
        record.annotation_guideline_version !== current.annotation_guideline_version ||
        record.record_kind !== current.record_kind || record.split !== null) fail('Record identity, versions and split are fixed.');
  }

  async function candidate(state, entry, record) {
    const issues = await validate(state, [...completedIn(state).filter(value => value.sample_id !== entry.id), record]);
    return [...issues, ...draftDiagnostics(record)];
  }

  function requireClean(issues) {
    if (issues.length) throw Object.assign(new Error('Resolve validation issues before continuing.'), { status: 422, issues });
  }

  function checkReviewer(kind, reviewer, first) {
    if (typeof reviewer !== 'string' || !/^(?:ann|rev)-[0-9]{2,}$/u.test(reviewer)) {
      fail('Enter a reviewer pseudonym such as ann-01 or rev-02.');
    }
    if (kind === 'second' && reviewer !== first.reviewer_id) fail('A second pass uses the first annotator’s pseudonym.');
    if (kind === 'independent' && reviewer === first.reviewer_id) fail('An independent pass requires a distinct human reviewer.');
  }

  function reviewedPass(kind, reviewer, date, first, history) {
    checkReviewer(kind, reviewer, first);
    const validDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(date) &&
      !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
    if (!validDate || history.some(pass => date < pass.date)) fail('Enter a valid completion date on or after prior passes.');
    return { kind, reviewer_id: reviewer, date };
  }

  function freezeInputs(record, base) {
    const frozen = value => [value.group_id, value.stratum, value.product, value.provenance,
      ...fields.map(field => value.input[field]), value.input.representation_languages, value.input.ingredientsTextOriginalLanguage];
    if (!isDeepStrictEqual(frozen(record), frozen(base))) fail('Captured inputs and source links are frozen after the first pass.');
  }

  let importPreview;

  async function updateProposals(next, entry, body) {
    if (!developmentAssistance || blindActive(next)) fail('Proposals are unavailable in this workspace state.', 403);
    if (!entry?.collectionImport || entry.history.length) fail('Proposals require an imported unsigned development draft.', 403);
    const context = proposalContext(entry.draft, sourcesIn(next));
    const assistance = entry.assistance ??= { exposures: [] };
    const { action } = body;
    const proposalView = next[0].proposalView;
    if (action === 'import-proposals') {
      checkBundle(body.bundle, developmentAssistance, context, entry.draft, schema.definitions);
      if (assistance.exposures.length >= 30) fail('This draft reached the proposal bundle exposure limit.');
      assistance.bundle = body.bundle;
      assistance.decisions = {};
      assistance.viewed = false;
      return {};
    }
    if (!assistance.bundle) fail('No proposal bundle has been imported.');
    requireProposalIdentity(assistance.bundle, context);
    if (action === 'view-proposals') {
      if (proposalView) fail('Close the proposal view in the other tab first.', 409, 'proposal_view_open');
      if (body.confirm !== true) fail('Confirm development exposure before viewing proposals.');
      if (!assistance.viewed) {
        assistance.exposures.push(exposureEvent(entry, assistance.bundle, assistance.exposures.length));
        assistance.viewed = true;
      }
      entry.draft = withAssistanceNote(entry.draft, assistedNote);
      const token = randomUUID();
      next[0].proposalView = { id: entry.id, token };
      return { bundle: assistance.bundle, decisions: assistance.decisions, record: entry.draft, viewToken: token };
    }
    if (proposalView?.id !== entry.id || proposalView.token !== body.viewToken) fail('Open the proposal view before recording a decision.', 403);
    if (!assistance.viewed) fail('View the bundle before recording a decision.');
    const proposal = assistance.bundle.proposals.find(proposal => proposal.id === body.proposalId);
    if (!proposal || Object.hasOwn(assistance.decisions, proposal.id) || !['accept', 'reject'].includes(body.decision)) {
      fail('Select an undecided proposal and an individual review decision.');
    }
    if (body.decision === 'accept') {
      const accepted = body.edited ?? proposal;
      checkProposal(accepted, entry.draft, context.source_id, schema.definitions);
      if (accepted.id !== proposal.id) fail('A corrected proposal must keep its original proposal ID.');
      const before = await validate(next, [entry.draft]);
      applyProposal(entry.draft, accepted);
      // A single review cannot certify unfinished cells. Reject new issues and invalid input/provenance.
      const after = await validate(next, [entry.draft]);
      const inputIssue = ({ at }) => /^\/(?:input|provenance|quality)(?:[ /]|$)/u.test(at);
      requireClean(after.filter(issue => inputIssue(issue) || !before.some(previous => isDeepStrictEqual(previous, issue))));
    }
    assistance.decisions[proposal.id] = body.decision === 'reject' ? 'rejected' : (body.edited ? 'corrected' : 'accepted');
    return { bundle: assistance.bundle, decisions: assistance.decisions, record: entry.draft };
  }

  async function update(body) {
    if (body?.action === 'close-proposals') {
      if (rows[0].proposalView?.token && rows[0].proposalView.token === body.viewToken) {
        const next = structuredClone(rows);
        // Closing only the display lock leaves record revisions and drafts unchanged.
        delete next[0].proposalView;
        await storage.write(next, rows);
        rows = next;
      }
      return {};
    }
    if (!body || body.revision !== rows[0].revision) fail('Workspace changed in another tab. Reload before saving.', 409, 'stale_revision');
    const next = structuredClone(rows);
    const proposalView = next[0].proposalView;
    const { action, id } = body;
    let result = {};
    if (['import-proposals', 'view-proposals', 'resolve-proposal'].includes(action)) {
      if (action === 'import-proposals' && proposalView) fail('Close the active proposal view before importing.', 409, 'proposal_view_open');
      result = await updateProposals(next, getRecord(next, id), body);
    } else if (action === 'preview-import' || action === 'apply-import') {
      if (!developmentImport || blindActive(next)) fail('Batch import is unavailable in this workspace state.');
      let plan;
      try {
        plan = planImport(body.batch, { classification: developmentImport, datasetVersion: next[0].datasetVersion, rows: next,
          registered: [...registered, ...await storage.exposure()].map(row => row.value).concat(assistanceExposure(next)) });
      } catch {
        fail('Batch validation could not complete.');
      }
      const { summary, batchDigest, additions } = plan;
      if (action === 'preview-import') {
        importPreview = summary.ready ? { token: randomUUID(), batchDigest, revision: rows[0].revision } : undefined;
        return { summary, previewToken: importPreview?.token ?? null, revision: rows[0].revision };
      }
      if (!summary.ready || body.confirm !== true || !importPreview || body.previewToken !== importPreview.token ||
          batchDigest !== importPreview.batchDigest || rows[0].revision !== importPreview.revision) {
        fail('Import requires a fresh, conflict-free preview and explicit confirmation.', 409, 'import_preview_required');
      }
      importPreview = undefined;
      if (!additions.length) return { summary, revision: rows[0].revision };
      next[0].collectionClassification = developmentImport;
      next.push(...additions);
      result = { summary };
    } else if (action === 'save-source') {
      if (blindActive(next)) fail('Finish the active blind pass before editing source notes or captures.');
      const source = body.source ?? {};
      if ((source.kind === 'illustrative') !== (mode === 'demo') ||
          (mode === 'research' && source.representation === 'ingredientsTextRu' && source.origin !== 'source_provided')) {
        fail('Use the workspace’s source type and independently source-provided Russian text. Generated translations are excluded.');
      }
      const existing = sourcesIn(next).find(row => row.source.source_id === source.source_id);
      if (existing && body.editId !== source.source_id) fail('Source ID already exists. Open it explicitly to edit.', 409);
      if (body.editId && !existing) fail('Source IDs cannot be changed.');
      if (typeof body.notes !== 'string') fail('Invalid source notes.');
      if (existing && !isDeepStrictEqual(existing.source, source) && recordsIn(next).some(row =>
        (row.fixture || row.history.length) && linkIds(row.draft).includes(source.source_id))) {
        fail('A source used by a signed pass is frozen. Create a new source ID for another capture.');
      }
      if (existing) Object.assign(existing, { source, notes: body.notes });
      else next.push({ type: 'source', source, notes: body.notes });
      requireClean((await validate(next, completedIn(next))).filter(issue => issue.code !== 'empty_dataset'));
    } else if (action === 'create') {
      if (typeof id !== 'string' || !idPattern.test(id)) fail('Use a lowercase sample ID with letters, digits, dot, colon, dash or underscore.');
      if (getRecord(next, id)) fail('Sample ID already exists.', 409);
      if (typeof body.name !== 'string') fail('Invalid product name.');
      next.push({ type: 'record', id, name: body.name, draft: newRecord(id, mode, next[0].datasetVersion),
        history: [], blind: null, completed: null });
    } else if (action === 'export') {
      if (blindActive(next)) fail('Finish all blind passes before exporting.');
      if (next[0].collectionClassification === 'synthetic_demo') fail('Synthetic import workspaces cannot export research data.');
      const sidecar = await registeredAssistance();
      const records = recordsIn(next).filter(row => row.completed)
        .map(row => withAssistanceNote(row.completed, assistanceRelationship(next, row, sidecar)));
      const linked = new Set(records.flatMap(linkIds));
      const sources = sourcesIn(next).map(row => row.source).filter(source => linked.has(source.source_id));
      requireClean(await validate(next, records, sources));
      const directory = await storage.export(records, sources, assistanceExposure(next));
      return { directory, count: records.length, revision: rows[0].revision };
    } else {
      const entry = getRecord(next, id);
      if (!entry) fail('Record not found.', 404);
      if (blindActive(next) && !entry.blind) fail('Only the active blind draft is available during blind review.', 403);
      const first = entry.history[0];
      const current = entry.blind?.record ?? entry.draft;
      if (action === 'begin-review') {
        if (proposalView) fail('Close the proposal view before starting any blind pass.', 409, 'proposal_view_open');
        if (entry.fixture || entry.blind || entry.history.length !== 1) fail('A saved first pass is required. Only one follow-up is supported.');
        if (!['second', 'independent'].includes(body.kind)) fail('Choose a second or independent pass.');
        if (body.kind === 'independent' && assistanceRelationship(next, entry, await registeredAssistance())) {
          fail('An assistance-exposed family is ineligible for independent review. A same-annotator repeat is available.', 403);
        }
        checkReviewer(body.kind, body.reviewer, first);
        const blank = newRecord(entry.id, mode, next[0].datasetVersion);
        entry.blind = { kind: body.kind, reviewer_id: body.reviewer, record: { ...structuredClone(first.record),
          input: { ...structuredClone(first.record.input), reviewed_language: 'und' },
          ground_truth: emptyTruth(), quality: blank.quality, annotation: blank.annotation } };
      } else if (action === 'begin-adjudication') {
        if (phase(entry) !== 'reviewed') fail('Two matching signed passes are required to reopen for adjudication.');
        entry.draft = reconciliationDraft(entry.completed, mode);
        entry.completed = null;
      } else {
        if (entry.fixture && !['validate', 'release-check'].includes(action)) fail('Seed examples are read-only. Create a new demo record to practice.');
        let record = body.record;
        checkStoredRecord(record, current);
        if (first) freezeInputs(record, first.record);
        if (typeof body.name !== 'string') fail('Invalid product name.');
        const notes = record.annotation?.notes;
        record.annotation = { ...current.annotation, notes };
        // Keep the draft shape readable while allowing unresolved values and events without evidence.
        requireClean(validateDraftShape(record, modeFor));
        if (invalidAssistanceMarker(record)) fail('Resolve the invalid assistance provenance note before continuing.');
        if (!entry.blind) record = withAssistanceNote(record, assistanceRelationship(next, entry, await registeredAssistance(), record));
        else record = withAssistanceNote(record, null);
        if (action === 'validate' || action === 'release-check') {
          if (action === 'release-check') {
            if (entry.blind) fail('Release checks are unavailable during blind review.');
            const linked = new Set(linkIds(record));
            return { issues: [...draftDiagnostics(record), ...await validate(next, [record], sourcesIn(next)
              .map(row => row.source).filter(source => linked.has(source.source_id)), 'release')] };
          }
          // A blind pass receives no cross-record diagnostics derived from earlier labels.
          const issues = entry.blind ? [...await validate(next, [record], undefined, modeFor, true), ...draftDiagnostics(record)] :
            await candidate(next, entry, record);
          return { issues, preview: issues.length ? null : record };
        }
        if (action === 'save-draft') {
          if (['adjudicated', 'reviewed', 'first pass saved'].includes(phase(entry))) {
            fail('This pass is signed. Start the next pass to make changes.');
          }
          if (entry.blind) entry.blind.record = record;
          else {
            entry.draft = record;
            if (entry.assistance) entry.assistance.exposures = retainExposureIdentities(entry.assistance.exposures, record);
          }
          if (!first) entry.name = body.name;
        } else if (action === 'finish-first' || action === 'finish-review' || action === 'adjudicate') {
          let pass;
          if (action === 'finish-first') {
            if (first) fail('First pass already exists.');
            pass = reviewedPass('first', body.reviewer, body.date, null, []);
            if (mode === 'research') Object.assign(record.annotation, { status: 'annotated', passes: [pass] });
          } else if (action === 'finish-review') {
            if (!entry.blind) fail('Start a blind review first.');
            const { kind, reviewer_id } = entry.blind;
            pass = reviewedPass(kind, reviewer_id, body.date, first, entry.history);
            if (mode === 'research') Object.assign(record.annotation, { status: 'reviewed',
              passes: [...first.record.annotation.passes, pass] });
          } else {
            if (phase(entry) !== 'reconciliation required') fail('Open an adjudication draft before signing a decision.');
            pass = reviewedPass('adjudication', body.reviewer, body.date, first, entry.history);
            if (typeof body.decision !== 'string' || !/\S/u.test(body.decision)) fail('Document the adjudication decision.');
            pass.decision = body.decision;
            if (mode === 'research') Object.assign(record.annotation, { status: 'adjudicated',
              passes: entry.history[1].record.annotation.passes,
              adjudication: { reviewer_id: pass.reviewer_id, date: pass.date, decision: pass.decision } });
          }
          // Preserve the label history but keep assistance markers out of the blind editor.
          if (entry.blind) record = withAssistanceNote(record, assistanceRelationship(next, entry, await registeredAssistance(), record));
          if (entry.assistance) entry.assistance.exposures = retainExposureIdentities(entry.assistance.exposures, record);
          requireClean(entry.blind ? [...await validate(next, [record]), ...draftDiagnostics(record)] :
            await candidate(next, entry, record));
          entry.history.push({ ...pass, record });
          entry.completed = action === 'finish-review' && !equivalent(first.record, record) ? null : record;
          entry.blind = null;
          entry.draft = entry.completed ? record : reconciliationDraft(record, mode);
          if (!first) entry.name = body.name;
          result = { phase: phase(entry) };
        } else fail('Unknown action.');
      }
    }
    next[0].revision++;
    await storage.write(next, rows);
    rows = next;
    importPreview = undefined;
    return { ...result, revision: rows[0].revision };
  }

  let pending = Promise.resolve();
  return {
    root: storage.root, summary, display,
    hasBlindReview: () => blindActive(rows),
    action(body) {
      const result = pending.then(() => update(body));
      pending = result.catch(() => {});
      return result;
    },
    async close() {
      await pending;
      await storage.close();
    },
  };
}
