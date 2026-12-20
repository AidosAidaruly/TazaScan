import {
  applyTextareaEdit, evidenceFromSelection, eventTypes, fields, invalidateEvidence,
  replaceSelection, setAssessment, textareaView,
} from './model.mjs';
import { assessmentCount, supportsNegative } from './assessment-policy.mjs';

const $ = id => document.getElementById(id);
const editor = $('editor');
const feedback = $('feedback');
const labels = {
  milk: 'Milk', soy: 'Soy', egg: 'Egg', gluten_cereals: 'Gluten cereals', peanut: 'Peanut',
  direct: 'Direct', precautionary: 'Precautionary', ambiguous: 'Ambiguous', present: 'Present',
  absent_in_text: 'Absent in text', uncertain: 'Uncertain', not_assessable: 'Not assessable',
  ingredientsTextOriginal: 'Original ingredient text', ingredientsTextRu: 'Independent Russian text',
  ingredients: 'Ordered ingredient array', no_ingredient_text: 'No ingredient text',
  findings: 'Finding', absence_claims: 'Explicit absence claim', uncertainties: 'Uncertainty',
  en: 'English', ru: 'Russian', kk: 'Kazakh', mul: 'Mixed languages', und: 'Unknown language',
};
const label = key => labels[key] ?? (typeof key === 'string' ? key.replaceAll('_', ' ') : 'Unavailable');

let schema;
let workspace;
let current;
let sourceCurrent;
let view = 'records';
let dirty = false;
let workflowDirty = false;
let busy = false;
let reloadActive = refresh;
let evidenceTarget;
let captureField;
let captureIndex = 0;
let captureRole = 'mention';
let batchPreview;
let proposalView;
let proposalDraft;
let highlightedSpan;
let proposalPageHidden = false;

function node(tag, attributes, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes ?? {})) {
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
    else if (key === 'className') element.className = value;
    else if (value !== null && value !== undefined && value !== false) element.setAttribute(key, value === true ? '' : value);
  }
  element.append(...children.flat(Infinity).filter(child => child !== null && child !== undefined));
  return element;
}

const button = (text, onclick, options = {}) => node('button', { type: 'button', onclick, ...options }, text);
const card = (...children) => node('section', { className: 'card stack' }, ...children);
const note = text => node('p', { className: 'muted' }, text);
const control = (text, input, wide = false) => node('label', { className: `control${wide ? ' wide' : ''}` }, text, input);
const grid = (...children) => node('div', { className: 'grid' }, ...children);
const actions = (...children) => node('div', { className: 'actions' }, ...children);
const optional = value => value === '' ? null : value;
const values = key => schema.definitions[key].enum;

function input(value, change, options = {}) {
  return node('input', { value: value ?? '', oninput: event => change(event.target.value), ...options });
}

function select(value, options, change, attrs = {}) {
  const element = node('select', { onchange: event => change(event.target.value), ...attrs }, options.map(option => {
    const [id, text] = Array.isArray(option) ? option : [option, label(option)];
    return node('option', { value: id }, text);
  }));
  element.value = value ?? '';
  return element;
}

function textArea(value, change, attrs = {}) {
  const element = node('textarea', { ...attrs, ...(change ? { oninput: event => change(event.target.value) } : {}) });
  element.value = value;
  return element;
}

function message(text, issues = [], error = false) {
  feedback.hidden = false;
  feedback.classList.toggle('error', error);
  feedback.replaceChildren(node('strong', null, text));
  if (issues.length) feedback.append(node('ul', null, issues.map(issue =>
    node('li', null, `${issue.origin} · ${issue.code.replaceAll('_', ' ')} ${issue.at}`))));
}

function change() {
  dirty = true;
  const indicator = $('save-state');
  if (indicator) indicator.textContent = 'Unsaved changes';
  const preview = $('preview');
  if (preview) preview.hidden = true;
}

function canLeave() {
  return !(dirty || workflowDirty || proposalDraft) || window.confirm('Discard unsaved changes in this editor?');
}

async function request(path, body) {
  const response = await fetch(path, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : {});
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { issues: result.issues, code: result.code });
  return result;
}

function run(operation) {
  if (busy) return;
  busy = true;
  editor.inert = true;
  editor.setAttribute('aria-busy', 'true');
  operation().catch(error => {
    if (error.code !== 'stale_revision') {
      message(error.message, error.issues, true);
      return;
    }
    message('Save conflict. The workspace changed in another tab. This request did not write anything. Reload the latest version to continue.', [], true);
    feedback.append(actions(button('Reload latest', () => {
      if (busy || !canLeave()) return;
      run(async () => {
        await reloadActive();
        message('Latest workspace data loaded.');
      });
    })));
    feedback.scrollIntoView({ block: 'nearest' });
  }).finally(() => {
    editor.inert = false;
    editor.setAttribute('aria-busy', 'false');
    busy = false;
  });
}

async function refresh() {
  workspace = await request('/api/workspace');
  renderNav();
}

async function post(action, revision, data = {}) {
  return request('/api/action', { ...data, action, revision });
}

function renderInventory(inventory) {
  const panel = $('inventory');
  const content = $('inventory-statistics');
  panel.hidden = !inventory;
  if (!inventory) {
    panel.open = false;
    content.replaceChildren();
    return;
  }
  const names = {
    totalRecords: 'Records', unsignedDrafts: 'Unsigned drafts', signedFirstPassAnnotations: 'First-pass-only annotations',
    humanReviewedDevelopment: 'Human-reviewed development records', adjudicatedRecords: 'Adjudicated records',
    aiAssistedRecords: 'AI-assisted records', declaredProductFamilies: 'Declared families', missingProvenance: 'Missing provenance',
    incompleteWarningCoverage: 'Incomplete warning coverage', recordsWithUnassessedCells: 'Records with unassessed cells',
    validationFailures: 'Validation issues', recordsWithValidationFailures: 'Records with validation issues',
    potentialDuplicateGroups: 'Potential duplicate groups', pilotEligibleFamilies: 'Reviewed pilot families',
    remainingFor50Reviewed: 'Additional reviewed families needed for 50',
  };
  const list = (items, display) => node('dl', { className: 'inventory-counts' }, Object.entries(items).map(([key, count]) =>
    node('div', null, node('dt', null, display(key)), node('dd', null, String(count)))));
  const distribution = (title, items) => Object.keys(items).length
    ? [node('h3', null, title), list(items, label)] : [];
  content.replaceChildren(
    note(inventory.classification === 'synthetic_demo' ? 'Synthetic example. No records count toward the real pilot.'
      : 'Snapshot of the separately authorized bundle at server startup. Workspace edits do not update these counts.'),
    list(inventory.totals, key => names[key] ?? label(key)),
    distribution('Original language hints', inventory.originalLanguages),
    distribution('Reviewed languages', inventory.reviewedLanguages),
    distribution('Primary source types', inventory.sourceTypes),
    distribution('Validation codes', inventory.validationCodes),
  );
}

function renderNav() {
  $('demo-notice').hidden = workspace.mode !== 'demo' && workspace.datasetVersion !== '0.0.0';
  $('batch-import').hidden = !workspace.developmentImport;
  if (batchPreview && (!workspace.developmentImport || batchPreview.revision !== workspace.revision)) clearBatchPreview();
  renderInventory(workspace.inventory);
  $('workspace-summary').textContent = `${workspace.mode === 'demo' ? 'Synthetic demo' : 'Private research'} · ` +
    `${workspace.records.length} records · ${workspace.sources.length} captures`;
  $('records-tab').setAttribute('aria-pressed', String(view === 'records'));
  $('sources-tab').setAttribute('aria-pressed', String(view === 'sources'));
  $('create').textContent = view === 'records' ? 'New record' : 'New source';
  $('record-filters').hidden = view !== 'records' || workspace.blind;
  $('create').disabled = workspace.blind;
  $('export').disabled = workspace.blind;
  $('sources-tab').disabled = workspace.blind;
  const query = $('search').value.toLowerCase();
  const options = view === 'records' ? filteredRecords() : workspace.sources.map(({ source }) => ({
    id: source.source_id, name: source.source_id, phase: label(source.representation), search: `${source.barcode ?? ''} ${source.locator}`,
  }));
  $('list-progress').textContent = `${options.length} of ${workspace.records.length} records shown · ${options.filter(item => item.assessed === 15).length} fully assessed`;
  $('items').replaceChildren(...options.filter(({ id, name, phase, search }) => view === 'records' ||
    `${id} ${name} ${phase} ${search ?? ''}`.toLowerCase().includes(query)).map(({ id, name, phase, language, assessed }) =>
    node('li', null, button([name || id, node('small', null, view === 'records' ?
      `${phase} · ${label(language)} · ${assessed}/15 · ${id}` : phase)],
      () => openItem(id), { 'aria-current': String(id === (view === 'records' ? current?.id : sourceCurrent?.editId)) }))));
  if (!$('items').children.length) $('items').append(node('li', { className: 'muted' }, 'No matches.'));
  updateNavigation();
}

function filteredRecords() {
  if (workspace.blind) return workspace.records;
  const query = $('search').value.toLowerCase();
  const status = $('status-filter').value;
  const languageFilter = $('language-filter').value;
  const matchingPhases = { draft: ['draft'], review: ['first pass saved', 'blind review draft', 'reconciliation required'],
    finished: ['reviewed', 'adjudicated'] };
  return workspace.records.filter(item => (!status || matchingPhases[status].includes(item.phase)) &&
    (!languageFilter || item.language === languageFilter ||
      (languageFilter === 'other' && !['en', 'ru', 'kk', 'mul', 'und'].includes(item.language))) &&
    `${item.id} ${item.name} ${item.phase}`.toLowerCase().includes(query));
}

function neighbor(direction) {
  if (!workspace || !current || view !== 'records') return undefined;
  const records = filteredRecords();
  const index = records.findIndex(item => item.id === current.id);
  return index >= 0 ? records[index + direction] : direction > 0 ? records[0] : undefined;
}

function moveRecord(direction) {
  const target = neighbor(direction);
  if (target) openItem(target.id);
}

function updateNavigation() {
  if ($('previous-record')) $('previous-record').disabled = !neighbor(-1);
  if ($('next-record')) $('next-record').disabled = !neighbor(1);
}

async function showRecord(id) {
  await closeProposals();
  let data = await request(`/api/record?id=${encodeURIComponent(id)}`);
  if (data.revision !== workspace.revision) {
    await refresh();
    data = await request(`/api/record?id=${encodeURIComponent(id)}`);
    if (data.revision !== workspace.revision) throw new Error('Workspace is changing. Open the record again.');
  }
  current = data;
  view = 'records';
  reloadActive = () => showRecord(id);
  evidenceTarget = null;
  captureField = null;
  captureIndex = 0;
  captureRole = 'mention';
  highlightedSpan = undefined;
  dirty = false;
  workflowDirty = false;
  renderNav();
  renderRecord();
}

async function showSource(id) {
  await closeProposals();
  await refresh();
  const found = workspace.sources.find(row => row.source.source_id === id);
  if (!found) throw new Error('Source no longer exists.');
  sourceCurrent = { ...structuredClone(found), editId: id, revision: workspace.revision };
  reloadActive = () => showSource(id);
  dirty = false;
  workflowDirty = false;
  renderNav();
  renderSource();
}

function openItem(id) {
  if (busy || !canLeave()) return;
  run(async () => {
    feedback.hidden = true;
    if (view === 'records') await showRecord(id);
    else await showSource(id);
  });
}

function switchView(next) {
  if (busy || next === view || !canLeave()) return;
  run(async () => {
    feedback.hidden = true;
    await closeProposals();
    await refresh();
    if (next === 'records' && workspace.records.length) {
      await showRecord(current?.id ?? workspace.records[0].id);
    } else {
      view = next;
      dirty = false;
      workflowDirty = false;
      sourceCurrent = null;
      reloadActive = refresh;
      renderNav();
      editor.replaceChildren(card(node('h1', null, view === 'records' ? 'Start a record' : 'Source manifest'),
        note(view === 'records' ? 'Add a source capture, then create a draft.' : 'Select a capture or create a source. Capture rights are reviewed separately.')));
    }
  });
}

function newItem() {
  if (busy || !canLeave()) return;
  feedback.hidden = true;
  if (proposalView) run(async () => { await closeProposals(); renderNewItem(); });
  else renderNewItem();
}

function renderNewItem() {
  dirty = false;
  workflowDirty = false;
  const revision = workspace.revision;
  reloadActive = async () => {
    await refresh();
    renderNewItem();
  };
  if (view === 'sources') {
    const demo = workspace.mode === 'demo';
    sourceCurrent = { editId: null, revision, notes: '', source: {
      source_id: '', kind: demo ? 'illustrative' : 'physical_label', locator: '', url: null, barcode: null,
      market: null, package_variant: null, captured_on: '', source_revision: null,
      representation: 'ingredientsTextOriginal', origin: demo ? 'synthetic' : 'label', original_language: 'und',
      completeness: { ingredients: 'unknown', warnings: 'unknown' },
      rights: { status: demo ? 'illustrative_only' : 'pending', basis: demo ? 'Synthetic practice example' : 'Unverified', attribution: null },
    } };
    renderNav();
    renderSource();
    return;
  }
  current = null;
  renderNav();
  const id = input('', change, { required: true, placeholder: 'pilot-001' });
  const name = input('', change);
  editor.replaceChildren(card(node('h1', null, 'New annotation record'), node('form', {
    className: 'stack', onsubmit: event => {
      event.preventDefault();
      run(async () => {
        await post('create', revision, { id: id.value, name: name.value });
        await refresh();
        await showRecord(id.value);
        message('Draft created. Assign sources before selecting evidence.');
      });
    },
  }, grid(control('Sample ID', id), control('Product name (private workspace)', name)),
  actions(node('button', { className: 'primary', type: 'submit' }, 'Create draft')))));
}

function renderSource() {
  const editing = sourceCurrent;
  const source = editing.source;
  const props = schema.definitions.source.properties;
  const demo = workspace.mode === 'demo';
  const blind = workspace.records.some(record => record.phase === 'blind review draft');
  const text = (title, key, { nullable = false, ...options } = {}) => control(title, input(source[key], value => {
    source[key] = nullable ? optional(value) : value;
    change();
  }, { ...options, disabled: blind || options.disabled }));
  const choice = (title, owner, key, options) => control(title, select(owner[key], options, value => {
    owner[key] = value;
    change();
  }, { disabled: blind || options.length === 1 }));
  editor.replaceChildren(card(
    node('h1', null, editing.editId ? `Source ${editing.editId}` : 'New source capture'),
    note(blind ? 'Capture editing and private source notes are hidden during blind review.' : 'Enter one capture per representation. A public source URL does not establish redistribution rights.'),
    grid(text('Source ID', 'source_id', { disabled: Boolean(editing.editId) }),
      choice('Source type', source, 'kind', props.kind.enum.filter(kind => (kind === 'illustrative') === demo)),
      text('Capture locator', 'locator'), text('Source URL', 'url', { nullable: true, type: 'url' }),
      text('Barcode', 'barcode', { nullable: true }), text('Market', 'market', { nullable: true }),
      text('Package variant', 'package_variant', { nullable: true }), text('Capture date', 'captured_on', { type: 'date' }),
      text('Source revision', 'source_revision', { nullable: true }),
      choice('Representation', source, 'representation', props.representation.enum),
      choice('Text origin', source, 'origin', props.origin.enum.filter(origin => (origin === 'synthetic') === demo)),
      text('Original language (e.g. en, ru, kk, mul, und)', 'original_language'),
      choice('Ingredient completeness', source.completeness, 'ingredients', values('completeness')),
      choice('Warning completeness', source.completeness, 'warnings', values('completeness'))),
    node('h2', null, 'Redistribution'),
    grid(choice('Rights status', source.rights, 'status', props.rights.properties.status.enum.filter(status =>
      (status === 'illustrative_only') === demo)),
    control('Basis', input(source.rights.basis, value => { source.rights.basis = value; change(); }, { disabled: blind })),
    control('Attribution', input(source.rights.attribution, value => { source.rights.attribution = optional(value); change(); }, { disabled: blind })),
    control('Private notes', textArea(blind ? '' : editing.notes, value => { editing.notes = value; change(); }, { disabled: blind }), true)),
    actions(button('Save source', () => run(async () => {
      const { revision } = await post('save-source', editing.revision, { source, notes: editing.notes, editId: editing.editId });
      editing.revision = revision;
      dirty = false;
      editing.editId = source.source_id;
      reloadActive = () => showSource(editing.editId);
      await refresh();
      renderSource();
      message('Source saved. It can now be linked from a record.');
    }), { className: 'primary', disabled: blind }), node('small', { id: 'save-state' }, editing.editId ? 'Saved source' : 'Unsaved source')),
  ));
}

function sourceOptions(field, selected) {
  const options = workspace.sources.filter(({ source }) => !field || source.representation === field)
    .map(({ source }) => [source.source_id, source.source_id]);
  if (selected && !options.some(([id]) => id === selected)) options.unshift([selected, `${selected} (unavailable)`]);
  return [['', 'Select a capture'], ...options];
}

function language(value, update, attrs = {}, nullable = false) {
  const options = ['en', 'ru', 'kk', 'mul', 'und'];
  if (value && !options.includes(value)) options.push(value);
  if (nullable) options.unshift(['', 'Unavailable']);
  return select(value, options, update, attrs);
}

function productPanel(record, frozen) {
  const { product, provenance } = record;
  const update = (owner, key, nullable = false) => value => { owner[key] = nullable ? optional(value) : value; change(); };
  return node('details', { className: 'card', open: !frozen && !provenance.primary_source_id },
    node('summary', null, 'Product identity and source links'),
    node('div', { className: 'stack' },
      grid(control('Product name (private)', input(current.name, update(current, 'name'), { disabled: frozen })),
        control('Product ID', input(product.id, update(product, 'id', true), { disabled: frozen })),
        control('Barcode', input(product.barcode, update(product, 'barcode', true), { disabled: frozen })),
        control('Provisional group ID', input(record.group_id, update(record, 'group_id'), { disabled: frozen })),
        control('Stratum', select(record.stratum, ['core', 'challenge'], update(record, 'stratum'), { disabled: frozen })),
        control('Primary source', select(provenance.primary_source_id, sourceOptions(null, provenance.primary_source_id),
          update(provenance, 'primary_source_id'), { disabled: frozen }))),
      note('Group assignment is provisional. Pilot records remain unassigned to a split.')),
  );
}

function representationPanel(record, frozen) {
  const { input: original, provenance } = record;
  const available = field => field === 'ingredients' ? original.ingredients.length > 0 : original[field] !== null;

  function changed(field, index, mutator) {
    mutator();
    highlightedSpan = undefined;
    const removed = invalidateEvidence(record, field, index);
    change();
    renderEvidence();
    if (removed) message(`${removed} evidence span${removed === 1 ? '' : 's'} removed because the representation or capture link changed. Select evidence again.`);
  }

  function rawEditor(field, index) {
    const raw = () => index === undefined ? original[field] : original[field][index];
    const update = value => {
      if (value === raw()) return;
      changed(field, index, () => {
        if (index === undefined) original[field] = value;
        else original[field][index] = value;
      });
    };
    let edit;
    const area = textArea(textareaView(raw()).value, value => {
      update(applyTextareaEdit(raw(), value, edit));
      edit = null;
    },
      { className: 'original', readonly: frozen, spellcheck: 'false', 'aria-label': index === undefined ? label(field) : `Original array entry ${index}` });
    if (!frozen) area.addEventListener('beforeinput', event => {
      edit = { type: event.inputType, start: area.selectionStart, end: area.selectionEnd };
    });
    if (!frozen) area.addEventListener('paste', event => {
      if (!event.clipboardData) return;
      event.preventDefault();
      if (!event.clipboardData.types.includes('text/plain')) {
        message('Paste the verbatim ingredient text as plain text.', [], true);
        return;
      }
      const pasted = event.clipboardData.getData('text/plain');
      const caret = area.selectionStart + textareaView(pasted).value.length;
      update(replaceSelection(raw(), area.selectionStart, area.selectionEnd, pasted));
      area.value = textareaView(raw()).value;
      area.setSelectionRange(caret, caret);
    });
    return area;
  }

  return node('details', { className: 'card', open: !frozen && !provenance.primary_source_id },
    node('summary', null, 'Original ingredient representations'),
    node('div', { className: 'stack' }, note('Paste verbatim text. Keep blank array entries in place. Link Russian text only when independently supplied by the source.'),
      fields.map(field => node('section', { className: 'representation stack' },
        node('div', { className: 'heading-line' }, node('h3', null, label(field)),
          node('label', { className: 'check' }, node('input', { type: 'checkbox', checked: available(field),
            disabled: frozen, onchange: event => {
              const enable = event.target.checked;
              changed(field, undefined, () => {
                original[field] = field === 'ingredients' ? (enable ? [''] : []) : (enable ? '' : null);
                if (!enable) {
                  original.representation_languages[field] = null;
                  provenance.representation_source_ids[field] = null;
                  if (field === 'ingredientsTextOriginal') original.ingredientsTextOriginalLanguage = null;
                }
              });
              renderRecord(true);
            } }), 'Available')),
        available(field) ? [
          grid(control('Source capture', select(provenance.representation_source_ids[field],
            sourceOptions(field, provenance.representation_source_ids[field]), value => {
              if (provenance.representation_source_ids[field] !== optional(value)) {
                changed(field, undefined, () => { provenance.representation_source_ids[field] = optional(value); });
              }
            }, { disabled: frozen })),
          control('Representation language', language(original.representation_languages[field], value => {
            original.representation_languages[field] = optional(value);
            change();
          }, { disabled: frozen }, true)),
          field === 'ingredientsTextOriginal' ? control('Stored original-language hint', input(original.ingredientsTextOriginalLanguage,
            value => { original.ingredientsTextOriginalLanguage = optional(value); change(); }, { disabled: frozen })) : null),
          field === 'ingredients' ? original.ingredients.map((_, index) => node('div', { className: 'entry-row' },
            control(`Entry ${index}`, rawEditor(field, index)),
            button(`Remove ${index}`, () => {
              if (!window.confirm('Remove this entry and invalidate evidence for the array?')) return;
              changed(field, undefined, () => {
                original.ingredients.splice(index, 1);
                if (!original.ingredients.length) {
                  original.representation_languages[field] = null;
                  provenance.representation_source_ids[field] = null;
                }
              });
              renderRecord(true);
            }, { disabled: frozen }),
          )) : rawEditor(field),
          field === 'ingredients' && !frozen ? actions(button('Add array entry', () => {
            original.ingredients.push('');
            change();
            renderRecord(true);
          })) : null,
        ] : note('Unavailable'),
      )),
    ),
  );
}

function notesControl(title, owner, disabled) {
  return control(title, textArea(owner.notes.join('\n'), value => {
    owner.notes = value.split(/\r?\n/u).filter(line => /\S/u.test(line));
    change();
  }, { disabled }));
}

function qualityPanel(record, disabled) {
  const { quality } = record;
  const update = (owner, key) => value => { owner[key] = value; change(); };
  return node('details', { className: 'card', open: !disabled && !current.fixture },
    node('summary', null, 'Input quality and annotation notes'),
    node('div', { className: 'stack' }, grid(
      control('Assessability', select(quality.status, schema.properties.quality.properties.status.enum,
        update(quality, 'status'), { disabled })),
      control('Ingredient completeness', select(quality.ingredients, values('completeness'), update(quality, 'ingredients'), { disabled })),
      control('Warning completeness', select(quality.warnings, values('completeness'), update(quality, 'warnings'), { disabled })),
      control('Source conflict', select(quality.source_conflict, schema.properties.quality.properties.source_conflict.enum,
        update(quality, 'source_conflict'), { disabled })),
      control('Human-reviewed language', language(record.input.reviewed_language, update(record.input, 'reviewed_language'), { disabled }))),
    notesControl('Source quality notes', quality, disabled), notesControl('Annotation notes', record.annotation, disabled)),
  );
}

function matrix(record, disabled) {
  const statements = values('statement');
  const choices = [['', 'Unassessed'], ...values('assessment')];
  const cell = (category, statement) => record.ground_truth.assessments.find(entry =>
    entry.category_id === category && entry.statement === statement)?.status;
  const selection = [];
  const bulk = select('uncertain', ['uncertain', 'not_assessable', 'absent_in_text'], () => {},
    { 'aria-label': 'Assessment for selected cells' });
  function applySelection() {
    const selected = selection.filter(entry => entry.checkbox.checked);
    if (!selected.length) return message('Select the individual cells you want to assess.', [], true);
    if (selected.some(({ category, statement }) =>
      record.ground_truth.findings.some(finding => finding.category_id === category && finding.statement === statement &&
        finding.scope === 'accepted'))) {
      return message('A selected cell has accepted evidence. Resolve that finding individually before changing its assessment.', [], true);
    }
    if (selected.some(({ statement }) => (bulk.value === 'absent_in_text' && !supportsNegative(record.quality, statement)) ||
        (record.quality.status === 'insufficient_data' && bulk.value !== 'not_assessable'))) {
      return message('No cells were changed. Check source conflict and completeness for each selected statement.', [], true);
    }
    for (const { checkbox, picker } of selected) {
      picker.value = bulk.value;
      picker.dispatchEvent(new Event('change'));
      checkbox.checked = false;
    }
    message(`Updated ${selected.length} selected cells. Save or validate the draft when ready.`);
  }
  return card(node('h2', null, 'Category assessments'),
    note('Assess each statement independently. “Absent in text” requires sufficient source coverage.'),
    !disabled ? actions(bulk, button('Apply to selected cells', applySelection)) : null,
    node('div', { className: 'table-scroll' }, node('table', null,
      node('thead', null, node('tr', null, node('th', { scope: 'col' }, 'Category'),
        statements.map(statement => node('th', { scope: 'col' }, label(statement))))),
      node('tbody', null, values('category').map(category => node('tr', null,
        node('th', { scope: 'row' }, label(category)), statements.map(statement => {
          const status = cell(category, statement);
          const name = `${label(category)} ${label(statement)}`;
          const picker = select(status, choices, value => {
            setAssessment(record, category, statement, value);
            picker.classList.toggle('unassessed', !value);
            change();
            updateProgress();
          }, { 'aria-label': name, className: status ? '' : 'unassessed', disabled });
          const checkbox = !disabled ? node('input', { type: 'checkbox', 'aria-label': `Select ${name}` }) : null;
          if (checkbox) selection.push({ category, statement, checkbox, picker });
          return node('td', null, node('div', { className: 'check' }, checkbox, picker));
        }),
      ))),
    )),
  );
}

function updateProgress() {
  const count = assessmentCount(current.record);
  $('assessment-progress').value = count;
  $('progress-label').textContent = `${count} of 15 cells assessed · ${15 - count} remaining`;
}

function readOnlyRecord() {
  return current.fixture || ['adjudicated', 'reviewed', 'first pass saved'].includes(current.phase);
}

function renderEvidence() {
  const root = $('evidence');
  if (!root) return;
  const { record } = current;
  const disabled = readOnlyRecord();
  const { input: original, ground_truth: truth } = record;
  const choices = fields.filter(field => field === 'ingredients' ? original.ingredients.length > 0 : original[field] !== null);
  if (!choices.includes(captureField)) captureField = choices[0];
  if (captureIndex >= original.ingredients.length) captureIndex = 0;
  const raw = captureField === 'ingredients' ? original.ingredients[captureIndex] : original[captureField];
  const target = evidenceTarget ? truth[evidenceTarget.type][evidenceTarget.index] : null;
  const area = textArea(textareaView(raw ?? '').value, null, { className: 'original capture', readonly: true,
    id: 'evidence-text', 'aria-label': 'Select evidence from original text' });
  const focusSpan = span => {
    captureField = span.field;
    captureIndex = span.index ?? 0;
    highlightedSpan = span;
    renderEvidence();
    if (!highlightedSpan) message('This span no longer matches a valid original selection.', [], true);
  };
  const capture = () => {
    try {
      if (!target) throw new Error('Choose an event to receive the evidence.');
      if (!record.provenance.representation_source_ids[captureField]) throw new Error('Link a source capture to this representation.');
      const span = evidenceFromSelection(original, captureField, captureIndex, area.selectionStart, area.selectionEnd, captureRole);
      if (target.evidence.some(other => other.field !== span.field)) throw new Error('Each event uses one representation. Add a separate event for another source.');
      if (target.evidence.some(other => ['field', 'index', 'start', 'end', 'role'].every(key => other[key] === span[key]))) {
        throw new Error('This exact evidence span and role are already attached.');
      }
      target.evidence.push(span);
      highlightedSpan = span;
      change();
      renderEvidence();
      message('Original evidence attached.');
    } catch (error) {
      message(error.message, [], true);
    }
  };

  function eventCard(type, event, index) {
    const active = evidenceTarget?.type === type && evidenceTarget?.index === index;
    const modify = key => value => { event[key] = optional(value); change(); };
    return node('section', { className: `event stack${active ? ' active' : ''}` },
      node('div', { className: 'heading-line' }, node('h3', null, `${label(type)} ${index + 1}`),
        !disabled ? button('Remove event', () => {
          if (!window.confirm('Remove this event and its selected evidence?')) return;
          truth[type].splice(index, 1);
          evidenceTarget = null;
          change();
          renderEvidence();
        }) : null),
      grid(control('Category', select(event.category_id, [['', type === 'uncertainties' ? 'Uncategorized' : 'Select a category'],
        ...values('category')], modify('category_id'), { disabled })),
      type === 'findings' ? [control('Statement', select(event.statement, [['', 'Select a statement'], ...values('statement')],
        modify('statement'), { disabled })),
      control('Scope', select(event.scope, [['', 'Select a scope'], ...schema.definitions.finding.properties.scope.enum], modify('scope'), { disabled }))] : null,
      type === 'uncertainties' ? control('Reason', input(event.reason, value => { event.reason = value; change(); }, { disabled })) : null),
      event.evidence.map((span, spanIndex) => node('div', { className: 'stack' },
        node('small', null, `${label(span.role)} · ${label(span.field)}${span.index === undefined ? '' : `[${span.index}]`} · UTF-16 [${span.start}, ${span.end})`),
        node('blockquote', { className: 'quote original' }, span.quote),
        actions(button(`Show ${label(span.role)} in original`, () => focusSpan(span)),
          !disabled ? button('Remove span', () => {
          event.evidence.splice(spanIndex, 1);
          if (highlightedSpan === span) highlightedSpan = undefined;
          change();
          renderEvidence();
          }) : null),
      )),
      !disabled ? actions(button(active ? 'Selecting for this event' : 'Select evidence for this event', () => {
        evidenceTarget = { type, index };
        renderEvidence();
        $('evidence-text')?.focus();
      }, { 'aria-pressed': String(active) })) : null,
    );
  }

  function addEvent(type) {
    const event = { category_id: null, evidence: [] };
    if (type === 'findings') Object.assign(event, { statement: null, scope: null });
    if (type === 'uncertainties') event.reason = '';
    truth[type].push(event);
    evidenceTarget = { type, index: truth[type].length - 1 };
    change();
    renderEvidence();
    const categoryPicker = root.querySelector('.event.active select');
    categoryPicker?.focus();
  }

  root.replaceChildren(...[node('h2', null, 'Events and original evidence'),
    !disabled ? actions(...eventTypes.map(type => button(`Add ${label(type).toLowerCase()}`, () => addEvent(type)))) : null,
    choices.length ? node('div', { className: 'representation stack' },
      !disabled ? note(target ? `Select text for ${label(evidenceTarget.type).toLowerCase()} ${evidenceTarget.index + 1}.`
        : 'Add or select an event before attaching text.') : null,
      grid(control('Evidence representation', select(captureField, choices, field => {
        captureField = field;
        highlightedSpan = undefined;
        renderEvidence();
      })), captureField === 'ingredients' ? control('Original array index', select(String(captureIndex), original.ingredients.map((_, index) =>
        [String(index), `Entry ${index}`]), value => { captureIndex = Number(value); highlightedSpan = undefined; renderEvidence(); })) : null),
      area,
      !disabled ? grid(control('Evidence role', select(captureRole, schema.definitions.evidence.properties.role.enum,
        value => { captureRole = value; }))) : null,
      !disabled ? actions(button('Attach selected text', capture, { disabled: !target })) : null,
    ) : null,
    ...eventTypes.flatMap(type => truth[type].map((event, index) => eventCard(type, event, index))),
    !eventTypes.some(type => truth[type].length) ? note('No events recorded.') : null].filter(Boolean));
  if (highlightedSpan && !highlightOriginal(area, raw, highlightedSpan)) highlightedSpan = undefined;
}

function highlightOriginal(area, raw, span) {
  if (typeof raw !== 'string' || raw.slice(span.start, span.end) !== span.quote) return false;
  const { offsets } = textareaView(raw);
  const start = offsets.indexOf(span.start);
  const end = offsets.indexOf(span.end);
  if (start < 0 || end <= start) return false;
  try {
    evidenceFromSelection({ [span.field]: span.field === 'ingredients' ? [raw] : raw }, span.field, 0, start, end, span.role);
  } catch {
    return false;
  }
  area.focus();
  area.setSelectionRange(start, end);
  area.scrollIntoView({ block: 'nearest' });
  return true;
}

function linkedSources(record) {
  const ids = new Set([record.provenance.primary_source_id, ...Object.values(record.provenance.representation_source_ids)]);
  const selected = workspace.sources.filter(({ source }) => ids.has(source.source_id));
  return node('details', { className: 'card' }, node('summary', null, 'Linked source provenance and warning metadata'),
    selected.length ? selected.map(({ source, notes }) => {
      let capture;
      try { capture = JSON.parse(notes)?.capture?.raw; } catch { /* Notes may be ordinary user text. */ }
      return node('section', { className: 'representation stack' },
        node('h3', null, `${label(source.kind)} · ${source.source_id}`),
        note(`Captured ${source.captured_on} · Revision ${source.source_revision ?? 'unknown'} · ${label(source.original_language)}`),
        note(`Ingredients ${label(source.completeness.ingredients)} · Warnings ${label(source.completeness.warnings)}`),
        note(`Rights ${label(source.rights.status)} · ${source.rights.basis}`),
        source.rights.attribution ? note(source.rights.attribution) : null,
        node('small', null, source.url ?? source.locator),
        typeof capture?.original_precautionary_statement === 'string' ?
          [note('Captured warning metadata. Select evidence only from a linked original representation.'),
            node('blockquote', { className: 'quote original' }, capture.original_precautionary_statement)] : null,
        typeof capture?.original_allergen_statement === 'string' ?
          [note('Captured allergen declaration metadata. Review the linked original before selecting evidence.'),
            node('blockquote', { className: 'quote original' }, capture.original_allergen_statement)] : null,
        typeof capture?.traces === 'string' ? note(`Open Food Facts trace metadata (not evidence) · ${capture.traces}`) : null,
        typeof capture?.allergens === 'string' ? note(`Open Food Facts allergen metadata (not evidence) · ${capture.allergens}`) : null);
    }) : note('No source capture linked.'));
}

async function closeProposals() {
  if (!proposalView) return;
  const root = $('proposal-panel');
  root?.replaceChildren(note('Closing proposal view.'));
  try {
    await post('close-proposals', current.revision, { viewToken: proposalView.viewToken });
  } catch (error) {
    root?.replaceChildren(button('Retry closing proposals', () => run(async () => { await closeProposals(); renderRecord(); })));
    throw error;
  }
  proposalView = undefined;
  proposalDraft = undefined;
  renderProposals();
}

function renderProposals() {
  const root = $('proposal-panel');
  if (!root || !current.proposalContext) return;
  $('batch-import').inert = Boolean(proposalView);
  const context = current.proposalContext;
  for (const sibling of editor.children) sibling.inert = Boolean(proposalView && sibling !== root && sibling.id !== 'record-toolbar');
  const call = (action, data) => post(action, current.revision, { id: current.id, ...data });
  function requireSaved() {
    if (!dirty && !workflowDirty) return true;
    message('Save or discard the current editor changes before reviewing proposals.', [], true);
    return false;
  }

  function review(proposal, decision, edited) {
    run(async () => {
      const result = await call('resolve-proposal', { viewToken: proposalView.viewToken, proposalId: proposal.id, decision, edited });
      proposalView = { ...result, viewToken: proposalView.viewToken };
      current.record = result.record;
      current.revision = result.revision;
      proposalDraft = undefined;
      await refresh();
      renderRecord();
      message(decision === 'reject' ? 'Proposal rejected. Development exposure remains recorded.' : 'Decision saved to the unsigned draft.');
    });
  }

  function quoteViewer() {
    const original = current.record.input;
    const linked = fields.filter(field => current.record.provenance.representation_source_ids[field] === context.source_id);
    const first = proposalDraft?.evidence[0] ?? proposalView.bundle.proposals.find(item => item.evidence.length)?.evidence[0];
    const area = textArea('', null, { className: 'original capture', readonly: true, 'aria-label': 'Proposal original evidence' });
    const field = select(first?.field ?? linked[0], linked, loadText, { 'aria-label': 'Proposal representation' });
    const index = select(String(first?.index ?? 0), original.ingredients.map((_, index) => [String(index), `Entry ${index}`]),
      loadText, { 'aria-label': 'Proposal original array index' });
    const role = select('mention', schema.definitions.evidence.properties.role.enum, () => {}, { 'aria-label': 'Proposed evidence role' });
    const raw = () => (field.value === 'ingredients' ? original.ingredients[Number(index.value)] : original[field.value]) ?? '';
    function loadText() {
      index.hidden = field.value !== 'ingredients';
      area.value = textareaView(raw()).value;
    }
    loadText();
    return {
      show(span) {
        field.value = span.field;
        if (span.index !== undefined) index.value = String(span.index);
        loadText();
        if (!highlightOriginal(area, raw(), span)) message('This span no longer matches a valid original selection.', [], true);
      },
      content: node('div', { className: 'representation stack' }, grid(field, index), area, proposalDraft ? actions(role,
        button('Add selected proposal evidence', () => {
          try {
            proposalDraft.evidence.push(evidenceFromSelection(original, field.value, Number(index.value),
              area.selectionStart, area.selectionEnd, role.value));
            renderProposals();
          } catch (error) {
            message(error.message, [], true);
          }
        })) : null),
    };
  }

  root.replaceChildren(node('h2', null, 'Development annotation proposals'));
  if (!proposalView) {
    const file = node('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Authorized proposal JSON' });
    root.append(note('Viewing proposals records development exposure for this record and family, including when every proposal is rejected.'),
      node('details', null, node('summary', null, 'Proposal bundle identity'), node('pre', null, JSON.stringify(context, null, 2))),
      actions(file, button('Import proposals', () => {
        if (!requireSaved()) return;
        const selected = file.files[0];
        if (!selected || selected.size > 2 * 1024 * 1024) return message('Choose a proposal JSON file under 2 MiB.', [], true);
        run(async () => {
          let bundle;
          try { bundle = JSON.parse(await selected.text()); } catch (cause) {
            throw new Error('The proposal file is invalid JSON.', { cause });
          }
          const { revision } = await call('import-proposals', { bundle });
          current.revision = revision;
          current.hasProposals = true;
          await refresh();
          renderProposals();
          message('Bundle saved. Open it explicitly to view suggestions.');
        });
      }), button('View proposals', () => {
        if (!requireSaved() || !window.confirm('View these proposals and record development exposure for this record and family?')) return;
        run(async () => {
          proposalView = await call('view-proposals', { confirm: true });
          current.record = proposalView.record;
          current.revision = proposalView.revision;
          current.assistance = 'tazascan:ai-assisted-development-v1';
          await refresh();
          renderRecord();
        });
      }, { disabled: !current.hasProposals })));
    return;
  }
  const viewer = quoteViewer();
  const { bundle, decisions } = proposalView;
  root.append(note(`${label(bundle.origin)} · ${bundle.method} · ${bundle.method_version}`),
    actions(button('Close proposal view', () => {
      if (canLeave()) run(async () => { await closeProposals(); renderRecord(); });
    })),
    viewer.content);
  for (const proposal of bundle.proposals) {
    const status = Object.hasOwn(decisions, proposal.id) ? decisions[proposal.id] : null;
    const editing = proposalDraft?.id === proposal.id;
    const shown = editing ? proposalDraft : proposal;
    root.append(node('section', { className: 'event stack' },
      node('h3', null, `${label(shown.category_id)} · ${label(shown.statement)} · ${label(shown.assessment)}`),
      proposal.notes ? note(proposal.notes) : null,
      editing ? grid(
        control('Corrected category', select(shown.category_id, values('category'), value => { shown.category_id = value; })),
        control('Corrected statement', select(shown.statement, values('statement'), value => { shown.statement = value; })),
        control('Corrected assessment', select(shown.assessment, values('assessment'), value => { shown.assessment = value; }))) : null,
      shown.evidence.map((span, index) => node('div', { className: 'stack' },
        node('blockquote', { className: 'quote original' }, span.quote),
        actions(button(`Show proposed ${span.role} [${span.start}, ${span.end})`, () => viewer.show(span)),
          editing ? button('Remove proposed span', () => { shown.evidence.splice(index, 1); renderProposals(); }) : null))),
      status ? note(label(status)) : editing ? actions(button('Accept correction', () => review(proposal, 'accept', shown)),
        button('Cancel correction', () => { proposalDraft = undefined; renderProposals(); })) : actions(
        button('Accept proposal', () => review(proposal, 'accept'), { disabled: !!proposalDraft }),
        button('Reject proposal', () => review(proposal, 'reject'), { disabled: !!proposalDraft }),
        button('Edit proposal', () => { proposalDraft = structuredClone(proposal); renderProposals(); }, { disabled: !!proposalDraft })),
    ));
  }
}

function previewRecord(record) {
  const preview = $('preview');
  preview.hidden = false;
  preview.open = true;
  $('preview-text').textContent = JSON.stringify(record, null, 2);
}

function sendRecord(action, extra = {}) {
  return post(action, current.revision, { id: current.id, name: current.name, record: current.record, ...extra });
}

function validateRecord(release = false) {
  run(async () => {
    const result = await sendRecord(release ? 'release-check' : 'validate');
    if (release) {
      message(result.issues.length ? 'Current record does not pass the release validator.' : 'Record passed the release checks for the supplied declarations.',
        result.issues, Boolean(result.issues.length));
    } else if (result.issues.length) {
      $('preview').hidden = true;
      message('Draft needs corrections before it can be signed.', result.issues, true);
    } else {
      previewRecord(result.preview);
      message('Structurally valid as entered. The validator cannot verify the factual interpretation.');
    }
    feedback.scrollIntoView({ block: 'nearest' });
  });
}

function workflow() {
  const { fixture, history, id, reviewKind } = current;
  if (fixture) return card(node('h2', null, 'Synthetic reference'),
    note('Read-only example. Create a new demo draft to practice the review workflow.'));
  const recorded = history.length;
  const adjudicated = history.at(-1)?.kind === 'adjudication';
  const nextAction = reviewKind ? 'finish-review' : !recorded ? 'finish-first' : recorded === 1 ? 'begin-review' : 'adjudicate';
  const nextLabel = reviewKind ? 'Save blind decisions' : !recorded ? 'Sign first pass' : recorded === 1 ? 'Start blind review' : 'Save adjudication';
  const markWorkflowDirty = () => { workflowDirty = true; };
  const reviewer = input('', markWorkflowDirty, { placeholder: 'ann-01' });
  const date = input('', markWorkflowDirty, { type: 'date' });
  const decision = textArea('', markWorkflowDirty);
  const kind = select('second', [['second', 'Second pass (same annotator)'], ['independent', 'Independent pass (different reviewer)']], markWorkflowDirty);

  return card(node('h2', null, 'Review and adjudication'),
    note(reviewKind ? 'Prior assessments, evidence selections and notes are hidden. Assess independently from the original sources.' :
      !recorded ? 'Signing preserves this pass. Review starts with a blank assessment matrix.' :
        'A repeated pass by one annotator is an intra-annotator check. Resolve differences before exporting.'),
    history.length ? node('details', null, node('summary', null, `Saved pass snapshots (${history.length})`),
      history.map(pass => node('details', null, node('summary', null, `${label(pass.kind)} · ${pass.reviewer_id} · ${pass.date}`),
        pass.decision ? note(pass.decision) : null,
        node('pre', null, JSON.stringify({ quality: pass.record.quality, ground_truth: pass.record.ground_truth,
          annotation_notes: pass.record.annotation.notes }, null, 2))))) : null,
    adjudicated ? note('Adjudication is signed. A revised capture requires a new record.') : current.phase === 'reviewed' ?
      actions(button('Start adjudication', () => {
        if (!window.confirm('Open an adjudication draft and withhold this record from export until the decision is signed?')) return;
        run(async () => {
          await post('begin-adjudication', current.revision, { id });
          await refresh();
          await showRecord(id);
          message('Adjudication draft opened. Both prior passes are preserved.');
        });
      })) :
      node('form', { className: 'stack', onsubmit: event => {
        event.preventDefault();
        if (nextAction === 'begin-review' && !window.confirm('Start a blind view of this source? Close any other tabs showing the previous pass.')) return;
        run(async () => {
          const extra = { reviewer: reviewer.value, date: date.value, decision: decision.value, kind: kind.value };
          const result = nextAction === 'begin-review' ? await post(nextAction, current.revision, { id, ...extra }) : await sendRecord(nextAction, extra);
          await refresh();
          await showRecord(id);
          message(nextAction === 'begin-review' ? 'Blind draft opened. Prior pass snapshots are hidden.' :
            result.phase === 'reconciliation required' ? 'Blind decisions saved. Resolve the differences in adjudication before export.' :
              'Pass saved and retained in the local review history.');
          feedback.scrollIntoView({ block: 'nearest' });
        });
      } },
      grid(nextAction === 'begin-review' ? control('Pass type', kind) : null,
        nextAction !== 'finish-review' ? control('Reviewer pseudonym', reviewer) : null,
        nextAction !== 'begin-review' ? control('Pass date', date) : null),
      nextAction === 'adjudicate' ? control('Adjudication decision', decision) : null,
      actions(node('button', { className: 'primary', type: 'submit' }, nextLabel))),
  );
}

function renderRecord(keepRepresentationsOpen = false) {
  const { id, name, phase, record, fixture, history, reviewKind } = current;
  const readonly = readOnlyRecord();
  const frozen = fixture || Boolean(history.length) || Boolean(reviewKind);
  const originalPanel = representationPanel(record, frozen);
  if (keepRepresentationsOpen) originalPanel.open = true;
  editor.replaceChildren(
    node('section', { id: 'record-toolbar', className: 'card stack' }, node('div', { className: 'heading-line' },
      node('div', null, node('h1', null, name || id), node('small', null, `${id} · Dataset ${workspace.datasetVersion}`)),
      node('span', { className: 'phase' }, phase)),
    node('div', { className: 'heading-line' },
      node('div', { className: 'progress' }, node('progress', { id: 'assessment-progress', max: 15, 'aria-label': 'Category assessment progress' }),
        node('span', { id: 'progress-label' })),
      actions(button('Previous', () => moveRecord(-1), { id: 'previous-record' }),
        button('Next', () => moveRecord(1), { id: 'next-record' }))),
    current.assistance ? note(current.assistance === 'tazascan:ai-assisted-development-v1'
      ? 'AI-assisted development record. Human reviews do not remove exposure.' : 'Development-exposed family. Ineligible for independent review.') : null,
    !proposalView ?
    actions(!readonly ? button('Save draft', () => run(async () => {
      const { revision } = await sendRecord('save-draft');
      current.revision = revision;
      dirty = false;
      $('save-state').textContent = 'Draft saved';
      await refresh();
      message('Draft saved. Unassessed cells remain unassessed.');
    }), { className: 'primary' }) : null,
    button('Validate and preview', () => validateRecord()),
    !reviewKind ? button('Check release eligibility', () => validateRecord(true)) : null,
    node('small', { id: 'save-state' }, dirty ? 'Unsaved changes' : 'Loaded from workspace')) : null),
    current.proposalContext ? node('section', { className: 'card stack', id: 'proposal-panel' }) : null,
    productPanel(record, frozen), originalPanel, linkedSources(record),
    qualityPanel(record, readonly),
    node('div', { className: 'columns' }, matrix(record, readonly), node('section', { id: 'evidence', className: 'card stack' })),
    workflow(),
    node('details', { id: 'preview', className: 'card', hidden: true }, node('summary', null, 'Schema-compatible record preview'),
      node('pre', { id: 'preview-text' })),
  );
  updateProgress();
  updateNavigation();
  renderEvidence();
  renderProposals();
}

$('records-tab').addEventListener('click', () => switchView('records'));
$('sources-tab').addEventListener('click', () => switchView('sources'));
$('search').addEventListener('input', () => { if (workspace) renderNav(); });
$('status-filter').addEventListener('change', () => { if (workspace) renderNav(); });
$('language-filter').addEventListener('change', () => { if (workspace) renderNav(); });
document.addEventListener('keydown', event => {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      !['ArrowUp', 'ArrowDown'].includes(event.key) || event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const direction = event.key === 'ArrowUp' ? -1 : 1;
  if (!busy && neighbor(direction)) {
    event.preventDefault();
    moveRecord(direction);
  }
});
$('create').addEventListener('click', () => { if (workspace) newItem(); });

function clearBatchPreview() {
  batchPreview = undefined;
  $('apply-batch').disabled = true;
  $('batch-summary').replaceChildren();
}

$('batch-file').addEventListener('change', clearBatchPreview);
$('preview-batch').addEventListener('click', () => {
  if (busy || !workspace?.developmentImport || dirty || workflowDirty || proposalView) return;
  const file = $('batch-file').files[0];
  if (!file || !/\.json$/iu.test(file.name) || file.size > 2 * 1024 * 1024) {
    message('Choose a prepared JSON bundle under 2 MiB.', [], true);
    return;
  }
  clearBatchPreview();
  run(async () => {
    let batch;
    try { batch = JSON.parse(await file.text()); } catch { throw Error('The collection bundle is invalid JSON.'); }
    if ($('batch-file').files[0] !== file) return;
    const preview = await post('preview-import', workspace.revision, { batch });
    if ($('batch-file').files[0] !== file) return;
    const { summary } = preview;
    $('batch-summary').replaceChildren(note(summary.ready
      ? `${summary.additions} drafts, ${summary.newSources} sources, ${summary.alreadyImported} already imported.`
      : 'The whole batch is blocked. Resolve these issues before importing.'),
    node('ul', null, Object.entries(summary.issues).map(([code, count]) => node('li', null, `${label(code)} (${count})`))));
    if (summary.ready && summary.additions) {
      batchPreview = { batch, revision: preview.revision, previewToken: preview.previewToken };
      $('apply-batch').disabled = false;
    }
  });
});

$('apply-batch').addEventListener('click', () => {
  if (busy || !batchPreview || dirty || workflowDirty || proposalView ||
      !window.confirm('Import these unsigned development drafts and source captures?')) return;
  const { batch, revision, previewToken } = batchPreview;
  clearBatchPreview();
  run(async () => {
    const { summary } = await post('apply-import', revision, { batch, previewToken, confirm: true });
    $('batch-file').value = '';
    await reloadActive();
    message(`Imported ${summary.additions} unsigned drafts and ${summary.newSources} source captures.`);
  });
});

$('export').addEventListener('click', () => {
  if (!workspace || dirty || !window.confirm('Export validated saved records and their linked sources inside this private workspace?')) {
    if (dirty) message('Save or discard draft changes before exporting.');
    return;
  }
  run(async () => {
    const result = await post('export', workspace.revision);
    message(`Exported ${result.count} records and their linked sources to ${result.directory} inside the private workspace.`);
  });
});
window.addEventListener('beforeunload', event => {
  if (!(dirty || workflowDirty || proposalDraft)) return;
  event.preventDefault();
  event.returnValue = true;
});
window.addEventListener('pagehide', () => {
  if (!proposalView) return;
  proposalPageHidden = true;
  const body = JSON.stringify({ action: 'close-proposals', viewToken: proposalView.viewToken });
  proposalView = undefined;
  proposalDraft = undefined;
  $('proposal-panel')?.replaceChildren();
  void fetch('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
});
window.addEventListener('pageshow', event => {
  if (event.persisted && proposalPageHidden) window.location.reload();
});

run(async () => {
  schema = await request('/api/schema');
  await refresh();
  if (workspace.records.length) await showRecord(workspace.records[0].id);
  else editor.replaceChildren(card(node('h1', null, 'Start a record'),
    note('Add a source capture from the Sources tab, then create an annotation draft.')));
});
