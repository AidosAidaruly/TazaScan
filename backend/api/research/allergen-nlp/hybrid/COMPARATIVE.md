# TAZA-16 Stage 10.4.1 · Controlled development comparison

On the 45 frozen synthetic fixtures, evidence fusion added **zero uniquely correct typed cells** over the reference-only arm or over frozen rules-v2. The reference-only arm recovered one additional direct milk cell. The unrestricted union recovered three cells and added one false positive. Evidence fusion filtered out that false positive and withheld all three recoveries.

## Questions and design

The experiment tests whether deterministic ingredient knowledge adds coverage, whether raw semantic retrieval recovers different cells, and which gains survive evidence fusion. The working hypotheses were that deterministic references recover some derivatives, an unrestricted union trades precision for recall, and fusion can remove unsupported matches. Unique NLP value requires a correct cell outside the reference-only output, or separately demonstrated improvement in evidence or review utility.

All arms use the same 45 previously exposed synthetic development fixtures, 506 assessable cells, and 34 typed positives. The primary endpoint pools unique direct and precautionary category-by-fixture cells. Ambiguous cells are reported separately. Values outside the frozen mask do not affect classification scores. Failed and unavailable cases keep their masks and contribute missed positives if any. A separate paired comparison requires both arms to return usable results, and retains successful abstentions. There were no operational failures in this run. Three semantic input rejections were source conflicts and three cases had insufficient ingredients. All six were fully masked. D and E report raw semantic abstention even if native findings remain.

| Arm | Implementation |
| --- | --- |
| A | Frozen rules-v2, mapped through the existing production bridge |
| B | A plus deterministic reference-only grounding and Stage 10.3 reconciliation, computed independently of NLP |
| C | Raw typed proposals from the Stage 9.5 engine using E5 initial |
| D | A plus the historical unrestricted-union policy applied to C, with its original evidence and duplicate rules |
| E | Stage 10.3 evidence fusion using the same raw result as C and D, plus optional phrase diagnostics |

A runs once per fixture and its native result is reused by E. A, B and E preserve native findings with their original evidence rules. C, D and E share one fresh raw inference outcome per fixture. The scorer reuses `summarize` and the union reuses `fuse`. The JSON includes per-fixture findings, raw scores, union additions and rejections, fusion decisions, paired cell and evidence changes, and runtime metadata. An unavailable raw run leaves D and E unscored as outputs, with missed positives still counted in end-to-end scoring. The positive registry, scope policies, thresholds and original masks are unchanged.

The fixture SHA-256 is `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. Rules-v2 matches `d78617b7e9e45db17858286bdcd063fa59e4c36e`. Fusion uses `evidence-fusion-v1`, `ingredient-relations-en-v1`, and `typed-occurrences-v1`. Fresh inference used quantized E5 Small at revision `761b726dd34fb83930e26aab4e9ac3899aa1fa78`, CPU ONNX Runtime 1.24.3, tokenizer 0.1.3, four threads, batch size 16, max 512 tokens, cosine floor 0.82 and margin 0.025. The JSON records artifact hashes. Four saved reports replayed independently and were byte-for-byte unchanged. Historical E5 initial scored 11 TP and the historical union 28 TP. Fresh results here use Stage 9.5 source and proposal handling and separately executed runtime predictions. They are not replacements for the historical scores or a controlled attribution of differences.

The machine-readable format is `hybrid-comparative-v1`. The report identifies the execution mode, fixture hash, model and policy versions, and artifact bytes and hashes under `identities.e5Artifact.files`. The pinned artifact checks are:

| Artifact | SHA-256 |
| --- | --- |
| `model_quantized.onnx` | `f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193` |
| `tokenizer.json` | `0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39` |
| `tokenizer_config.json` | `a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b` |

### Historical 11 TP versus fresh 10 TP

Comparing masked typed cells in the saved and fresh reports isolated one change. On `en-02`, the saved run selected direct milk for `whey protein` with cosine 0.847357977. The fresh engine returned `below_selection_policy` after scoring 11 eligible candidates. Both paths enumerated the same 12 candidates. The whey anchor remained eligible and the source was accepted. The excluded candidate was the whole parent phrase `Glaze (orange zest, whey protein isolate)`, classified with unclear scope. The historical harness ranks all candidates and filters invalid scopes after inference. Stage 9.5 filters before handing the candidate batch to the adapter.

A bounded same-worker check alternated the full list and the list without the unclear candidate twice, using the same pinned artifacts, adapter, and configuration. The full list reproduced the exact saved milk score and selection both times. The filtered list gave 0.842012382 and no selection both times. Both scores exceed 0.82. The adapter also requires the category to beat competing categories and confounders by the configured margin. The observed change is reproducible from the batch input difference alone for this fixture. The test did not isolate padding, tensor shape, or kernel effects, and the saved fresh report does not retain the exact losing competitor score. Source rejection, span loss, context fusion, and timeout do not explain this specific cell. There was no model or policy change and no result was substituted into the benchmark.

## Aggregate outcomes

| Arm | TP/FP/FN | Precision | Recall | F1 | Evaluated / unavailable | Abstained | Operational failures |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: |
| A | 24/0/10 | 100% | 70.6% | 82.8% | 42 / 3 | 0 | 0 |
| B | 25/0/9 | 100% | 73.5% | 84.7% | 42 / 3 | 0 | 0 |
| C | 10/1/24 | 90.9% | 29.4% | 44.4% | 39 / 6 | 29 | 0 |
| D | 27/1/7 | 96.4% | 79.4% | 87.1% | 39 / 6 | 29 | 0 |
| E | 24/0/10 | 100% | 70.6% | 82.8% | 39 / 6 | 29 | 0 |

Coverage was 93.3% for A/B and 86.7% for C/D/E. Raw abstention was 64.4% of 45 attempts. The operational failure rate was 0/45 in all arms.

| Endpoint, TP/FP/FN | A | B | C | D | E |
| --- | --- | --- | --- | --- | --- |
| Direct | 15/0/9 | 16/0/8 | 5/1/19 | 17/1/7 | 15/0/9 |
| Precautionary | 9/0/1 | 9/0/1 | 5/0/5 | 10/0/0 | 9/0/1 |
| Ambiguous | 3/8/0 | 3/8/0 | 2/0/1 | 3/8/0 | 3/8/0 |
| Milk, typed | 5/0/5 | 6/0/4 | 0/1/10 | 5/1/5 | 5/0/5 |
| Soy, typed | 4/0/1 | 4/0/1 | 3/0/2 | 5/0/0 | 4/0/1 |
| Egg, typed | 6/0/1 | 6/0/1 | 3/0/4 | 7/0/0 | 6/0/1 |
| Gluten cereals, typed | 4/0/1 | 4/0/1 | 3/0/2 | 5/0/0 | 4/0/1 |
| Peanut, typed | 5/0/2 | 5/0/2 | 1/0/6 | 5/0/2 | 5/0/2 |

## Paired ablation

All paired subsets retained the full 506-cell mask because excluded cases contributed no assessable cells.

| From → to | Paired fixtures | Recovered TP | Added FP | Removed FP | Lost TP | Missed by both | Evidence added / removed | Method changes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| A → B | 42 | 1 | 0 | 0 | 0 | 9 | 1 / 0 | 6 |
| A → C | 39 | 3 | 1 | 0 | 17 | 7 | 10 / 27 | 9 |
| A → D | 39 | 3 | 1 | 0 | 0 | 7 | 7 / 0 | 0 |
| D → E | 39 | 0 | 0 | 1 | 3 | 7 | 0 / 7 | 5 |
| B → E | 39 | 0 | 0 | 0 | 1 | 9 | 0 / 1 | 6 |

B and E shared the 24 correct baseline cells. B alone added direct milk for the whey isolate fixture. Raw E5 abstained on that fixture, although it proposed a whey relation on the separately worded historical Stage 10.3 smoke input. D alone recovered direct wheat in `steamed wheat` and direct egg and precautionary soy on the mixed fixture. E withheld wheat for missing positive whole-phrase support and the mixed scopes for existing unresolved native ambiguity. E rejected the milk association inside `Coconut milk`. C abstained on the historical negation fixture. Five supported E proposals added method attribution to existing occurrences. They added no typed cells. These observations are consistent with Stage 10.3 requiring the same exact reference vocabulary available to B before accepting additions. Candidate selection and conflicts can restrict E further.

## Language and evidence

Each metric cell is precision/recall/F1 in percent. Undefined precision is shown as a dash.

| Language | Fixtures / mask / typed positives | A | B | C | D | E |
| --- | --- | --- | --- | --- | --- | --- |
| English | 14 / 158 / 10 | 100/70/82.4 | 100/80/88.9 | 87.5/70/77.8 | 88.9/80/84.2 | 100/70/82.4 |
| Russian | 14 / 159 / 11 | 100/81.8/90 | 100/81.8/90 | —/0/0 | 100/81.8/90 | 100/81.8/90 |
| Kazakh | 14 / 159 / 10 | 100/80/88.9 | 100/80/88.9 | 100/10/18.2 | 100/80/88.9 | 100/80/88.9 |
| Mixed | 3 / 30 / 3 | —/0/0 | —/0/0 | 100/66.7/80 | 100/66.7/80 | —/0/0 |

| Language | Raw proposals | Abstentions | Supported / uncertain / rejected | Positive reference matches | Unsupported / insufficient |
| --- | ---: | ---: | --- | ---: | --- |
| English | 14 | 5 | 5 / 8 / 1 | 5 | 1 / 1 |
| Russian | 0 | 12 | 0 / 0 / 0 | 0 | 1 / 1 |
| Kazakh | 3 | 10 | 0 / 3 / 0 | 0 | 1 / 1 |
| Mixed | 2 | 2 | 0 / 2 / 0 | 2 | 0 / 0 |

Original slices validated for 49/49, 50/50, 24/24, 55/55 and 47/47 evidence spans in A–E. Exact occurrence-and-qualifier matches were 25, 26, 12, 28 and 25 out of 37. Overlap-only same-cell matches were 2, 2, 0, 2 and 2. No exact duplicate occurrence keys remained. The E decisions comprised five same-occurrence supports, six missing positive references, five ambiguous scopes, two unresolved native scopes, and one plant-source contradiction. The JSON retains role, index, scope and source details, plus paired scope disagreements. Soybean lecithin was part of the separately reported Stage 10.3 smoke, which is not included in these totals. Candidate enumeration exposed all 37 expected mention spans diagnostically. That check includes candidates independently enumerated on ineligible inputs and does not imply that eligible scores selected them. Russian abstentions and low Kazakh proposal counts precede grounding. This run cannot isolate tokenizer, prototype, threshold, margin, or embedding effects. The English-only relationship map is a distinct downstream constraint.

## Runtime

Windows x64, Node 24.11.1 and Intel Core i5-13420H. One worker processed fixtures serially and was shut down in a `finally` block. Initialization was 11.11 s. Serial evaluation was 14.35 fixtures/s across 45 attempts, inclusive of comparison overhead and exclusive of initialization and historical replay. Sampled child peak was about 547 MiB and parent high-water RSS about 207 MiB. Local verification commands overlapped this run, so the timings characterize this run only. They are not a production service benchmark.

| Phase | Warm samples | p50 ms | p95 ms |
| --- | ---: | ---: | ---: |
| Frozen rules | 44 | 0.21 | 0.70 |
| Reference-only preparation and projection | 44 | 0.50 | 4.75 |
| Separate diagnostic candidate enumeration | 44 | 0.19 | 0.38 |
| Raw scheduled inference | 36 | 61.89 | 191.63 |
| Optional context call | 6 | 20.52 | 31.33 |
| Fusion overhead, residual including orchestration | 44 | 0.71 | 3.29 |
| Hybrid orchestration, native rule time measured separately | 44 | 55.10 | 169.46 |
| Complete five-arm fixture processing | 44 | 58.47 | 174.46 |

The warm convention excludes the first fixture. The raw phase counts calls with positive inference duration, and the context phase counts actual invocations. Percentiles use nearest rank. Different sample sets and nested phases do not sum. Saved-report replay is excluded from native timings.

## Reproduction and next stage

Run from `backend/api` using the existing installation. Keep the large raw report outside Git.

```powershell
$runtime = Join-Path ([IO.Path]::GetTempPath()) 'TazaScan-TAZA-15-e5-runtime'
$artifacts = Join-Path ([IO.Path]::GetTempPath()) 'TazaScan-TAZA-15-e5-761b726'
$report = Join-Path ([IO.Path]::GetTempPath()) 'TazaScan-TAZA-16-comparative.json'
node --import tsx research/allergen-nlp/hybrid/comparative-cli.ts --runtime-dir $runtime --artifact-dir $artifacts --history-dir $runtime |
  Set-Content -Encoding utf8 -LiteralPath $report
if ($LASTEXITCODE) { throw 'Comparative benchmark failed' }
npm run test:nlp-benchmark
npm run typecheck:nlp-benchmark
npm run lint:nlp-benchmark
npm run typecheck
npm run lint
npm test -- --maxWorkers=2
```

For the single-fixture diagnostic, call the existing `createLocalE5Runtime` with the same artifact and runtime directories. Initialize once with a bounded signal, enumerate `en-02` using `enumerateCandidates`, and alternate `runtime.predict` on the original list and on the list excluding unclear or negated scopes. Inspect the milk prediction at `ingredientsTextOriginal:-:20:32` and close the runtime in a `finally` block. The check has a different purpose from the five-arm run and produces no replacement scores.

The first static pass found an implicitly typed results array and redundant CLI variable assignments. The final runner uses an inferred per-fixture result contract, explicit phase accounting, and method-aware comparison. The three new model-free cases verify a hand-calculated paired score, fixture alignment, and failure coverage with the independent reference arm still usable. Final verification passed 199 targeted tests across 12 files and 1,253 backend tests across 72 files. Research and backend type checking and lint passed. All four historical reports replayed across 45 rows each, and the production freeze and Git whitespace checks passed.

Suggested diploma figures include a paired gain/loss chart, a language-specific funnel from candidate coverage to accepted proposals, and a plot of exact evidence matches alongside typed F1. For Stage 10.4.2, first log winner, runner-up and confounder margins on human-reviewed Russian and Kazakh development anchors without altering the threshold. Then compare language-matched category descriptions on the same candidate windows. Keep reference-only and union controls and predefine the acceptable false-confirmation cost before changing the policy. The synthetic fixtures were previously inspected, the language strata are small, and the exact English registry constrains novelty. No independent accuracy or statistical superiority follows from these results.
