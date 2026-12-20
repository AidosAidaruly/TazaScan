import { captureBundle, prepareBatch } from '../collection/batch.mjs';
import { manualCapture } from '../collection/candidates.mjs';

export const syntheticDisclosures = [
  { language: 'ru', text: '🥣 Рис, сухое молоко, сухое молоко.\r\nМожет содержать сою.',
    milk: 'сухое молоко', qualifier: 'Может содержать', soy: 'сою', correction: 'Рис' },
  { language: 'kk', text: '🥣 Күріш, сү\u0301т, сү\u0301т.\r\nСоя болуы мүмкін.',
    milk: 'сү\u0301т', qualifier: 'болуы мүмкін', soy: 'Соя', correction: 'Күріш' },
];

export function syntheticWorkflowBatch({ classification = 'synthetic_demo',
  datasetVersion = '0.0.0', sharedFamily = false } = {}) {
  const captures = syntheticDisclosures.map((item, index) => manualCapture({
    kind: 'manufacturer', locator: `fictional-workflow-${index}`,
    url: `https://example.invalid/fictional-workflow-${index}`, retrieved_at: '2026-01-01',
    name: `Fictional ${item.language.toUpperCase()} training label`, language: item.language, original_text: item.text,
    original_precautionary_statement: item.text.split('\r\n')[1],
    ingredient_coverage: 'complete', warning_coverage: 'unknown',
    rights: { status: 'pending', basis: 'Invented workflow test data.' },
  }));
  const decisions = captures.map((_, index) => ({
    index: index + 1, family_id: `fictional-workflow-family-${sharedFamily ? 0 : index}`,
    exposure_status: 'screened_no_known_exposure', confirm_review_flags: true,
  }));
  return prepareBatch(captureBundle(classification, captures), { dataset_version: datasetVersion, decisions }).batch;
}

export function syntheticProposals(classification, context, index) {
  const { text, milk, correction } = syntheticDisclosures[index];
  function span(quote, role, last = false) {
    const start = last ? text.lastIndexOf(quote) : text.indexOf(quote);
    return { field: 'ingredientsTextOriginal', start, end: start + quote.length, quote, role };
  }
  return {
    schema_version: 'tazascan-development-proposals-v1', classification, ...context,
    authorization: 'owner_confirmed_development_only', partition: 'development',
    origin: classification === 'synthetic_demo' ? 'synthetic_fixture' : 'ai_assistant',
    method: 'fictional-workflow', method_version: '1.0.0',
    proposals: [
      { id: 'accept-milk', category_id: 'milk', statement: 'direct', assessment: 'present',
        evidence: [span(milk, 'mention', true)], notes: 'Fictional: select the second occurrence.' },
      { id: 'reject-egg', category_id: 'egg', statement: 'direct', assessment: 'present',
        evidence: [span(correction, 'mention')], notes: 'Fictional: deliberately incorrect category and quote.' },
      { id: 'correct-soy', category_id: 'peanut', statement: 'direct', assessment: 'present',
        evidence: [span(correction, 'mention')], notes: 'Fictional: correct the category, scope and spans before accepting.' },
    ],
  };
}

export function correctedSoy(bundle, index) {
  const { text, qualifier, soy } = syntheticDisclosures[index];
  return {
    ...bundle.proposals[2], category_id: 'soy', statement: 'precautionary',
    evidence: [[qualifier, 'qualifier'], [soy, 'mention']].map(([quote, role]) => ({
      field: 'ingredientsTextOriginal', start: text.indexOf(quote),
      end: text.indexOf(quote) + quote.length, quote, role,
    })),
  };
}
