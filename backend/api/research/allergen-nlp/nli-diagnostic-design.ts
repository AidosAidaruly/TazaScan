import { categories } from './contracts';
import type { Category } from './contracts';
import { nliHypotheses, nliPolicy, nliScores } from './mdeberta';
import type { NliPair } from './mdeberta';
import type { DiagnosticItem } from './nli-diagnostic-fixtures';

const en = {
  milk: 'dairy milk', soy: 'soybeans', egg: 'eggs', gluten_cereals: 'gluten-containing cereal grains', peanut: 'peanuts',
} satisfies Record<Category, string>;

export const configurations = [
  { id: 'A-original', form: 'label', hypothesis: 'original' },
  { id: 'B-label', form: 'label', hypothesis: 'concise' },
  { id: 'B-raw', form: 'raw', hypothesis: 'concise' },
  { id: 'B-declarative', form: 'declarative', hypothesis: 'concise' },
  { id: 'B-anchored', form: 'anchored', hypothesis: 'concise' },
  { id: 'C-atomic', form: 'declarative', hypothesis: 'atomic' },
  { id: 'D-matched', form: 'declarative', hypothesis: 'matched' },
] as const;
export type DiagnosticConfiguration = typeof configurations[number];

const russian = {
  milk: 'молока животных', soy: 'соевых бобов', egg: 'яиц', gluten_cereals: 'злаков, содержащих глютен', peanut: 'арахиса',
} satisfies Record<Category, string>;
const kazakh = {
  milk: 'мал сүтінен', soy: 'соя бұршақтарынан', egg: 'жұмыртқадан', gluten_cereals: 'құрамында глютені бар дәнді дақылдардан', peanut: 'жержаңғақтан',
} satisfies Record<Category, string>;

export function diagnosticPremise(item: Pick<DiagnosticItem, 'term' | 'context'>, form: DiagnosticConfiguration['form']): string {
  switch (form) {
    case 'label': return `Named ingredient: ${JSON.stringify(item.term)}.`;
    case 'raw': return item.term;
    case 'declarative': return `The named ingredient is ${item.term}.`;
    case 'anchored': return `Named ingredient: ${JSON.stringify(item.term)}. Surrounding label text, for context only: ${JSON.stringify(item.context ?? item.term)}.`;
  }
}

export type DiagnosticPair = NliPair & { category: Category; head: 'combined' | 'identity' | 'derivative' };

export function diagnosticPairs(item: Pick<DiagnosticItem, 'term' | 'context' | 'language'>, config: DiagnosticConfiguration): DiagnosticPair[] {
  const premise = diagnosticPremise(item, config.form);
  return categories.flatMap((category): DiagnosticPair[] => {
    if (config.hypothesis === 'atomic') {
      return [
        { premise, category, head: 'identity', hypothesis: `The named ingredient is ${en[category]}.` },
        { premise, category, head: 'derivative', hypothesis: `The named ingredient is derived from ${en[category]}.` },
      ];
    }
    const hypothesis = config.hypothesis === 'original' ? nliHypotheses[category] :
      config.hypothesis === 'matched' && item.language === 'ru' ? `Указанный ингредиент получен из ${russian[category]}.` :
      config.hypothesis === 'matched' && item.language === 'kk' ? `Аталған ингредиент ${kazakh[category]} алынған.` :
      `The named ingredient comes from ${en[category]}.`;
    return [{ premise, category, head: 'combined', hypothesis }];
  });
}

export const diagnosticPolicies = {
  original: nliPolicy,
  exploratory: { entailmentFloor: 0.5, categoryMargin: 0.1 },
} as const;
export type PolicyName = keyof typeof diagnosticPolicies;
export type Scores = ReturnType<typeof nliScores>;
export type RankedCategory = { category: Category; head: DiagnosticPair['head']; scores: Scores };

export function rankDiagnosticPairs(pairs: readonly DiagnosticPair[], logits: readonly (readonly number[])[]): RankedCategory[] {
  if (pairs.length !== logits.length) throw new Error('Unexpected diagnostic logit count');
  const best = new Map<Category, RankedCategory>();
  for (const [i, { category, head }] of pairs.entries()) {
    const scores = nliScores(logits[i]!);
    if (scores.entailment > (best.get(category)?.scores.entailment ?? -1)) best.set(category, { category, head, scores });
  }
  return [...best.values()].sort((a, b) => b.scores.entailment - a.scores.entailment);
}

export function diagnosticDecision(ranked: readonly RankedCategory[], name: PolicyName): Category | null {
  const [first, second] = ranked;
  if (!first) return null;
  const score = first.scores;
  const { entailmentFloor, categoryMargin } = diagnosticPolicies[name];
  return score.entailment >= entailmentFloor && score.entailment > Math.max(score.neutral, score.contradiction) &&
    score.entailment - (second?.scores.entailment ?? 0) >= categoryMargin ? first.category : null;
}
