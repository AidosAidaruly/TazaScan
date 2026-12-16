# TAZA-15 Stage 9.4 · Production baseline and model selection

**Decision for review.** Keep frozen rules-v2 as the only automatic source of allergen findings. Keep E5 initial as the lowest-risk candidate for a future **offline, review-only** experiment. Defer integration. The unrestricted unions improved typed F1 on repeatedly inspected synthetic fixtures. Every union also introduced false positives, and the predeclared grounded gate eliminated every correct addition while retaining the false ones. The task needs human-annotated development evidence and a semantic grounding policy before an automatic addition is justified.

## Baseline, inputs, and reproduction

- Local `main`, `origin/main`, and the research branch base all resolved to `52bfb415487c8194b05e993abf14b6ab25f7b75f`, the PR #20 merge. `git diff --exit-code d78617b7e9e45db17858286bdcd063fa59e4c36e HEAD -- backend/api/src/allergens` returned an empty diff. Both commits identify the production allergens tree as `225523a6a4dcfb776d388cff7c58d97006142e71`. The runtime returned `rules-v2/eaeu-allergens-v1/demo-dictionary-v1` throughout.
- The [production bridge](production-bridge.ts) calls `analyzeAllergensWithRules` directly with the identical original fixture input supplied to the historical runners. It does not apply NLP candidate generation or scope to production inference. It retains the complete production result, including source coverage, source-selection reasons, grouped evidence, input revision, and review status. Production chooses original text, source-provided Russian, or the stored array and may fall back to Russian with review and separate provenance. Generated translations cannot supply evidence. Production preprocessing and scope remain inside the detector.
- The bridge projects each native mention to its category and native statement. It retains original UTF-16 start and exclusive end, field, quote, and array index. Native groups can share a qualifier across mentions or array entries. The [predeclared policy](model-selection-policy.md) records the conservative qualifier mapping and preserves all raw evidence if pairing is uncertain. No unmapped precautionary qualifier occurred in this run. Native context is verified separately from the common mention/qualifier score. A production `needs_review` retains its findings for scoring. `insufficient_data` is a separate no-input outcome. An exception becomes an operational failure with no returned findings.
- **45 fixtures**, **506 assessable cells** and SHA-256 `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. Counts by language are EN 14/158, RU 14/159, KK 14/159, mixed 3/30 (cases/cells). The typed endpoint deduplicates direct and precautionary category-by-statement cells. Ambiguous cells are separate. Masked cells contribute neither errors nor true negatives. The exact-finding denominator is 37 annotated mentions, including ambiguous mentions. Exact recovery needs the original UTF-16 range, source, category, statement and, where applicable, qualifier. Emitted-quote validity measures slicing integrity even on masked cells. It measures neither semantic correctness nor product safety.
- The [history loader](model-selection-history.ts) checks the full fixture hash, case IDs/order, adapter configuration, E5 artifact metadata, and report completeness. It replays saved category proposals through the unchanged candidate, scope, evidence, and scoring logic. It asserts matching case-level outputs and aggregate and language scores. This checks the mapping and frozen masks without re-running the original embedding inference for each case.
- Windows x64, Node 24.11.1, Intel Core i5-13420H. The isolated E5 worker checked all three file sizes and SHA-256 values against Xenova revision `761b726dd34fb83930e26aab4e9ac3899aa1fa78`, loaded tokenizer 0.1.3 and ONNX Runtime 1.24.3 on CPU, and embedded the nine static descriptions. Observed artifact check/tokenizer/ONNX startup times in the final run were 312.2/438.5/328.2 ms. No fixture inference was needed. The exact gate definitions, byte sizes, and licenses are in the [E5 feasibility report](e5-feasibility.md#artifact-and-reproduction).

From `backend/api`, with the existing isolated installation, pinned files and **full** historical outputs from Stage 9.3.1:

```powershell
$selectionTemp = [IO.Path]::GetTempPath()
$selectionHistory = Join-Path $selectionTemp 'TazaScan-TAZA-15-e5-runtime'
$selectionArtifacts = Join-Path $selectionTemp 'TazaScan-TAZA-15-e5-761b726'
$selectionReport = Join-Path $selectionTemp 'TazaScan-TAZA-15-stage94.json'
& .\node_modules\.bin\tsx.cmd research/allergen-nlp/model-selection-cli.ts --history-dir $selectionHistory --artifact-dir $selectionArtifacts --runtime-dir $selectionHistory |
  Set-Content -LiteralPath $selectionReport -Encoding UTF8
if ($LASTEXITCODE -ne 0) { throw 'Stage 9.4 comparison failed' }
```

The JSON contains full per-case native results, comparison disagreements, per-language/per-statement metrics, and fusion proposals and rejections. Keep it and the historical output files outside Git. If historical E5 outputs are missing, regenerate only those files using the locally available pinned artifacts and the [Stage 9.3.1 commands](e5-feasibility.md#artifact-and-reproduction), omitting `--summary`. Native timing, memory, and historical file checksums can vary across reproductions. The fixture checksum and scoring policy are fixed.

| Accepted historical input | SHA-256 of the exact local report bytes used |
| --- | --- |
| `lexical.json` | `aec604c2ebede02061ac4c65a24dca1291667ac956e0ba01d5d312708b4ed305` |
| `e5-initial.json` | `46c4728afacb8cd97d05ddc0e62ecb503700d294a353f65bdb2b33505d5855f7` |
| `e5-no-margin.json` | `f982fada71ec0b459e03e152bb4914d8e09629c086dab49b9aa89359e8b6e94a` |
| `e5-no-threshold.json` | `37faff0c59412315dc6bb8db68e81857b46c2e63acf08aa18fc6af8350067483` |

## Production, lexical control, and E5 results

Each table cell with scores gives **TP/FP/FN · Precision/Recall/F1 in %**. `—` means undefined precision.

| Configuration | Typed | Direct | Precautionary | Ambiguous |
| --- | --- | --- | --- | --- |
| Production rules-v2 | 24/0/10 · 100/70.6/82.8 | 15/0/9 · 100/62.5/76.9 | 9/0/1 · 100/90.0/94.7 | 3/8/0 · 27.3/100/42.9 |
| Independent lexical | 23/2/11 · 92.0/67.6/78.0 | 15/2/9 · 88.2/62.5/73.2 | 8/0/2 · 100/80.0/88.9 | 3/0/0 · 100/100/100 |
| E5 initial | 11/1/23 · 91.7/32.4/47.8 | 6/1/18 · 85.7/25.0/38.7 | 5/0/5 · 100/50.0/66.7 | 2/0/1 · 100/66.7/80.0 |
| E5 zero additional margin | 17/2/17 · 89.5/50.0/64.2 | 11/2/13 · 84.6/45.8/59.5 | 6/0/4 · 100/60.0/75.0 | 2/0/1 · 100/66.7/80.0 |
| E5 no absolute threshold | 13/2/21 · 86.7/38.2/53.1 | 7/2/17 · 77.8/29.2/42.4 | 6/0/4 · 100/60.0/75.0 | 2/0/1 · 100/66.7/80.0 |

| Configuration | EN typed | RU typed | KK typed | Mixed typed |
| --- | --- | --- | --- | --- |
| Production rules-v2 | 7/0/3 · 100/70.0/82.4 | 9/0/2 · 100/81.8/90.0 | 8/0/2 · 100/80.0/88.9 | 0/0/3 · —/0/0 |
| Independent lexical | 8/1/2 · 88.9/80.0/84.2 | 4/1/7 · 80.0/36.4/50.0 | 8/0/2 · 100/80.0/88.9 | 3/0/0 · 100/100/100 |
| E5 initial | 8/1/2 · 88.9/80.0/84.2 | 0/0/11 · —/0/0 | 1/0/9 · 100/10.0/18.2 | 2/0/1 · 100/66.7/80.0 |
| E5 zero additional margin | 9/1/1 · 90.0/90.0/90.0 | 1/1/10 · 50.0/9.1/15.4 | 5/0/5 · 100/50.0/66.7 | 2/0/1 · 100/66.7/80.0 |
| E5 no absolute threshold | 8/2/2 · 80.0/80.0/80.0 | 2/0/9 · 100/18.2/30.8 | 1/0/9 · 100/10.0/18.2 | 2/0/1 · 100/66.7/80.0 |

| Configuration | Exact findings | Valid common evidence | Completed or adapter OK | Native review | Abstained | Insufficient/no input | Failed |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Rules-v2 | 25/37 | 49/49 | 2 | 40 | 0 | 3 | 0 |
| Independent lexical | 23/37 | 36/36 | 36 | — | 6 | 3 | 0 |
| E5 initial | 12/37 | 25/25 | 11 | — | 31 | 3 | 0 |
| E5 zero additional margin | 18/37 | 38/38 | 18 | — | 24 | 3 | 0 |
| E5 no absolute threshold | 14/37 | 30/30 | 13 | — | 29 | 3 | 0 |

Production emitted 17 direct, nine precautionary, and 12 ambiguous native findings before masking, with **52/52 valid native evidence records** including context. Its insufficiency reasons were missing ingredients (`en-13`), placeholder only (`ru-13`), and generated translation only (`kk-13`). Native detector time in the final run was **0.121 ms warm p50 / 0.433 ms p95** over 44 warm calls, with **11.14 ms** end to end for the detector and bridge across 45 calls. The first detector call took 3.18 ms. Process RSS was 85.4 MiB at the high-water mark sampled before historical replay and native E5 startup. These are single-process local measurements without HTTP, PostgreSQL, or concurrent user load.

Production and lexical control share 18 typed TP. Rules alone recover six and the control alone recovers five. Rules-v2 recognizes inflected RU warnings (`арахиса`, `сои`), Russian barley malt, indexed peanut paste and a Russian-only egg-white source. It retains Kazakh barley, where the control misses it. Its plant-milk exclusions prevent the control's English and Russian coconut-milk false positives. Both reconstruct the full-width `ＷＨＥＡＴ` token from normalized input. Rules can retain findings for a competing but unverified representation (`en-11`, `kk-11`); the lexical/NLP harness rejects their competing-source proposals. Those cases are fully masked. Production preserves the partial-array ambiguity and cross-index qualifier in `mix-02`; that case is also fully masked. The frozen production reader treats the stored `mul` hint as unsupported and downgrades mixed scalar matches to ambiguity. The historical harness accepts `mul` and applies its own clause scope. The mixed-language differences reflect input policy as well as model behavior.

## E5 complementarity with production rules-v2

| Existing E5 policy | Shared typed TP | E5-only TP | New E5 FP | Rules-only TP | Typed positives missed by both | Exact duplicate evidence with rules, including ambiguous |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial | 7 | 4 | 1 | 17 | 6 | 9 |
| Zero additional margin | 12 | 5 | 2 | 12 | 5 | 14 |
| No absolute threshold | 9 | 4 | 2 | 15 | 6 | 11 |

- **Whey and statement disagreements.** `en-02` is already recognized by production as **ambiguous milk**, with original evidence `whey`. E5 recovers the **direct** cell in all three policies with `whey protein`, which is shorter than the annotated `whey protein isolate`. The earlier novelty against the independent lexical control transfers only as a change of statement relative to production. Production downgrades mentions neighboring unrecognized words. The corresponding disagreements also appear in `en-06` at `wheat` next to `steamed`, and in `kk-02` with `сүт` next to `сарысуы`. Zero margin alone recovers the latter direct cell, with both `сүт сарысуы` and a shorter `сүт` proposal.
- **Mixed text.** All three policies recover `mix-01` for direct egg and precautionary soy with the original Russian qualifier. Production retains both mentions as ambiguous. Grounded fusion treats the unsupported production language hint as unresolved. `mix-03` direct peanut remains missed by all E5 policies and production. The expected direct cell uses `жержаңғақ`, which is classed as ambiguous in production and was unselected by E5. Native `mix-02` retains uncertain warning provenance across the array gap. NLP cannot infer its cross-entry qualifier.
- **Shared misses and abstention.** No policy recovers `mi1k`, `мoлоко`, or `жержаңғаk` in the controlled OCR cases `en-08`, `ru-08`, `kk-08`. `ru-02` sodium caseinate is also missed by all. The E5 abstentions on negated `en-04` and the generic-origin example `en-12` preserve review where appropriate. The comparison makes no claim of robust OCR or derivative recovery.
- **False additions and anchors.** All policies confirm `milk` inside `Coconut milk` (`en-03`). Zero margin adds `молоко` inside `Кокосовое молоко` (`ru-03`). Without the absolute floor, `Dried apple` is incorrectly classified as direct egg (`en-05`), distinct from the genuine egg warning. Reconstructed strings were valid in every case. Longer or shorter duplicate evidence includes `dried egg` versus `egg` and `соя` versus `соя лецитині`. No wrong-source association was observed among accepted E5 matches to expected typed cells. This is limited to the synthetic sources and existing competing-source gate. E5 did not add findings from the genuine source-provided Russian representation in `ru-12`.

## Experimental fusion

The [predeclared protocol](model-selection-policy.md) defines an unrestricted addition and a single grounded additive strategy that combines conservative conflict checks and deterministic evidence validation. Neither policy uses expected labels or masks to choose additions. Ambiguity stays separate. The grounded policy withholds a typed upgrade on overlapping native ambiguity or unresolved source coverage. For example, it withheld all `en-02`, `en-06` and `kk-02` upgrades that reached it and both `mix-01` predictions. The comparison does not override production review states.

| Policy | Typed | ΔTP / ΔFP | Direct | Precautionary | Exact findings | Valid common evidence |
| --- | --- | --- | --- | --- | --- | --- |
| Initial union | 28/1/6 · 96.6/82.4/88.9 | +4 / +1 | 18/1/6 · 94.7/75.0/83.7 | 10/0/0 · 100/100/100 | 28/37 | 58/58 |
| Zero-margin union | 29/2/5 · 93.5/85.3/89.2 | +5 / +2 | 19/2/5 · 90.5/79.2/84.4 | 10/0/0 · 100/100/100 | 29/37 | 63/63 |
| No-floor union | 28/2/6 · 93.3/82.4/87.5 | +4 / +2 | 18/2/6 · 90.0/75.0/81.8 | 10/0/0 · 100/100/100 | 28/37 | 59/59 |
| Initial grounded | 24/1/10 · 96.0/70.6/81.4 | 0 / +1 | 15/1/9 · 93.8/62.5/75.0 | 9/0/1 · 100/90.0/94.7 | 25/37 | 50/50 |
| Zero-margin grounded | 24/2/10 · 92.3/70.6/80.0 | 0 / +2 | 15/2/9 · 88.2/62.5/73.2 | 9/0/1 · 100/90.0/94.7 | 25/37 | 52/52 |
| No-floor grounded | 24/2/10 · 92.3/70.6/80.0 | 0 / +2 | 15/2/9 · 88.2/62.5/73.2 | 9/0/1 · 100/90.0/94.7 | 25/37 | 51/51 |

All six retain production's ambiguous score **3/8/0 · 27.3/100/42.9**, 2 completed, 40 needs-review, 3 insufficient-data, and zero operational errors. NLP abstention and failure counts remain those of each E5 configuration above. The unrestricted unions preserve native ambiguity and add differing typed assignments to the same source anchor. The initial and no-floor unions each admitted five overlapping statement disagreements, including two spans for the same wheat cell. The zero-margin union admitted eight, including two spans each for whey and Kazakh whey. None entered the grounded runs. Every run kept the native evidence alongside any addition.

| Policy | EN typed | RU typed | KK typed | Mixed typed |
| --- | --- | --- | --- | --- |
| Initial union | 9/1/1 · 90.0/90.0/90.0 | 9/0/2 · 100/81.8/90.0 | 8/0/2 · 100/80.0/88.9 | 2/0/1 · 100/66.7/80.0 |
| Zero-margin union | 9/1/1 · 90.0/90.0/90.0 | 9/1/2 · 90.0/81.8/85.7 | 9/0/1 · 100/90.0/94.7 | 2/0/1 · 100/66.7/80.0 |
| No-floor union | 9/2/1 · 81.8/90.0/85.7 | 9/0/2 · 100/81.8/90.0 | 8/0/2 · 100/80.0/88.9 | 2/0/1 · 100/66.7/80.0 |
| Initial grounded | 7/1/3 · 87.5/70.0/77.8 | 9/0/2 · 100/81.8/90.0 | 8/0/2 · 100/80.0/88.9 | 0/0/3 · —/0/0 |
| Zero-margin grounded | 7/1/3 · 87.5/70.0/77.8 | 9/1/2 · 90.0/81.8/85.7 | 8/0/2 · 100/80.0/88.9 | 0/0/3 · —/0/0 |
| No-floor grounded | 7/2/3 · 77.8/70.0/73.7 | 9/0/2 · 100/81.8/90.0 | 8/0/2 · 100/80.0/88.9 | 0/0/3 · —/0/0 |

| Policy | Added evidence proposals | Exact duplicates | NLP ambiguous excluded | Existing cell | Overlapping conflict | Unresolved source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial union | 8 | 7 | 5 | 0 | 0 | 0 |
| Zero-margin union | 13 | 12 | 7 | 0 | 0 | 0 |
| No-floor union | 9 | 9 | 6 | 0 | 0 | 0 |
| Initial grounded | 1 | 7 | 5 | 2 | 3 | 2 |
| Zero-margin grounded | 3 | 12 | 7 | 2 | 6 | 2 |
| No-floor grounded | 2 | 9 | 6 | 2 | 3 | 2 |

No proposals hit invalid-evidence or scope-mismatch rejections at the extra fusion gate. The historical harness had already rejected 8/13/8 selections for initial/zero-margin/no-floor. Fusion proposal counts retain distinct evidence anchors. For example, the zero-margin gate added an `oats` proposal on a masked direct cereal cell in `en-09`. It contributed neither an FP nor a TP. The union recovered the one precautionary miss and some direct misses. None recovered the OCR cases, sodium caseinate, or the mixed peanut case. The grounded strategy keeps all ten baseline typed misses and adds false direct confirmations. The 45 fixtures had repeated development exposure and cannot show that any union improves independent scientific accuracy.

## Comparative selection matrix

The first two columns contain measured synthetic results. Historical model performance is per adapter's warm fixture inference unless explicitly labeled otherwise. RSS is the child peak for model workers. The last column describes engineering implications.

| Candidate | Typed TP/FP/FN · P/R/F1 (%) | Evidence, language, and complementarity observed | CPU warm p50/p95 · peak · artifact | Runtime, license, and deployment judgment |
| --- | --- | --- | --- | --- |
| Independent lexical | 23/2/11 · 92.0/67.6/78.0 | Exact 23/37, 6 abstentions. Five typed TPs unique vs rules, two coconut false confirmations. | 0.033/0.103 ms · 88.9 MiB parent · no model | TypeScript only. Useful comparison control. Its small vocabulary and clause policy do not substitute for production. |
| Rules-v2 | 24/0/10 · 100/70.6/82.8 | Exact 25/37. Strong RU and KK coverage in this set. All three mixed typed misses, frequent review. | 0.121/0.433 ms · 85.4 MiB process · no model | Existing deployment path and versioned source policy. Lowest operating complexity. |
| E5 initial | 11/1/23 · 91.7/32.4/47.8 | Exact 12/37. Low RU/KK recall. Four unique typed TPs and one FP in union, zero unique TPs under grounding. | 5.62/18.60 ms · 606.7 MiB · 129.1 MiB | Pinned MIT upstream, Xenova conversion notices need confirmation. Native CPU child, reproducible initialization and original candidate IDs. Best candidate here for a review-only trial. |
| E5 zero additional margin | 17/2/17 · 89.5/50.0/64.2 | Exact 18/37. Higher KK recall. Five unique typed TPs and two FPs in union, zero unique TPs under grounding. | 5.77/21.09 ms · 591.4 MiB · same artifact | Same native/runtime licensing. More findings and a second plant-milk false confirmation. |
| E5 no absolute threshold | 13/2/21 · 86.7/38.2/53.1 | Exact 14/37. Two RU TPs, no new RU cell over rules. Four new TPs and two FPs in union, zero unique TPs under grounding. | 5.91/19.15 ms · 569.0 MiB · same artifact | Same runtime. False direct egg on an apple anchor demonstrates weaker association rejection in this run. |
| Atomic mDeBERTa | 4/3/30 · 57.1/11.8/19.5 | Exact 4/37 with 11/11 original slices and 34 abstentions. Three EN and one mixed TP. Production complementarity unmeasured. | 884/2,770 ms · 906.4 MiB · 338.6 MiB | MIT owner export. Batch and export sensitivity, forced timeout and isolated process recovery. Second-scale latency and limited tested recall make this configuration a weak fit for interactive requests. |
| MiniLM FP32 | 11/11/23 · 50.0/32.4/39.3 | Exact 11/37, 28/28 valid slices, 26 abstentions. All 11 typed FP in RU. Production complementarity unmeasured. | 103.0/307.1 ms · 1,106.5 MiB · 424.6 MiB | MIT owner FP32 with batching parity checks. Tested INT8 export disagreed on controls and was rejected. Accuracy and memory trade-offs weigh against this configuration. |
| Qwen3-1.7B Q4_K_M | Frozen metrics unavailable | Diagnostic gate failed. Neither prompt strategy abstained on any of the 17 negative or unresolved anchors. No production complementarity measured. | CPU warm diagnostic-request p95 1,018 ms singleton / 2,805 ms grouped · 2,055–2,059 MiB · about 1,223 MiB | Apache-2.0 model and MIT llama.cpp. Grammar and ID validation worked on diagnostic outputs. Later CUDA enumeration failed after a successful small GPU probe. Longer requests and unresolved semantic and runtime risks limit suitability. |

The original two mDeBERTa configurations each abstained on all 42 usable cases, with 0/0/34, undefined precision and 0% F1. The historical MiniLM lexical union was 25/12/9 with F1 70.4%, and both recorded historical E5 lexical unions were 24/2/10 with F1 80.0%. These are separate developmental comparisons. Qwen's diagnostic GPU p95 was 756 ms on three warm requests, with 1,427 MiB device memory in the observed probe. That request profile cannot be compared directly with whole-fixture inference. Sources and reproduction details are in the [E5](e5-feasibility.md), [mDeBERTa](mdeberta-feasibility.md), [atomic NLI diagnostics](nli-hypothesis-diagnostics.md), [MiniLM](minilm-feasibility.md), and [Qwen3](qwen-feasibility.md) reports.

## Stage 9.5 design and decision conditions

1. **Keep production unchanged while validating a review-only design.** Make a separate offline runner over approved development-only data. The model can surface a review suggestion with original text, category, candidate identity and deterministically established statement scope. Preserve source conflicts, negation, ambiguous mentions and missing information without silently turning them into positive conclusions. Score candidate recovery and harmful confirmations by language and statement, with explicit derivative, alternate-source, OCR, and plant-substitute contrasts. Leave cosine in its native scale.
2. **Lifecycle and resource planning.** An eventual feature-gated service should load one pinned worker per deployment instance, verify hashes, runtime and license notices at startup, and prepare descriptions once. Begin capacity tests with one in-flight native session and a bounded queue, measure concurrent CPU time and RSS before scaling, then set separate initialization, queue and request deadlines. The tested E5 worker uses four CPU threads and the historical installs were about 211.7 MiB for runtime plus 129.1 MiB for artifacts. Warm local timings exclude cold initialization and backend contention. Track total request latency and operational abstention without relying on the research guard deadlines as service targets. Isolate the native worker and tear it down on timeout or crash. Restart with bounded backoff and surface queue saturation or unavailable inference explicitly. A rules-only fallback can preserve current product details, while counting as an operational hybrid failure in evaluation.
3. **Contracts and cache.** Key an eventual cache by product and exact input revision plus preprocessing/source policy, rules/taxonomy, E5 revision and configuration, and fusion version. Invalidate on a source or methodology change. Do not reuse transient failed results as successful analysis. Keep heuristic candidate scope and qualifier validation outside the embedder. Preserve typed semantics, source fields and array indexes, original UTF-16 evidence and explicit coverage. Never clear production review reasons merely because a cosine is high. Separate the research configuration and assets from any production release. Log phase timings, build identifiers, queue depth, abstention/failure reasons, versioned aggregate coverage, and resource counters without raw ingredient text or private labels.
4. **Decision to change direction.** Require separate human-reviewed development data to show that candidate grounding recovers genuinely missed typed cells and keeps false confirmations below a supervisor-agreed threshold. Validate independently across EN, RU, KK, mixed language and distinct ingredient/source strata. Require acceptable latency and memory under concurrency, behavior on worker failure, and redistribution review. If the benefits remain confined to reclassifying uncertain or conflicting evidence, retain the capability only for analyst review or defer it entirely. Freeze the proposed hybrid policy before the holdout is opened.

## Independent evaluation preparation

Apply the existing [evaluation methodology](../../../../docs/diploma/allergen-evaluation-methodology.md). Keep pilot/development exposures and private registers outside the independent set. Group families, near-duplicates, translations and shared provenance before splitting. Keep annotators blind to detector proposals and require independent human labels and reconciliation. Exclude AI-assisted labels from gold data and agreement calculations and exposed families from the test set. Keep the future holdout sealed during design and tuning.

Before opening it, freeze source snapshots and rights eligibility, group assignments and split manifest, masks and their reasons, annotation guide and adjudication, taxonomy, production commit, proposed hybrid configuration and model checksums, failure/fallback policy, paired typed micro-F1 and allowable precision loss, and per-language/per-statement support and reporting. Preserve partial assessability and use identical masks. Report coverage, failures, evidence, and ambiguity separately. Use paired family-cluster resampling if the approved sample supports it. Dataset size, splits, website-only strata, and acceptance thresholds remain supervisor decisions. This stage used only synthetic fixtures and the saved development reports.

## Verification

- `npm run test:nlp-benchmark`: **99 passed in 7 files**, including 12 new model-free checks. They cover direct, precautionary and ambiguous mapping, exact UTF-16 evidence, indexed warnings, native conflict and no-input outcomes, operational failure, duplicates, conflicting scope/category, baseline preservation, and expected-label isolation and masked scoring.
- `npm test -- --maxWorkers=2`: **1,153 passed in 67 files**. Benchmark type checking and targeted ESLint passed. Historical fixture metrics and existing automated research tests passed without model downloads or changes to the historical results.
- The first lint run flagged an unused field binding in the report comparison. Clearing timing with an explicit `null` field fixed the check without changing the saved files. The first targeted run failed three new assertions. A fixture expected direct wheat despite native ambiguity, a fixture had an interrupted array warning instead of an explicit continuation, and a competing-source example tested an exact duplicate before the source gate. Controlled inputs and a distinct candidate now test the intended branches. The corrected targeted and full backend runs passed. An exploratory PowerShell read used Bash-style brace expansion and failed at parsing. The subsequent reads used PowerShell-compatible searches.
- The first whitespace command overrode Git's CRLF normalization for tracked files and reported existing checkout line endings. The normal tracked `git diff --check` and per-file `git -c core.autocrlf=false diff --no-index --check -- /dev/null <new-file>` then passed. The initial comparison and compatibility probe passed. A confirmation run after replacing the bridge's placeholder timing phase with a detector-only duration reproduced all scoring, evidence, and rejection results. The first production run had 0.102/0.450 ms warm p50/p95 and took 10.65 ms for all 45 inputs. Both runs used historical E5 fixture predictions.

| File in `backend/api/research/allergen-nlp/` | Change |
| --- | --- |
| `benchmark.ts` | Modified · export the shared scoring function |
| `production-bridge.ts` | Added · execute and map the frozen production detector |
| `model-selection.ts` | Added · fusion, comparison, and language scoring |
| `model-selection-history.ts` | Added · check identity and replay complete historical reports |
| `model-selection-cli.ts` | Added · run the complete local comparison |
| `model-selection.test.ts` | Added · model-free regression coverage |
| `model-selection-policy.md` | Added · predeclared evaluation and fusion policies |
| `model-selection-report.md` | Added · measurements, reproduction, and recommendation |

The change is on `feat/TAZA-15-model-selection` with nothing staged, committed, or pushed. Production, Flutter, Prisma, dataset infrastructure, independent methodology, fixtures, and historical results are unchanged. No private records or holdout were accessed.
