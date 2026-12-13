import { describe, expect, it, vi } from 'vitest';
import { configurations, diagnosticDecision, diagnosticPairs, diagnosticPremise, rankDiagnosticPairs } from './nli-diagnostic-design';
import { diagnosticItems, nliControls, parityItemIds } from './nli-diagnostic-fixtures';
import { encodeDiagnosticPair } from './nli-diagnostic-encoding';
import { nliHypotheses, nliScores } from './mdeberta';
import { createDiagnosticBenchmarkAdapter } from './nli-diagnostic-adapter';
import type { Candidate } from './contracts';
import type { NliInfer } from './mdeberta';

describe('predeclared NLI diagnostics', () => {
  it('registers a bounded synthetic matrix, three controls, and a fixed multilingual parity subset', () => {
    expect(diagnosticItems).toHaveLength(36);
    expect(new Set(diagnosticItems.map(item => item.id)).size).toBe(36);
    for (const language of ['en', 'ru', 'kk']) {
      const items = diagnosticItems.filter(item => item.language === language);
      expect(items).toHaveLength(12);
      expect(items.filter(item => item.expected)).toHaveLength(8);
      expect(items.find(item => item.kind === 'ambiguous')?.expected).toBeNull();
    }
    expect(configurations).toHaveLength(7);
    expect(nliControls.map(pair => pair.expected)).toEqual(['entailment', 'neutral', 'contradiction']);
    expect(parityItemIds.every(id => diagnosticItems.some(item => item.id === id))).toBe(true);
  });

  it('preserves the original hypothesis and names the anchor independently from context', () => {
    const item = diagnosticItems.find(row => row.id === 'en12')!;
    expect(diagnosticPairs(item, configurations[0])[0]).toEqual({
      premise: 'Named ingredient: "fig purée".', hypothesis: nliHypotheses.milk, category: 'milk', head: 'combined',
    });
    expect(diagnosticPremise(item, 'raw')).toBe('fig purée');
    expect(diagnosticPremise(item, 'declarative')).toBe('The named ingredient is fig purée.');
    expect(diagnosticPremise(item, 'anchored')).toBe(
      'Named ingredient: "fig purée". Surrounding label text, for context only: "fig purée, buttermilk, lemon zest".',
    );
  });

  it('changes only the hypothesis in the language-matched comparison', () => {
    const ru = diagnosticItems.find(item => item.id === 'ru01')!;
    const kk = diagnosticItems.find(item => item.id === 'kk01')!;
    expect(diagnosticPairs(ru, configurations[6])[0]?.hypothesis).toBe('Указанный ингредиент получен из молока животных.');
    expect(diagnosticPairs(kk, configurations[6])[0]?.hypothesis).toBe('Аталған ингредиент мал сүтінен алынған.');
    expect(diagnosticPairs(kk, configurations[6])[0]?.premise).toBe(diagnosticPairs(kk, configurations[3])[0]?.premise);
    expect(diagnosticPairs(diagnosticItems[0]!, configurations[6])).toEqual(diagnosticPairs(diagnosticItems[0]!, configurations[3]));
  });

  it('retains separate identity and derivative heads and ranks the stronger member', () => {
    const pairs = diagnosticPairs(diagnosticItems[0]!, configurations[5]);
    expect(pairs).toHaveLength(10);
    expect(pairs.slice(0, 2).map(pair => pair.hypothesis)).toEqual([
      'The named ingredient is dairy milk.', 'The named ingredient is derived from dairy milk.',
    ]);
    const raw = pairs.map((_, index) => index === 1 ? [4, 0, 0] : [0, 4, 0]);
    expect(rankDiagnosticPairs(pairs, raw)[0]).toEqual({
      category: 'milk', head: 'derivative', scores: nliScores([4, 0, 0]),
    });
    expect(() => rankDiagnosticPairs(pairs, raw.slice(1))).toThrow('logit count');
  });

  it('keeps entailment dominance and category separation in both policies', () => {
    const milk = { category: 'milk', head: 'combined', scores: { entailment: 0.6, neutral: 0.3, contradiction: 0.1 } } as const;
    const soy = { category: 'soy', head: 'combined', scores: { entailment: 0.3, neutral: 0.6, contradiction: 0.1 } } as const;
    expect(diagnosticDecision([milk, soy], 'original')).toBeNull();
    expect(diagnosticDecision([milk, soy], 'exploratory')).toBe('milk');
    expect(diagnosticDecision([milk, { ...soy, scores: { entailment: 0.55, neutral: 0.4, contradiction: 0.05 } }], 'exploratory')).toBeNull();
    expect(diagnosticDecision([{ ...milk, scores: { entailment: 0.5, neutral: 0.5, contradiction: 0 } }, soy], 'exploratory')).toBeNull();
  });

  it('validates pair special tokens and the unpadded attention mask', () => {
    const encode = vi.fn().mockReturnValue({ ids: [1, 42, 2, 43, 2], attention_mask: [1, 1, 1, 1, 1] });
    expect(encodeDiagnosticPair({ encode }, { premise: 'p', hypothesis: 'h' })).toEqual([1, 42, 2, 43, 2]);
    expect(encode).toHaveBeenCalledWith('p', { text_pair: 'h', add_special_tokens: true });
    encode.mockReturnValue({ ids: [1, 42, 2, 43, 0, 2], attention_mask: [1, 1, 1, 1, 0, 1] });
    expect(() => encodeDiagnosticPair({ encode }, { premise: 'p', hypothesis: 'h' })).toThrow('pair encoding');
  });

  it('transfers the fixed atomic policy in bounded batches while preserving source candidate IDs', async () => {
    const span = { field: 'ingredientsTextOriginal', start: 0, end: 8, quote: 'soybeans' } as const;
    const candidate: Candidate = {
      id: 'anchored-2', span, context: { ...span, quote: 'soybeans, egg' },
      normalizedText: 'soybeans', languageHint: 'ru', scope: { kind: 'direct' },
    };
    const infer = vi.fn<NliInfer>(async pairs => pairs.map(pair =>
      pair.hypothesis === 'The named ingredient is soybeans.' ? [5, 0, 0] : [0, 5, 0]));
    const adapter = createDiagnosticBenchmarkAdapter(infer);
    const response = await adapter.predict([candidate], new AbortController().signal);
    expect(infer.mock.calls.map(([pairs]) => pairs.length)).toEqual([8, 2]);
    expect(infer.mock.calls[0]![0][0]?.premise).toBe('The named ingredient is soybeans.');
    if (response.status !== 'ok') throw new Error('Expected rankings');
    expect(response.predictions.filter(prediction => prediction.selected)).toEqual([
      expect.objectContaining({ candidateId: candidate.id, category: 'soy' }),
    ]);
    expect(response.predictions.every(prediction => !('statement' in prediction) && !('mention' in prediction))).toBe(true);
  });
});
