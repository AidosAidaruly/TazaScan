# Stage 9.6 semantic context and evidence validation

## Predeclared design

The raw Stage 9.5 engine remains the control. A research wrapper reconstructs contexts using the existing candidate enumerator's ingredient boundaries, sends distinct longer contexts through the same bounded E5 session, and classifies the original proposals without altering anchors or scope. The validator consumes no fixture labels, masks, or rules-v2 findings. Expected source relations belong to the diagnostic scorer only.

Four arms share each raw prediction run. `raw` accepts every original proposal for descriptive comparison. `phrase` requires same-category selection on a longer containing phrase under unchanged E5 initial thresholds. `constraints` applies only the narrow deterministic source checks. `combined` applies both. All validation arms enforce original source, evidence, model revision, deterministic scope and qualifier consistency. Ambiguous scope, incompatible overlapping proposals, and missing local context remain uncertain. An equal phrase and anchor reuses the raw rank. This is one model observation, not corroboration. A different winner or abstention on a longer phrase leaves the anchor uncertain, so meaningful derivatives are not categorically rejected. Operational failure remains a separate outcome.

Source constraints cover simple plant-named milk alternatives and generic unresolved additives or protein descriptions. The former contradicts a dairy proposal on that phrase only. The latter leaves origin uncertain. Constraints use normalized whole-phrase patterns and no production dictionary. Qualified additives are eligible for model support when source and scope are coherent. No inference may cross a list item, array entry, or representation. Unsupported categories and uncovered language usage remain outside the experiment. Conflicting overlapping proposals require review, with no score-based winner. Stage 9.6 does not compare a proposal to production ambiguity or activate hybrid decisions.

Use one local CPU run of the AI-assisted diagnostic matrix, with bounded context work and no threshold search. Compare useful retention, unsupported confirmations, rejected useful proposals, and uncertainty together. A policy should reduce unsupported confirmations while retaining useful proposals across more than one language. These are screening observations rather than sufficient evidence to freeze a decision for independent evaluation. The optional historical 45-fixture inference pass is outside the initial plan. Historical saved reports are available for model-free compatibility checks.

Terminology references inform source identity. CFIA provides examples of milk derivatives and named additive sources. FDA describes plant-source milk alternatives. Their regulatory scope is separate from this experimental task and from EAEU labeling rules. Russian and Kazakh expressions are synthetic, with terminology and scope pending human review, especially Kazakh. [CFIA allergen and derivative examples](https://inspection.canada.ca/en/food-safety-industry/preventive-control-plans/food-allergens-gluten-and-added-sulphites) · [CFIA ingredient-source guidance](https://inspection.canada.ca/en/food-labels/labelling/industry/list-ingredients-and-allergens) · [FDA plant-based alternatives](https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/plant-based-milk-and-animal-food-alternatives) · [Project annotation guidance](../../../../../docs/diploma/allergen-dataset/annotation-guidelines.md)

## Implementation

```text
Source snapshot -> Stage 9.5 E5 raw proposals -----------> raw output
      |                    |                                  |
      +-> existing selector and candidate boundaries -> proposal integrity
                                                         |            |
                                               original phrase      overlap, ambiguity,
                                               in the same entry    source constraints
                                                         |            |
                                               same E5 queue and pinned ranker
                                                         |
                                               phrase, constraints, combined decisions
```

Use `createSemanticValidator(engine).analyzeWithValidation({ input, signal })` or `validateProposals(input, raw, signal)` for a saved raw result with the same input snapshot. The original candidate interval, IDs, model identity, input revision, scope and warning qualifier are checked against current enumeration. Invalid proposals are reported under `invalidEvidence`. A snapshot, representation, or model mismatch returns `invalid_evidence`. An operational error returns `failed` with the raw or validation phase and an existing lifecycle reason. `no_proposals` preserves the raw outcome, including source conflicts, insufficient data, and abstention. Worker unavailability never produces a supported validation outcome.

The optional phrase map carries the original span and normalized text of the leaf ingredient phrase. It is collected during the existing traversal of clauses, comma-separated items and nested brackets. Warning cues stay attached to their original evidence while their text is excluded from phrase embeddings. A contiguous outer fragment beside a nested ingredient is not assigned a whole phrase. Context is also withheld when normalization cannot be reversed or the phrase exceeds the existing 180-unit span limit. Both anchor and context use validated UTF-16 slices in their original field or array entry. There is no stitching across parentheses, neighboring list items or gaps in legacy arrays.

One scheduled context pass per analysis takes up to 32 distinct longer phrases. The existing E5 adapter deduplicates normalized text and uses batches of up to 16. It keeps its pinned model, descriptions, confounders, cosine threshold of 0.82 and minimum lead of 0.025. The Stage 9.5 engine and validation pass share one isolated worker, FIFO queue and deadlines. Exact phrase/anchor matches reuse the existing raw rank. Context budgets and abstentions are exposed as uncertainty. Validation stores the context's selected rank, when available, separately from the original cosine, with top-level source coverage and version metadata. The constraints are limited to simple English/Russian plant-named dairy substitutes and a small set of generic origin expressions. Compound products, representational conflicts, dialect variation and uncertain Kazakh vocabulary need independent review.

## Diagnostic method and reproduction

[The matrix](diagnostics.ts) contains 36 fictional records in four strata of nine. It covers explicit ingredients, derivatives, qualified and generic additives, substitutes, alternative origins, direct and warning scopes, negation, nesting, adjacent distractors, artificial OCR changes, indexed arrays, gaps, missing data and competing sources. Expected relationships are attributed to local ingredient phrases with expected statement types. They include 21 specified useful targets, including positives on a partially assessable array. Ambiguous alternatives are counted separately, and unmatched proposals on unassessable inputs or without a mappable phrase are excluded from binary error counts. OCR target labels describe intended artificial corruptions. They do not give the model license to normalize unexplained changes in genuine labels.

The frozen diagnostic input and expectation hash was `b831615d7881de1a11105d31148a1dd04ac7516b732ebc7378e03fee7894760f`. Run from `backend/api` with the existing isolated CPU runtime and pinned files. The runner reads no database, private pilot, independent holdout, or historical fixture data.

```powershell
$stage96Runtime = Join-Path ([IO.Path]::GetTempPath()) 'TazaScan-TAZA-15-e5-runtime'
$stage96Artifacts = Join-Path ([IO.Path]::GetTempPath()) 'TazaScan-TAZA-15-e5-761b726'
$stage96Output = Join-Path ([IO.Path]::GetTempPath()) 'TazaScan-TAZA-15-stage96-diagnostics.json'
node --import tsx research/allergen-nlp/validation/experiment.ts --artifact-dir $stage96Artifacts --runtime-dir $stage96Runtime |
  Set-Content -Encoding UTF8 -LiteralPath $stage96Output
if ($LASTEXITCODE) { throw 'Stage 9.6 diagnostic run failed' }
```

## Development results

The raw engine produced 22 proposals on 13 records. The other inputs yielded 21 abstentions, one unsupported-source result and one insufficient-data result. All four analyses of the proposals use the same input snapshots and immutable expected relations. `Supported` means an experimental gate accepted the proposal for review. The raw arm treats every raw candidate as a pass-through for counting. The constraints arm evaluates the deterministic gate independently using the same reconstruction. Context inference was shared for the two phrase-dependent arms, so standalone constraints performance was not separately timed. Counts are per proposal unless the table specifies deduplicated targets.

| Arm | Correct supported | Incorrect supported | Correctly rejected unsupported | Incorrectly rejected useful | Useful uncertain | Unsupported uncertain | Unresolved supported / uncertain | Unassessable passed / total | Useful targets recovered |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Raw E5 initial | 16 | 1 | 0 | 0 | 0 | 0 | 4 / 0 | 1 / 1 | 10/21 |
| Phrase agreement | 14 | 0 | 0 | 0 | 2 | 1 | 0 / 4 | 0 / 1 | 8/21 |
| Source constraints | 16 | 0 | 1 | 0 | 0 | 0 | 0 / 4 | 0 / 1 | 10/21 |
| Combined | 14 | 0 | 1 | 0 | 2 | 0 | 0 / 4 | 0 / 1 | 8/21 |

The phrase and combined arms each had eight uncertain proposals, including the unassessable proposal with no reconstructed context. The constraints arm had five uncertain proposals, including that same case. No useful proposal was explicitly rejected. Two useful direct proposals moved to uncertainty, which still reduced coverage if only supported outputs are counted. No additional correct target can be recovered by filtering alone.

| Language | Raw proposals | Raw correct / incorrect | Combined correct / incorrect | Raw / constraints targets | Phrase / combined targets |
| --- | ---: | ---: | ---: | ---: | ---: |
| English | 15 | 10 / 1 | 8 / 0 | 5/5 | 3/5 |
| Russian | 0 | 0 / 0 | 0 / 0 | 0/5 | 0/5 |
| Kazakh | 1 | 1 / 0 | 1 / 0 | 1/5 | 1/5 |
| Mixed | 6 | 5 / 0 | 5 / 0 | 4/6 | 4/6 |

| Scope | Raw proposals | Raw correct / incorrect | Combined correct / incorrect | Raw / constraints targets | Phrase / combined targets |
| --- | ---: | ---: | ---: | ---: | ---: |
| Direct | 12 | 10 / 1 | 8 / 0 | 7/16 | 5/16 |
| Precautionary | 6 | 6 / 0 | 6 / 0 | 3/5 | 3/5 |
| Ambiguous | 4 | 0 / 0 | 0 / 0 | No typed targets | Four unresolved proposals routed to uncertainty |

### Measured cases and evidence

| Disposition in combined arm | Actual anchor and original interval | Reconstructed phrase | Reason |
| --- | --- | --- | --- |
| Supported | `Soybean lecithin` [0, 16), direct soy, cosine 0.882815 | `Soybean lecithin` | `anchor_is_phrase`. The narrower `Soybean` proposal earned `phrase_agreement`. |
| Supported | `dried egg white` [12, 27), precautionary egg, cosine 0.860404 | `dried egg white` | `anchor_is_phrase`. The original qualifier remains `May contain` [0, 11). |
| Uncertain | `cow milk` [12, 20), direct milk, cosine 0.851713 | `Pasteurized cow milk` | `phrase_abstained`. The source-constraint arm retained the original proposal. |
| Uncertain | `whey protein` [12, 24), direct milk, cosine 0.844968 | `Unflavoured whey protein isolate` | `phrase_abstained`. The qualifier-free phrase retains the useful derivative evidence for review. |
| Rejected | `milk` [8, 12), direct milk, cosine 0.880705 | `Coconut milk` | `plant_source_conflict`. Phrase-only validation returned uncertainty because the model abstained on the full name. |

All 22 anchor records, 21 mapped phrase records and six warning qualifier records passed exact source-slice and grapheme checks. No invalid-evidence record occurred in the native diagnostic run. These checks establish textual provenance even for misleading evidence. The English negated/nested input preserved only the peanut target, and the mixed-language warning preserved the original Russian cue and the English peanut anchor. The split-entry warning did not produce an eligible proposal. The conflict and missing-data cases did not enter validation as successful analyses.

E5 abstained on the Russian sodium caseinate, Russian coconut milk, and bare lecithin examples. The validator cannot discover a relationship that the ranker did not propose. Kazakh soy lecithin was retained, while the Kazakh and mixed controlled OCR targets were missed. The mixed OCR case supplied a separate outer `Milk` fragment from `Milk chocolate (...)`, with no reliable context for that anchor. Existing [Stage 9.4 case analysis](../model-selection-report.md#e5-complementarity-with-production-rules-v2) treats the historical `whey protein isolate` E5 proposal as a direct statement upgrade over native ambiguity. This experiment uses the modified derivative phrase above and does not authorize that upgrade. The historical Russian coconut-milk false confirmation was observed under the zero-margin configuration. The retained initial policy produced no Russian proposals in this new suite.

## Performance and operational observations

The local CPU worker initialized in 1,558.231 ms. The sampled worker high-water mark was 546,888 KiB, about 534 MiB. Across 36 records, 168 eligible raw candidates required 33 native embedding calls after prototype preparation. Eight distinct longer contexts on eight records required eight additional native embedding calls. The other 28 inputs performed no second embedding. On the **same eight records** with a second pass, measured warm raw total time was 8.164 ms median and 27.197 ms p95. Context inference alone was 3.362 ms median and 6.862 ms p95. Validation including reconstruction, queue wait and context inference was 3.714 ms median and 8.899 ms p95. Summing raw and validation durations per case gave 11.878 ms median and 36.097 ms p95. On eight observations the p95 is the maximum. These timings describe a bounded local diagnostic, not historical fixture throughput or production service latency.

An independent three-request scheduling probe completed one active and one queued validation, with the queued call waiting 3.292 ms. The third returned `queue_saturated`. Cancelling an active scheduled context pass returned `cancelled`, and the next request returned `model_unavailable`. A separate 1 ms deadline returned `inference_timeout` in 9.094 ms of validation wall time, including overhead. Its follow-up also returned `model_unavailable`. Both native child PIDs were absent after awaited shutdown. There were no operational failures in the 36-case diagnostic run. The explicit fault probes are outside its scored results.

## Compatibility, limitations, and recommendation

The optional historical inference run was skipped. The historical 45-fixture hash `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57` still covers 506 assessable cells. Existing `loadHistory` replay accepted all 45 cases each for lexical control and the three E5 configurations without model inference. The entire production allergens tree matches `d78617b7e9e45db17858286bdcd063fa59e4c36e`, with methodology `rules-v2/eaeu-allergens-v1/demo-dictionary-v1`. No production-baseline complementarity or hybrid accuracy estimate is inferred from this diagnostic run.

The source constraints had the strongest retention and false-confirmation trade-off on these examples. The evidence comes from one unsupported milk proposal and limited AI-assisted development material. The phrase check withheld two useful milk relationships without a further reduction in false confirmations over the source constraint. Retain the raw interface and use `semantic-context-v1` for review-only comparisons. Keep the combined arm experimental for Stage 10. Before a candidate policy is frozen for independent evaluation, obtain separate human review of source relations and ambiguous statements across languages, especially Kazakh warning suffixes, plant-source naming and dairy derivative wording. Measure recovery, false confirmations, and abstention on materially different inputs. Stage 10 can evaluate adjudicated proposals alongside frozen rules-v2 and preserve both original states when a semantic proposal conflicts. Keep family grouping, exposure tracking, annotation blindness, and identical assessment masks as defined in the [independent evaluation methodology](../../../../../docs/diploma/allergen-evaluation-methodology.md). Deployment load, case-level multilingual calibration, and native runtime behavior outside the measured local CPU environment remain unverified.

## Verification history

The first type check found an untyped evidence collection. The first targeted run found a test that placed a precautionary cue after a comma, while the existing scope parser expects the cue at the start of a clause. An explicit collection type and a sentence boundary in the synthetic test corrected these checks without changing the scope policy. A final review added a defensive copy of caller-supplied raw evidence and a model-free regression check for mutation during an active request. The recorded timing pass preceded that copy. Final verification passed 146 targeted tests, including 17 new model-free tests, and 1,200 full backend tests across 69 files (`npm test -- --maxWorkers=2`). Research and backend type checking and lint passed.

Branch `feat/TAZA-15-semantic-validation` is based on `c10e033cb6d8b6f749eca22c57e3ae8257644822`. The working tree contains four modified and six new research files, with 751 insertions and 43 deletions. Git whitespace checks passed for tracked and new files. Production files, historical fixtures and results, and independent evaluation records remain outside the diff. The changes are unstaged.
