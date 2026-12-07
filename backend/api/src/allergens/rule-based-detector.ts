import { allergenDictionaryVersion, implementedRuleCategories, implementedRuleLanguages } from './allergen-dictionary';
import { preprocessIngredientSource } from './ingredient-preprocessing';
import { selectIngredientSources } from './ingredient-source';
import { scanIngredientStatements, type ArrayStatementContinuation, type IngredientMention } from './ingredient-statements';
import { allergenTaxonomyVersion, type AllergenCategoryId } from './taxonomy';
import type {
  AllergenAnalysisCoverage, AllergenAnalysisInput, AllergenAnalysisResult,
  AllergenEvidence, AllergenFinding, AllergenReviewReason
} from './types';

// Bump the method prefix whenever matching, scoping, or result behavior changes.
export const ruleBasedMethodologyVersion = `rules-v2/${allergenTaxonomyVersion}/${allergenDictionaryVersion}`;

const capabilities = implementedRuleLanguages.map((language) => ({ language, coverage: 'limited' as const }));
type Selected = Extract<ReturnType<typeof selectIngredientSources>, { status: 'selected' }>;

export function analyzeAllergensWithRules(input: AllergenAnalysisInput): AllergenAnalysisResult {
  const selection = selectIngredientSources(input);
  const base = {
    productId: selection.productId, inputRevision: selection.inputRevision,
    mode: 'rules' as const, methodologyVersion: ruleBasedMethodologyVersion
  };
  const coverageBase = { categoryIds: implementedRuleCategories, languageCapabilities: capabilities };
  if (selection.status === 'unavailable') {
    return {
      ...base, status: 'insufficient_data', findings: [], reasons: [selection.reason],
      coverage: { ...coverageBase, input: 'unavailable', sourceField: null, languageHints: [], observedScripts: [] }
    };
  }

  const primary = scanRepresentation(selection.primary);
  const russian = selection.alternatives.find(({ representation }) => representation.field === 'ingredientsTextRu');
  const fallback = russian && (primary.unsupportedHint || primary.recognizedWords === 0)
    ? scanRepresentation(russian.representation) : undefined;
  const selected = fallback && fallback.recognizedWords > 0 ? fallback : primary;
  const usesFallback = selected !== primary;
  const reasons = new Set([...primary.reasons, ...selected.reasons]);
  const possibleConflict = selection.alternatives.some(({ comparison }) => comparison === 'possible_conflict');
  const conflictingCategories = usesFallback ? findStatementConflicts(primary, selected) : new Set<AllergenCategoryId>();
  if (possibleConflict || conflictingCategories.size > 0) reasons.add('source_conflict');
  if (selection.alternatives.some(({ comparison }) => comparison === 'unverified_equivalence')) {
    reasons.add('source_equivalence_unverified');
  }

  if (primary.unsupportedHint || selected.unsupportedHint) reasons.add('unsupported_clause_language');
  if (primary.unknownWords > 0 || selected.unknownWords > 0 || selected.recognizedWords === 0) {
    reasons.add('unrecognized_clause_content');
  }
  const limitedInput = reasons.has('unsupported_clause_language') || reasons.has('unrecognized_clause_content') || usesFallback;
  const coverage: AllergenAnalysisCoverage = {
    ...coverageBase,
    input: selected.recognizedWords === 0 ? 'unrecognized' : limitedInput ? 'partial_or_uncertain' : 'recognized_vocabulary',
    sourceField: selected.field, languageHints: selected.hints, observedScripts: selected.scripts
  };

  const findings = collectFindings(selected.mentions, possibleConflict || selected.unsupportedHint, conflictingCategories);
  if (usesFallback) {
    // Group evidence within each representation. In particular, keep a warning's
    // mention and qualifier together even if another representation names it too.
    findings.unshift(...collectFindings(primary.mentions, possibleConflict || primary.unsupportedHint, conflictingCategories));
  }
  const [firstReason, ...otherReasons] = reasons;
  if (firstReason) {
    return { ...base, coverage, status: 'needs_review', findings, reasons: [firstReason, ...otherReasons] };
  }
  return {
    ...base, coverage, status: 'completed', reasons: [],
    findings: findings.filter((finding) => finding.statement !== 'ambiguous')
  };
}

function scanRepresentation(representation: Selected['primary']) {
  const mentions: IngredientMention[] = [];
  const negatedCategories = new Set<AllergenCategoryId>();
  const reasons = new Set<AllergenReviewReason>();
  const scripts = new Set<AllergenAnalysisCoverage['observedScripts'][number]>();
  const hints = new Set<string>();
  let recognizedWords = 0;
  let unknownWords = 0;
  let previousIndex: number | undefined;
  let continuation: ArrayStatementContinuation | undefined;
  let pendingQualifier = false;

  if (representation.incomplete) reasons.add('partial_ingredient_information');
  for (const source of representation.sources) {
    const prepared = preprocessIngredientSource(source);
    const index = source.reference.index;
    const adjacent = index !== undefined && previousIndex !== undefined && index === previousIndex + 1;
    const scan = scanIngredientStatements(prepared, continuation, adjacent);
    if (pendingQualifier && (!adjacent || (scan.mentions.length === 0 && scan.continuation === undefined))) {
      reasons.add('precautionary_scope_unclear');
    }
    for (const script of prepared.scripts) scripts.add(script);
    if (source.languageHint?.trim()) hints.add(source.languageHint.trim());
    for (const reason of scan.reasons) reasons.add(reason);
    for (const category of scan.negatedCategories) negatedCategories.add(category);
    mentions.push(...scan.mentions);
    recognizedWords += scan.recognizedWords;
    unknownWords += scan.unknownWords;
    pendingQualifier = scan.pendingQualifier;
    continuation = scan.continuation;
    previousIndex = index;
  }
  if (pendingQualifier) reasons.add('precautionary_scope_unclear');
  const unsupportedHint = [...hints].some((hint) => !/^(?:en|ru|kk|und|unknown)(?:-|$)/iu.test(hint));
  return { field: representation.field, mentions, negatedCategories, reasons, recognizedWords, unknownWords, unsupportedHint, hints: [...hints], scripts: [...scripts] };
}

function findStatementConflicts(original: ReturnType<typeof scanRepresentation>, secondary: ReturnType<typeof scanRepresentation>) {
  const conflicts = new Set<AllergenCategoryId>();
  for (const categoryId of implementedRuleCategories) {
    const originalTypes = statementTypes(original.mentions, categoryId);
    const secondaryTypes = statementTypes(secondary.mentions, categoryId);
    if ((originalTypes.size && secondaryTypes.size && ![...originalTypes].some((type) => secondaryTypes.has(type))) ||
        (original.negatedCategories.has(categoryId) && secondaryTypes.has('direct')) ||
        (secondary.negatedCategories.has(categoryId) && originalTypes.has('direct'))) {
      conflicts.add(categoryId);
    }
  }
  return conflicts;
}

function statementTypes(mentions: readonly IngredientMention[], categoryId: AllergenCategoryId) {
  return new Set(mentions.filter((mention) => mention.categoryId === categoryId && mention.statement !== 'ambiguous')
    .map((mention) => mention.statement));
}

function collectFindings(
  mentions: readonly IngredientMention[], downgrade: boolean, conflictingCategories: ReadonlySet<AllergenCategoryId>
): AllergenFinding[] {
  const findings = new Map<string, { finding: AllergenFinding; evidenceKeys: Set<string> }>();
  for (const mention of mentions) {
    const statement = downgrade || conflictingCategories.has(mention.categoryId) ? 'ambiguous' : mention.statement;
    const key = `${mention.categoryId}:${statement}`;
    const previous = findings.get(key);
    const supporting: AllergenEvidence[] = [];
    if (mention.qualifier) supporting.push(mention.qualifier);
    if (mention.context) supporting.push(mention.context);
    if (previous) {
      for (const evidence of [mention.mention, ...supporting]) {
        const key = evidenceKey(evidence);
        if (!previous.evidenceKeys.has(key)) {
          previous.finding.evidence.push(evidence);
          previous.evidenceKeys.add(key);
        }
      }
      continue;
    }

    const base = { categoryId: mention.categoryId, method: 'rule' as const, methodologyVersion: ruleBasedMethodologyVersion };
    const finding: AllergenFinding = statement === 'precautionary' && mention.qualifier
      ? { ...base, statement, evidence: [mention.mention, mention.qualifier, ...(mention.context ? [mention.context] : [])] }
      : { ...base, statement: statement === 'direct' ? 'direct' : 'ambiguous', evidence: [mention.mention, ...supporting] };
    findings.set(key, { finding, evidenceKeys: new Set(finding.evidence.map(evidenceKey)) });
  }
  return [...findings.values()].map(({ finding }) => finding);
}

function evidenceKey(evidence: AllergenEvidence) {
  return `${evidence.field}:${evidence.index ?? ''}:${evidence.start}:${evidence.end}:${evidence.role}`;
}
