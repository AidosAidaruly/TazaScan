# TAZA-16 Stage 10.4.2a · Multilingual semantic diagnostics

The pinned E5 engine submitted and ranked **52 Russian candidates**, with **zero raw proposals**. All 11 assessable Russian positive cells had an exact candidate anchor. The observed loss was at ranking and selection. The Russian input exclusions, which occurred on two other records, do not explain those missed positive cells. Kazakh had 51 inferred candidates and three raw proposals, with one correct typed cell. All three proposals were withheld by fusion.

## Questions and method

The experiment asks where evidence stops progressing from extraction to semantic selection and fusion, and whether the known whey discrepancy can be reproduced by controlling the E5 batch. It uses the Stage 10.4.1 comparative runner, preserving the same input records, masks, budgets, rules-v2, source policy, English prototype descriptions, E5 initial threshold and margin, positive reference map, and fusion decisions. Stage 9.4 model selection, Stage 9.6 validation, and Stage 10.2–10.4.1 results remain separate historical work. [Model selection](../model-selection-report.md) · [Semantic validation](../validation/README.md) · [Foundation](../hybrid/README.md) · [Fusion](../hybrid/FUSION.md) · [Comparative benchmark](../hybrid/COMPARATIVE.md)

The frozen exposed development set has 45 fixtures, 506 assessable cells, 34 typed positive cells, and SHA-256 `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. The runtime uses the pinned quantized multilingual E5 Small revision `761b726dd34fb83930e26aab4e9ac3899aa1fa78`, CPU ONNX Runtime 1.24.3 and tokenizer 0.1.3. It retains four threads, batch size 16, 512 token limit, the 0.82 floor, and the 0.025 category and confounder margins. The report records hashes for all three model/tokenizer files, the worker state, policy identities, Git base revision, and whether the tree was modified.

The optional capture points are the engine's eligibility decision, the original runtime submission, the adapter's pre-filter category and confounder scores, and the worker's encoded batch dimensions and masks. Phase traces keep raw and optional context inference separate. They do not add model calls to the primary comparison. Re-enumeration reconstructs source leaf relationships for annotation only. Exact spans are verified against the stored field or array entry. Candidate IDs already have exact-span deduplication in the enumerator. Within an inference request, multiple candidates with identical normalized text share one embedding and retain separate original anchors. A candidate without instrumentation data has null ranks or token counts. A winning score is cosine similarity, with no calibrated probability interpretation.

Cell attribution classifies observed stages using exact and overlapping source-anchored candidates. A correctly typed cell and its exact evidence are separate checks. For a raw miss, the diagnostic reports unavailable source, missing extraction, exclusion, operational failure, absent diagnostics, unresolved scope/qualifier, wrong category winner, or one or multiple selection gates. Scope checks require the original qualifier for a precautionary target. Other observed gates and downstream reasons are retained. This is a coverage and failure audit, not causal credit to every overlapping candidate. The runtime has no tokenizer truncation configured in its pinned tokenizer JSON and rejects overlength encodings. If a worker fails before returning metadata, the trace does not guess a tokenization cause. Missing references, plant-source contradictions, invalid evidence and ambiguous native scope appear in the distinct fusion decisions. No independent holdout or human-reviewed development files were opened.

## Frozen-run observations

The instrumented run, uninstrumented rerun, and saved Stage 10.4.1 checkpoint matched on all 45 fixtures for raw proposals and their scores, fusion decisions, and scored arm outputs. Instrumented and uninstrumented runs each made 44 embedding calls, including initialization and optional context. The 12 separately identified batch-study calls are excluded from that comparison. Native model artifacts matched their pinned hashes. No raw operational failures occurred.

| Language | Fixtures / typed positives | Positive cells with an exact extracted anchor | Eligible / submitted / ranked | Raw proposals | Abstained fixtures | Positive reference / supported |
| --- | --- | ---: | --- | ---: | ---: | --- |
| English | 14 / 10 | 10 | 61 / 61 / 61 | 14 | 5 | 5 / 5 |
| Russian | 14 / 11 | 11 | 52 / 52 / 52 | 0 | 12 | 0 / 0 |
| Kazakh | 14 / 10 | 10 | 51 / 51 / 51 | 3 | 10 | 0 / 0 |
| Mixed | 3 / 3 | 3 | 5 / 5 / 5 | 2 | 2 | 2 / 0 |

English, Russian and Kazakh each had one source conflict and one insufficient-input fixture. Those six fixtures were fully masked. Mixed had neither. The exact-anchor column describes extraction, including anchors with incompatible scope. It does not assert that every exact anchor was submitted or selected.

| Language | Winner cosine median | Category margin median | Confounder margin median | Below floor / category margin fail / confounder fail |
| --- | ---: | ---: | ---: | --- |
| English | 0.811694 | 0.022552 | 0.011798 | 39 / 37 / 44 |
| Russian | 0.779756 | 0.009475 | −0.004808 | 50 / 48 / 50 |
| Kazakh | 0.794914 | 0.009887 | 0.001015 | 43 / 44 / 48 |
| Mixed | 0.790034 | 0.018926 | −0.005871 | 3 / 3 / 3 |

Gate counts overlap. The JSON includes the score and margin range by language and the full per-candidate histories. Successful raw candidate encodings had at most 13 tokens, including the query prefix and special tokens. No observed truncation explains the language differences.

| First observable classification for a typed positive | EN | RU | KK | Mixed |
| --- | ---: | ---: | ---: | ---: |
| Raw cell recovered | 7 | 0 | 1 | 2 |
| Wrong winning category on all local scope-compatible ranked candidates | 1 | 3 | 4 | 1 |
| Below threshold on a correctly ranked candidate | 0 | 2 | 0 | 0 |
| Confounder rejection | 1 | 1 | 3 | 0 |
| Multiple or unresolved selection gates | 1 | 5 | 2 | 0 |

### Evidence examples

- **Russian.** On `ru-01`, `соя` won soy at 0.818853 and passed both margins, but fell short of the floor. On `ru-05`, the warning anchor `арахиса` ranked gluten cereals first at 0.779938. Only two Russian candidates across the run passed the floor. The milk anchors `молоко` and `МОЛОКО` scored 0.837457 and 0.843994. Their best confounder leads were 0.009169 and 0.013448. The first also fell short of the category margin. Fusion received no Russian proposals to accept or reject.
- **Kazakh.** The direct anchor `сүт` in `kk-01` won milk at 0.873112 but failed the confounder gate. The whey anchor `сүт сарысуы` in `kk-02` won milk at 0.843123 but failed both margins. Raw E5 proposed soy on `соя лецитині` and its child `соя` in `kk-12`. One correct typed cell was recovered before fusion. Both proposals lacked positive whole-phrase reference support. The third Kazakh proposal, `соя` in `kk-07`, retained ambiguous scope.
- **Mixed.** On `mix-01`, `egg` and the warning anchor `soy` cleared the raw gates. Both had positive reference support. Existing native scope ambiguity blocked the typed fusion additions. On `mix-03`, `жержаңғақ` ranked gluten cereals first at 0.783481. The observed mixed-language behavior cannot be generalized from three records.
- **English.** The `milk` anchor within `Coconut milk` remained an original, valid slice. The plant-source constraint rejected its association. Five supported proposals added attribution to existing native occurrences. No unique correct typed cell was added by fusion beyond reference-only.

## Controlled whey batch study

The paired variants use the same worker, quantized artifacts, adapter, cached prototypes, and `en-02` anchor `whey protein`. Only the companion batch and order vary. The full list ranks all 12 historical candidates. The filtered list excludes the one unclear parent and submits 11. The target always had eight active tokens. Original token counts and attention masks are captured by the worker, and padded columns are zero in the mask. Masked mean pooling and the same L2 normalization are in force for all variants. The target's returned pooled vector norm was approximately one throughout.

| Variant | Batch × width | Milk score | Lead over runner-up | Lead over best confounder | Selected |
| --- | --- | ---: | ---: | ---: | --- |
| Full | 12 × 19 | 0.847358 | 0.035962 | 0.026052 | Yes |
| Filtered | 11 × 10 | 0.842012 | 0.034292 | 0.024173 | No |
| Singleton | 1 × 8 | 0.839472 | 0.036102 | 0.026635 | Yes |
| Short pair | 2 × 8 | 0.840652 | 0.037169 | 0.027897 | Yes |
| Wide pair | 2 × 19 | 0.841716 | 0.035398 | 0.025488 | Yes |
| Four | 4 × 9 | 0.841657 | 0.037150 | 0.026078 | Yes |
| Eight | 8 × 10 | 0.837631 | 0.034949 | 0.023177 | No |

Identical repeats and reversals of the full and filtered lists reproduced the target's scores and selection. Singleton repeats also matched. Full to filtered changed milk cosine by 0.005346 and confounder margin by 0.001879. Milk still won and cleared both the floor and category margin. The confounder gate caused this selection flip. Singleton changed milk cosine by 0.007886 from full and retained selection. Eight changed it by 0.009727 and abstained. At the same padded width, the singleton and short pair differ. At the same batch size, the short and wide pairs differ. These observations rule out width alone as an explanation. The variants do not isolate input composition, padding, tensor geometry, or quantized-kernel behavior from one another. They do not imply that order is generally irrelevant or that a different inference batch should be substituted into the frozen baseline.

## Development intake and reproducibility

The CLI produces `multilingual-semantic-diagnostics-v1` JSON. It keeps the frozen dataset, optional development input, per-candidate ranks, typed-cell failure attributions, and batch sensitivity separate. Its fixture parity checks compare predictions and policy outcomes rather than timing. The included [development smoke inputs](development-smoke.json) are fictional and unreviewed, with English, Russian, Kazakh, and mixed records. Their labels are fixture expectations for smoke testing. A separate owner-supplied JSON can declare `human_reviewed_development`, per-record reviewed status, source and family IDs, source type, and development exposure. The parser verifies schema labels and exact evidence, including source indexes and warning qualifiers. It does not certify a review or a split. No independent or holdout classification is accepted. Retain private files and any report generated from them outside Git.

From `backend/api`, use the existing installed runtime:

```powershell
$tmpPath = [IO.Path]::GetTempPath()
$runtime = Join-Path $tmpPath 'TazaScan-TAZA-15-e5-runtime'
$artifacts = Join-Path $tmpPath 'TazaScan-TAZA-15-e5-761b726'
$baseline = Join-Path $tmpPath 'TazaScan-TAZA-16-comparative.json'
$report = Join-Path $tmpPath 'TazaScan-TAZA-16-multilingual-diagnostics.json'
node --import tsx research/allergen-nlp/diagnostics/cli.ts --runtime-dir $runtime --artifact-dir $artifacts --history-dir $runtime --baseline-report $baseline --compare-uninstrumented --development-input research/allergen-nlp/diagnostics/development-smoke.json |
  Set-Content -Encoding utf8 -LiteralPath $report
if ($LASTEXITCODE) { throw 'Multilingual diagnostics failed' }
```

`--history-dir` replays the four prior reports without calling the model. `--baseline-report` accepts the saved Stage 10.4.1 JSON for the same fixture hash. `--compare-uninstrumented` runs a separate comparison under the same inference conditions. The optional development data use a separate worker session. Workers are closed in `finally`, and batch-study calls have a 15-second deadline. These runs are behavior diagnostics. They provide no production latency estimate or independent effectiveness claim.

The separate smoke run processed all four synthetic records. One English warning produced a proposal, and the Russian, Kazakh and mixed smoke inputs abstained. Those counts are excluded from the frozen-run aggregates.

## Verification

From `backend/api`, run `npm run test:nlp-benchmark`, `npm run typecheck:nlp-benchmark`, `npm run lint:nlp-benchmark`, `npm run typecheck`, `npm run lint`, and `npm test -- --maxWorkers=2`. The final run passed 205 targeted tests across 13 files, including six new diagnostic tests, and 1,259 backend tests across 73 files. Both type checks and both lints passed. The initial research type check found an unvalidated runtime reply and an iterator type mismatch when measuring a vector norm. The first targeted run found a tie in the synthetic parity test that was intended to select milk. Parsing the runtime reply, using an iterable copy for the norm, and assigning distinct fake prototype axes corrected those verification issues.

All four saved reports replayed 45 rows each and their hashes matched the prior checkpoint. The original evidence and qualifiers in the candidate trace validated against their UTF-16 source slices. Git whitespace checks included all new files. A direct diff of `backend/api/src/allergens` against `d78617b7e9e45db17858286bdcd063fa59e4c36e` confirmed the production freeze.

## Stage 10.4.2b priorities

1. Compare language-matched descriptions and confounders on human-reviewed development anchors, with identical source windows, batch manifests, artifacts, and thresholds. Report each gate and the already observed negative cases before choosing a configuration.
2. Compare multilingual prototype ensembles and ingredient-aware representations independently. Separate ranking gain from the effect of adding deterministic ingredient relationships. Keep the frozen rule, raw, and reference-only controls.
3. Test ingredient-aware and context-aware windows as their own arms. Hold scope and sentence boundaries fixed where possible, and use a separate control to assess padding and batch effects. Include eligible non-allergen confounders and scope adversaries.
4. Report gains and adverse outcomes on distinct development families and by language. The exposed synthetic set is small and cannot establish how much of the loss is caused by English-only descriptions, multilingual embedding geometry, ingredient morphology, or prototype calibration.
