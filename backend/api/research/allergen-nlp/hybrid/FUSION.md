# TAZA-16 Stage 10.3 · Experimental evidence fusion

`createHybridFusion` wraps the [Stage 10.2 foundation](README.md). The native rules-v2 result and the raw semantic phase remain available in `foundation`. The research result adds source-verified occurrences, review-only semantic decisions, and separate hybrid and reference-only typed projections. Frozen rules-v2 remains the only automatic production detector.

## Pipeline

```mermaid
flowchart LR
    Input["Stage 10.2 immutable snapshot"] --> Rules["Frozen rules-v2"]
    Input --> NLP["Experimental E5"]
    Rules --> Native["Verified native occurrences and qualifier links"]
    NLP --> Check["Exact original span, source and scope checks"]
    Check --> Constraints["Deterministic source constraints"]
    Check --> Context["Optional phrase rank on the existing worker"]
    Input --> Ref["Versioned ingredient relationships"]
    Native --> Policy["Occurrence and conflict policy"]
    Constraints --> Policy
    Context --> Review["Review diagnostics"]
    Ref --> Policy
    Policy --> Review
    Policy --> Hybrid["Hybrid typed projection"]
    Policy --> Reference["Rules plus references, with no NLP input"]
```

The foundation checks product, revision, and detector identity. The orchestrator additionally requires the local snapshot association before processing either returned phase. Grounding matches proposal IDs, the original source field and index, and exact grapheme-aligned UTF-16 slices to the existing candidate and scope parser. It validates the semantic representation and its source entries against the snapshot. Machine-generated translations and unresolved alternatives cannot supply semantic evidence.

Both projections check the owning clause for explicit English absence cues that the leaf parser can miss, including `free of`, `free from`, `not made with`, and `made without`. A nested ingredient under these cues cannot supply a semantic or reference addition. Independent warnings in separate clauses remain eligible.

Native findings and their grouped evidence remain unchanged in the foundation result. Frozen statement scanning is replayed only to establish which exact original qualifier governs a native mention. This preserves legitimate cross-entry rule links without pairing flattened evidence by proximity. An invalid source slice or unverified native scope blocks both projections and is recorded with the native group and evidence index. A verified nearby observation cannot replace the invalid native result.

Occurrence matching requires the same source field and array index. Exact and overlapping anchors can refer to one event. A validated containing leaf can also link compatible spans when the category, statement, and qualifier agree. A leaf that overlaps more than one compatible rule occurrence is uncertain. Distinct source fields, repeated ingredients at different offsets, and distinct qualifiers retain their own evidence. The projection uses the native mention when reconciliation establishes agreement, or the exact leaf for an addition. It preserves every supporting semantic anchor, qualifier, and method attribution separately. No ranges are stitched. Occurrences are sorted by source, index, position, category, and statement. Typed cells collapse repeated occurrences to a single category and statement pair.

## Policy and positive source support

Policy `evidence-fusion-v1` requires an exact original leaf, a valid direct or precautionary scope, a compatible source, and a positive category relationship. `constraint_pass_through` means that the limited contradiction checks found no problem. It does not establish source, clinical presence, concentration or safety. Every semantic decision is marked `reviewRequired: true`. Raw cosine scores remain in the original semantic proposal.

The separate `ingredient-relations-en-v1` lookup uses whole-phrase English forms. It is independent of the production dictionary. Its entries describe ingredient identity and derivation, not safety or EAEU labelling requirements. The authorities below were consulted on 17 December 2026. No private evaluation labels, product exceptions or fixture IDs are used.

| Relationship IDs | Source and limits |
| --- | --- |
| `dairy-milk`, `egg-identity`, `soy-identity`, `peanut-identity`, `wheat-identity` | Narrow source names plus explicit wheat flour. The project's `gluten_cereals` category determines the wheat mapping. The reference does not extend it to all cereal forms. [CFIA ingredient and allergen labelling examples](https://inspection.canada.ca/en/food-labels/labelling/industry/list-ingredients-and-allergens) · [CFIA allergen source summary](https://inspection.canada.ca/en/food-labels/labelling/industry/food-allergen-labelling) |
| `whey-protein-isolate` | The FCC monograph identifies milk as the source. The unflavoured and unflavored forms are spelling/modifier variants of the same exact ingredient name. Bare or alternative-source wording does not match. [Food Chemicals Codex monograph](https://doi.usp.org/USPFCC/FCC_F100643_04_01.html) |
| `caseinate-salts` | Ammonium, calcium, magnesium, potassium and sodium caseinate are listed under other milk names. Generic origin expressions do not match. [Health Canada milk terminology](https://www.canada.ca/en/health-canada/services/food-nutrition/reports-publications/food-safety/milk-priority-food-allergen.html) |
| `soy-lecithin` | Accept soy or soybean when the leaf explicitly names it as the lecithin source. Generic lecithin remains unresolved. [CFIA ingredient source naming and examples](https://inspection.canada.ca/en/food-labels/labelling/industry/list-ingredients-and-allergens) |

| Case | Policy outcome |
| --- | --- |
| Rule-only result or semantic abstention | Keep verified native occurrences. Record the raw semantic phase. An empty projection describes observations on the supplied text. |
| Rules and NLP agree | Require verified local evidence and positive source support. Link both methods to the occurrence and count one typed cell. |
| NLP-only with positive support | Add a review-only occurrence with an exact leaf and qualifier where applicable. |
| Missing support or ambiguous origin | Retain the proposal as uncertain. `positive_support_missing`, `unresolved_origin`, or `ambiguous_scope`. |
| Contraindicated or invalid proposal | Exclude it from projection. Record `plant_source_conflict`, `negated_scope`, `anchor_mismatch`, `scope_mismatch`, or another evidence reason. Raw failed or rejected claims remain audit data. |
| Scope, qualifier or category disagreement | Preserve the rule finding and withhold the semantic alteration. `scope_disagreement`, `qualifier_disagreement`, `category_conflict`, or `overlapping_assignments`. |
| Native ambiguity | Keep the original ambiguous occurrence. Add a separate experimental typed occurrence only for isolated lexical uncertainty, a matching category and qualifier, and positive whole-phrase and parser scope support. Other ambiguity stays unresolved. |
| Repetition or duplicate windows | Preserve repeated occurrences at distinct offsets and deduplicate compatible windows for one leaf. Reject duplicate raw candidate IDs as malformed. |
| Incomplete or conflicting sources | Keep valid local native evidence. Unverified or confirmed applicability conflicts block additions. Partial coverage supplies no negative conclusion. |
| Raw semantic failure, unsupported input or identity mismatch | Keep valid native output and mark the hybrid projection `not_evaluated`. The deterministic reference arm can still execute on a valid native input under its own eligibility rules. |
| Cancelled request, insufficient data or invalid native result | Publish neither projection. Retain the foundation envelope for diagnostics. |

The Stage 9.6 proposal checks and source constraints are shared. Optional phrase ranking uses the already bounded Stage 9.5 context scheduler. It returns explicit completed, unavailable, or unrequested diagnostics. Per-proposal diagnostics distinguish agreement, competing category, abstention and unavailable context. The same-model phrase rank is descriptive in this policy. Its availability, disagreement or abstention cannot change a reference-supported decision. This prevents an optional runtime failure from granting an addition it would otherwise block. Stage 9.6's historical combined policy remains intact. Unlike that policy, Stage 10.3 uses a separate positive relationship check and leaves mandatory phrase agreement for a future ablation.

## Projections and ablation

`typed-occurrences-v1` produces evidence-bearing occurrences compatible with the existing research `Finding` shape, plus unique `(category, statement)` cells. Only direct and precautionary cells enter the existing primary endpoint. Ambiguous cells are retained separately. Apply identical externally frozen assessment masks during scoring. A failed raw semantic phase is a failed hybrid run under the current methodology even if valid native output remains available. An optional diagnostic failure is recorded separately from the deterministic decision. The foundation and fusion modules do not load labels or masks.

The reference-only arm scans the same locally scoped leaves without consulting E5 proposals or phrase scores, then applies the same matching and conflict rules. Under this exact-lookup policy, successful NLP additions draw from the same relationships available to the reference-only arm. The hybrid can change candidate selection, attribution and conflicts. Any recall shared with the reference arm is evidence of the additional ingredient knowledge, with no independent basis for crediting the gain to NLP. The existing unrestricted union in the historical research suite remains an optional comparison arm. Stage 10.4 should compare frozen rules, reference-only, raw NLP, historical-style union and the defensible policy on identical data and masks, reporting evidence, coverage, failures, and support by language.

## Demonstrations and reproduction

In the model-free tests, an injected `caseinate` proposal for `Potassium caseinate` produced an experimental milk cell that the native result missed. The reference-only arm recovered the same cell. The same tests verify cancellation with a late context response and a worker crash that leaves deterministic coconut and whey decisions intact.

The bounded integrated smoke used the existing pinned E5 CPU worker. The pre-commit rerun reproduced these synthetic outcomes and verified that the model artifacts and saved reports were byte-for-byte unchanged.

| Input | Observed outcome |
| --- | --- |
| `Milk` | E5 proposed milk on the full anchor. Fusion linked both methods to one direct milk occurrence. |
| `Coconut milk` | E5 proposed milk from the shorter `milk` anchor. The plant-source constraint rejected it. The projection contained no cells. |
| `Unflavoured whey protein isolate` | E5 proposed milk on `whey protein` and abstained on the full phrase. The reference-backed typed addition retained native ambiguity as a separate event. |
| `Soybean lecithin` | Two E5 windows linked to the one native soy occurrence. The result contained one direct soy cell. |
| `Milk` after worker shutdown | Raw semantics returned `shutdown`, the direct milk native result remained, and the hybrid projection was unavailable. |

From `backend/api` with the existing installation:

```powershell
npx --no-install vitest run research/allergen-nlp/hybrid/fusion.test.ts
npm run test:nlp-benchmark
npm run typecheck:nlp-benchmark
npm run typecheck
npm run lint:nlp-benchmark
npm run lint
npm test -- --maxWorkers=2
```

Implementation verification passed 26 fusion tests, 195 targeted research tests across 11 files, and 1,249 backend tests across 71 files with `--maxWorkers=2`. Both type checks and both lint commands passed. The first research type check exposed widened literal types and a test fixture that did not guarantee a nonempty proposal tuple. Explicit types and the tuple guard corrected those issues. Final tests also verify that corrupt native evidence blocks both projections while the native payload remains available.

Pre-commit review found that the leaf parser treated the nested ingredient in `Free of (milk)` as direct. A fusion-only guard now blocks that path in both projections and preserves an independent `May contain milk` warning in the regression test. The rerun passed 27 fusion tests, 196 targeted tests and 1,250 backend tests across 71 files. Type checking and lint passed again. Neither the frozen rule detector nor the historical NLP parser changed.

Use the model-free saved-report replay in the [Stage 10.2 verification section](README.md#verification-and-reproduction). The 45 fixtures, 506 assessable cells and expected SHA-256 `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57` were independently verified without recomputing model predictions.

To reproduce the bounded smoke with the same existing artifacts:

```powershell
@'
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { analyzeAllergensWithRules } = require('./src/allergens/rule-based-detector.ts');
const { createLocalE5Runtime } = require('./research/allergen-nlp/engine/e5-runtime.ts');
const { createExperimentalNlpEngine } = require('./research/allergen-nlp/engine/engine.ts');
const { createHybridFusion } = require('./research/allergen-nlp/hybrid/fusion.ts');
const model = createExperimentalNlpEngine(createLocalE5Runtime({
  artifactDir: join(tmpdir(), 'TazaScan-TAZA-15-e5-761b726'),
  runtimeDir: join(tmpdir(), 'TazaScan-TAZA-15-e5-runtime'),
}));
const fusion = createHybridFusion({ rules: analyzeAllergensWithRules, semantic: model.analyzeIngredients, rankContexts: model.rankContexts });
const analyze = async text => {
  const result = await fusion.analyze({ input: {
    productId: 'synthetic-native-smoke', ingredientsTextOriginal: text, ingredientsTextOriginalLanguage: 'en',
    ingredients: [], ingredientsTextRu: null, ingredientsTextTranslatedRu: null,
    source: 'synthetic', dataStatus: 'unverified', lastVerifiedAt: null,
  } });
  console.log(JSON.stringify({ text, semantic: result.foundation.semantic.state, context: result.contextValidation,
    status: result.hybrid.status, cells: result.hybrid.cells,
    decisions: result.decisions.map(value => [value.proposal.anchor.quote, value.disposition, value.reason]) }));
};
(async () => {
  try {
    if ((await model.initialize()).state !== 'ready') throw new Error('Pinned runtime unavailable');
    for (const text of ['Milk', 'Coconut milk', 'Unflavoured whey protein isolate', 'Soybean lecithin']) await analyze(text);
  } finally { await model.shutdown(); }
  await analyze('Milk');
})().catch(error => { console.error(error); process.exitCode = 1; });
'@ | node --import tsx
```

From the repository root:

```powershell
git diff --exit-code d78617b7e9e45db17858286bdcd063fa59e4c36e -- backend/api/src/allergens
git diff --check
foreach ($file in (git ls-files --others --exclude-standard)) {
  git -c core.autocrlf=false diff --no-index --check -- /dev/null $file
}
```

## Limitations

The positive lookup is deliberately narrow and English-only. Cyrillic, Kazakh and mixed-script native original evidence remains preserved. Those properties do not establish multilingual semantic coverage. Scope remains deterministic and conservative when sources diverge or when a label crosses legacy array entries. Stage 10.4 should use human-reviewed development data to investigate language-specific retrieval and richer source relations. The independent holdout, release policy and product integration are outside this stage.
