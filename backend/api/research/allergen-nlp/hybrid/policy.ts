import type { AllergenAnalysisResult } from '../../../src/allergens/types';
import type { SemanticProposal } from '../engine/contracts';
import { checkSourceConstraint } from '../validation/validator';
import type { EvidenceOccurrence, FusionReason, PhraseAssessment, ProposalDecision, ScopedOccurrence } from './fusion-contracts';
import { findRelationship } from './grounding';
import type { CheckedProposal } from './grounding';
import { compareSpans, occursTogether, sameQualifier } from './occurrences';

function reconcile(
  occurrence: ScopedOccurrence,
  native: readonly EvidenceOccurrence[],
  rules: AllergenAnalysisResult,
): { reason: FusionReason; support: boolean; matching?: EvidenceOccurrence } {
  const related = native.filter(existing => occursTogether(existing, occurrence));
  if (related.some(existing => existing.category !== occurrence.category)) {
    return { reason: 'category_conflict', support: false };
  }
  if (related.some(existing => existing.statement !== 'ambiguous' && existing.statement !== occurrence.statement)) {
    return { reason: 'scope_disagreement', support: false };
  }
  if (related.some(existing => !sameQualifier(existing.qualifier, occurrence.qualifier))) {
    return { reason: 'qualifier_disagreement', support: false };
  }
  const typed = related.filter(existing => existing.statement === occurrence.statement);
  if (related.some(existing => existing.statement === 'ambiguous')) {
    // Positive whole-phrase evidence and verified scope can resolve lexical-only uncertainty for research.
    // Global reasons cannot safely identify a more complex per-occurrence downgrade.
    if (related.length !== 1 || rules.reasons.length !== 1 || rules.reasons[0] !== 'unrecognized_clause_content') {
      return { reason: 'ambiguous_native_scope', support: false };
    }
    return { reason: 'resolved_lexical_ambiguity', support: true };
  }
  if (typed.length > 1) return { reason: 'overlapping_assignments', support: false };
  return typed[0] ? { reason: 'same_occurrence', support: true, matching: typed[0] }
    : { reason: 'positive_relationship', support: true };
}

function proposedOccurrence({ anchor, category, scope }: SemanticProposal): ScopedOccurrence {
  return { category, statement: scope.kind, mention: anchor,
    ...(scope.kind === 'precautionary' ? { qualifier: scope.qualifier } : {}) };
}

export function decideSemantic(
  checked: readonly CheckedProposal[],
  native: readonly EvidenceOccurrence[],
  rules: AllergenAnalysisResult,
  assessPhrase: (item: CheckedProposal) => PhraseAssessment,
) {
  const additions: EvidenceOccurrence[] = [];
  const decisions: ProposalDecision[] = [];
  for (const item of checked) {
    const { proposal, phrase, rejection } = item;
    const base = { proposal, reviewRequired: true as const, phraseAssessment: assessPhrase(item) };
    if (rejection) {
      decisions.push({ ...base, disposition: 'rejected', reason: rejection });
      continue;
    }
    if (proposal.scope.kind === 'ambiguous' || !phrase) {
      decisions.push({ ...base, ...(phrase ? { phrase: phrase.span } : {}),
        disposition: 'uncertain', reason: phrase ? 'ambiguous_scope' : 'context_unavailable' });
      continue;
    }
    const sourceConstraint = checkSourceConstraint(proposal.category, phrase.normalizedText);
    const reference = findRelationship(phrase);
    const evidence = { ...base, phrase: phrase.span, sourceConstraint,
      ...(reference?.category === proposal.category ? { referenceId: reference.id } : {}) };
    if (sourceConstraint !== 'constraint_pass_through') {
      decisions.push({ ...evidence, reason: sourceConstraint,
        disposition: sourceConstraint === 'plant_source_conflict' ? 'rejected' : 'uncertain' });
      continue;
    }
    const occurrence = { ...proposedOccurrence(proposal), phrase: phrase.span };
    const competing = checked.some(other => !other.rejection && other.proposal !== proposal &&
      (other.proposal.category !== proposal.category || other.proposal.scope.kind !== proposal.scope.kind) &&
      occursTogether(occurrence, proposedOccurrence(other.proposal)));
    const decision = reconcile(occurrence, native, rules);
    if (competing || !decision.support) {
      decisions.push({ ...evidence, disposition: 'uncertain', reason: competing ? 'overlapping_assignments' : decision.reason });
      continue;
    }
    if (!reference || reference.category !== proposal.category) {
      decisions.push({ ...evidence, disposition: 'uncertain', reason: reference ? 'category_conflict' : 'positive_support_missing' });
      continue;
    }
    decisions.push({ ...evidence, disposition: 'supported', reason: decision.reason });
    // Use one canonical occurrence per exact leaf. Preserve each original anchor separately.
    const mention = decision.matching?.mention ?? phrase.span;
    additions.push({ ...occurrence, mention, evidence: [{ method: 'nlp', proposalId: proposal.candidateId,
      referenceId: reference.id, anchor: proposal.anchor, ...(occurrence.qualifier ? { qualifier: occurrence.qualifier } : {}) }] });
  }
  decisions.sort((a, b) => (a.proposal.anchor && b.proposal.anchor
    ? compareSpans(a.proposal.anchor, b.proposal.anchor) : Number(!!b.proposal.anchor) - Number(!!a.proposal.anchor)) ||
    compareText(a.proposal.candidateId, b.proposal.candidateId) ||
    compareText(a.proposal.category, b.proposal.category) ||
    compareText(JSON.stringify(a.proposal), JSON.stringify(b.proposal)));
  additions.sort((a, b) => compareSpans(a.evidence[0]!.anchor, b.evidence[0]!.anchor));
  return { decisions, additions };
}

const compareText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

export function decideReferences(
  references: readonly (ScopedOccurrence & { referenceId: string })[],
  native: readonly EvidenceOccurrence[],
  rules: AllergenAnalysisResult,
): EvidenceOccurrence[] {
  return references.flatMap(occurrence => {
    const decision = reconcile(occurrence, native, rules);
    if (!decision.support) return [];
    return [{ ...occurrence, mention: decision.matching?.mention ?? occurrence.mention, evidence: [{
      method: 'reference', referenceId: occurrence.referenceId, anchor: occurrence.mention,
      ...(occurrence.qualifier ? { qualifier: occurrence.qualifier } : {}),
    }] }];
  });
}
