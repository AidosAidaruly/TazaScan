import { describe, expect, it } from 'vitest';
import type { AllergenAnalysisInput } from '../../src/allergens/types';
import type { CaseResult } from './benchmark';
import { enumerateCandidates } from './candidates';
import type { Finding, Fixture } from './contracts';
import { fixtures } from './fixtures';
import { compare, fuse, score } from './model-selection';
import { evaluateProduction } from './production-bridge';

const fixture = (id: string) => {
  const result = fixtures.find(item => item.id === id);
  if (!result) throw new Error('Missing test fixture');
  return result;
};
const original = (text: string): AllergenAnalysisInput => ({ ...fixture('en-01').input, ingredientsTextOriginal: text });

function proposal(input: AllergenAnalysisInput, quote: string, category: Finding['category']): Finding {
  const candidate = enumerateCandidates(input).candidates.find(item => item.span.quote === quote);
  if (!candidate || (candidate.scope.kind !== 'direct' && candidate.scope.kind !== 'precautionary' && candidate.scope.kind !== 'ambiguous')) {
    throw new Error('Missing scoped test candidate');
  }
  return { category, statement: candidate.scope.kind, mention: candidate.span,
    ...(candidate.scope.kind === 'precautionary' ? { qualifier: candidate.scope.qualifier } : {}) };
}

function response(findings: Finding[], outcome: CaseResult['outcome'] = { status: 'ok' }): CaseResult {
  return { id: 'test', findings, outcome, diagnostics: [], candidates: [], proposals: [], rejectedPredictions: 0, inference: null };
}

describe('frozen production evaluation bridge', () => {
  it('maps direct and precautionary mentions of the same category independently', () => {
    const row = evaluateProduction('test', original('Contains milk. May contain milk.'));
    expect(row.findings.map(item => [item.category, item.statement, item.mention.quote, item.qualifier?.quote])).toEqual([
      ['milk', 'direct', 'milk', undefined], ['milk', 'precautionary', 'milk', 'May contain'],
    ]);
    expect(row.findings[0]?.mention.start).not.toBe(row.findings[1]?.mention.start);
  });

  it('preserves ambiguous output and native context evidence with exact original slices', () => {
    const row = evaluateProduction('test', fixture('ru-07').input);
    expect(row.native).toMatchObject({ status: 'needs_review', reasons: expect.arrayContaining(['alternative_ingredient']) });
    expect(row.findings).toEqual(expect.arrayContaining([expect.objectContaining({ category: 'gluten_cereals', statement: 'ambiguous' })]));
    expect(row.nativeEvidence.valid).toBe(row.nativeEvidence.total);
    expect(row.nativeEvidence.total).toBeGreaterThan(row.findings.length);
  });

  it('preserves array index and separate warning qualifier location', () => {
    const row = evaluateProduction('test', { ...fixture('en-13').input, ingredients: ['may contain', 'milk,', 'soy, and peanuts.'] });
    const warning = row.findings.find(item => item.statement === 'precautionary');
    expect(warning?.qualifier).toMatchObject({ field: 'ingredients' });
    expect(warning?.mention).toMatchObject({ field: 'ingredients' });
    expect(warning!.mention.index).not.toBe(warning!.qualifier!.index);
    expect(row.nativeEvidence.valid).toBe(row.nativeEvidence.total);
  });

  it('preserves UTF-16 offsets after astral characters and original Unicode spelling', () => {
    const row = evaluateProduction('test', original('🥛, ＷＨＥＡＴ'));
    expect(row.findings[0]?.mention).toEqual({ field: 'ingredientsTextOriginal', start: 4, end: 9, quote: 'ＷＨＥＡＴ' });
  });

  it('keeps source conflict and original-source evidence out of the generated translation', () => {
    const row = evaluateProduction('test', { ...fixture('en-11').input, ingredientsTextTranslatedRu: 'арахис' });
    expect(row.native).toMatchObject({ status: 'needs_review', reasons: expect.arrayContaining(['source_equivalence_unverified']) });
    expect(row.findings.map(finding => finding.mention.field)).toEqual(['ingredientsTextOriginal']);
  });

  it('separates insufficient data, empty usable results and operational failure', () => {
    expect(evaluateProduction('test', fixture('en-13').input)).toMatchObject({
      native: { status: 'insufficient_data', findings: [] }, outcome: { status: 'no_input' },
    });
    expect(evaluateProduction('test', original('Sugar')).outcome).toEqual({ status: 'ok' });
    expect(evaluateProduction('test', original('Sugar'), () => { throw new Error('test'); })).toMatchObject({
      native: null, outcome: { status: 'failed', failure: 'inference' },
    });
  });
});

describe('model-free experimental fusion and scoring', () => {
  it('adds a grounded warning and leaves the baseline and native outcome untouched', () => {
    const input = original('Milk. May contain lupin.');
    const rules = evaluateProduction('test', input);
    const before = structuredClone(rules);
    const nlp = response([proposal(input, 'lupin', 'soy')]);
    const result = fuse(input, rules, nlp, 'grounded');
    expect(result.additions[0]).toMatchObject({ category: 'soy', statement: 'precautionary', qualifier: { quote: 'May contain' } });
    expect(result.result.native).toBe(rules.native);
    expect(rules).toEqual(before);
  });

  it('deduplicates exact evidence and blocks overlapping category or statement assignments', () => {
    const input = original('Milk.');
    const rules = evaluateProduction('test', input);
    const milk = proposal(input, 'Milk', 'milk');
    const soy = { ...milk, category: 'soy' } as const;
    const incompatible = { ...milk, statement: 'precautionary', qualifier: milk.mention } as const;
    const nlp = response([milk, soy, incompatible]);
    expect(fuse(input, rules, nlp, 'union').additions).toEqual([soy, incompatible]);
    expect(fuse(input, rules, nlp, 'grounded').rejected.map(item => item.reason)).toEqual([
      'exact_duplicate', 'unverified_scope', 'overlapping_conflict',
    ]);
  });

  it('rejects competing new meanings without choosing by arrival order', () => {
    const input = original('Lupin.');
    const rules = evaluateProduction('test', input);
    const soy = proposal(input, 'Lupin', 'soy');
    const milk = { ...soy, category: 'milk' } as const;
    for (const findings of [[soy, milk], [milk, soy]]) {
      const result = fuse(input, rules, response(findings), 'grounded');
      expect(result.additions).toHaveLength(0);
      expect(result.rejected.map(item => item.reason)).toEqual(['overlapping_conflict', 'overlapping_conflict']);
    }
  });

  it('handles invalid slices and abstention or failure without losing production findings', () => {
    const input = original('Milk, lupin.');
    const rules = evaluateProduction('test', input);
    const item = proposal(input, 'lupin', 'soy');
    expect(fuse(input, rules, response([{ ...item, mention: { ...item.mention, quote: 'soy' } }]), 'union')
      .rejected[0]?.reason).toBe('invalid_evidence');
    for (const outcome of [{ status: 'failed', failure: 'timeout' }, { status: 'abstained' }] as const) {
      expect(fuse(input, rules, response([item], outcome), 'grounded').result).toBe(rules);
    }
  });

  it('rejects an otherwise grounded NLP proposal when competing sources are unresolved', () => {
    const input = fixture('en-11').input;
    const item = proposal(input, 'milk', 'soy');
    const rules = evaluateProduction('test', input);
    expect(fuse(input, rules, response([item]), 'grounded').rejected[0]?.reason).toBe('unresolved_source');
  });

  it('applies masks and expected labels after inference and fusion', () => {
    const input = original('Milk, lupin.');
    const milk = proposal(input, 'Milk', 'milk');
    const soy = proposal(input, 'lupin', 'soy');
    const rules = evaluateProduction('test', input);
    const nlp = response([soy]);
    const masked: Fixture = { id: 'test', input, expected: [milk], language: 'en', scenarios: [], assessable: [milk] };
    const visible: Fixture = { ...masked, expected: [soy, milk], assessable: [soy, milk] };
    const fused = [fuse(input, rules, nlp, 'grounded').result];
    expect(fused[0]?.findings).toEqual(expect.arrayContaining([soy]));
    expect(score([masked], fused).all.typed).toMatchObject({ tp: 1, fp: 0, fn: 0 });
    expect(score([visible], fused).all.typed).toMatchObject({ tp: 2, fp: 0, fn: 0 });
    expect(compare([visible], fused, [rules])).toMatchObject({ sharedTrue: 1, novelTrue: [{ id: 'test', finding: soy }], novelFalse: [] });
    expect(compare([{ ...visible, expected: [milk] }], fused, [rules]).novelFalse).toEqual([{ id: 'test', finding: soy }]);
  });
});
