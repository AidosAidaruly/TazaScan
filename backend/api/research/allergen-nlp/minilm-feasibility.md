# TAZA-15 Stage 9.3.3 · Multilingual MiniLM NLI CPU feasibility

## Predeclared design

The study uses the 36 synthetic, AI-assisted ingredient-source examples and three ordinary NLI controls from [Stage 9.3.2b](nli-hypothesis-diagnostics.md). They cover five food source categories and English, Russian, and Kazakh. The selected category represents ingredient origin. Model values are uncalibrated NLI softmax scores. A source classification alone cannot establish allergenic protein content or a safety guarantee.

- Validate the model on six native controls. Use the original entailment, neutral and contradiction controls plus an identical sentence pair, an explicit soybean-source pair, and an explicit no-milk contrast. Verify pair encoding against the Rust-backed tokenizer.
- For each graph, compare all 180 concise diagnostic pairs and six native controls as singletons, repeated four-row batches without padding, and batches of up to eight with a fixed longer filler. Report class, category and policy agreement. Also inspect the six anchors closest to either policy boundary under singleton inference. This mixed-batch test combines padding and batch composition.
- Use the owner FP32 export by default. Consider the community INT8 export only if both graphs pass all six singleton controls, all top labels, top categories and decisions agree, and maximum absolute softmax drift is ≤0.05. Because the exports are distinct, measured differences cannot be attributed exclusively to quantization.
- Use batches of up to eight only if both native batch checks on the chosen graph preserve every top label, full category ranking, and decision, with maximum absolute softmax drift ≤0.001. Otherwise use singletons. Recheck native controls using the selected strategy.
- Run three category-only diagnostic arms with the same short declarative premise `The named ingredient is <original phrase>.` **Concise** asks `The named ingredient comes from <source>.` **Atomic** evaluates separate identity and derivation sentences and uses the maximum entailment per category with its corresponding neutral and contradiction scores. **Matched** uses concise wording and the inherited Russian or Kazakh hypothesis translations, with English fallback for other hints. The [diagnostic template table](nli-hypothesis-diagnostics.md#exact-templates-and-tested-combinations) gives all exact translations and source terminology. A fourth check appends the original local context on only the three distractor anchors while retaining the concise hypothesis and original anchor in the premise. Context never enters the primary benchmark.
- Test two MiniLM policies on those diagnostics only. **Conservative** requires entailment ≥0.82 and lead ≥0.20 over the next category. **Balanced** uses 0.64 and 0.14. Both require entailment to exceed neutral and contradiction. These gates demand stronger separation than the prior mDeBERTa transfer gates because wrong-anchor predictions survived exact evidence checks. They are screening criteria, not probability calibration.
- An arm-policy pair may advance with at least four correct selections in at least two languages, at most one wrong selection, diagnostic precision ≥0.80, mean positive lead over the highest wrong category ≥0.10, and zero selections on ambiguous or wrong-anchor cases. Among those that qualify, select highest diagnostic precision, then most correct selections, then prefer concise over atomic over matching for equal results. A remaining tie favors the conservative policy. Run at most one primary transfer. The diagnostic context stress test does not authorize a context-conditioned transfer.

## Artifact and runtime

The owner [multilingual-MiniLMv2-L6-mnli-xnli checkpoint and ONNX export](https://huggingface.co/MoritzLaurer/multilingual-MiniLMv2-L6-mnli-xnli/tree/0a71e92a985b6e1ad1828cf67ce9c459639c1dca) is pinned at `0a71e92a985b6e1ad1828cf67ce9c459639c1dca`. Its configuration identifies a six-layer, 384-hidden-dimension XLM-R sequence classifier distilled from XLM-R Large. The owner model card declares MIT. The community graph is [pinned at `ca5daf3d11b6c4b3143b1f4602a2edfb64c3ad7e`](https://huggingface.co/onnx-community/multilingual-MiniLMv2-L6-mnli-xnli/tree/ca5daf3d11b6c4b3143b1f4602a2edfb64c3ad7e) and identifies the owner checkpoint as its base. It declares no separate license in the Hub metadata reviewed. Respect the upstream notices and confirm conversion notices before redistribution. This stage does not distribute model files. [MiniLMv2 architecture paper](https://arxiv.org/abs/2012.15828).

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| Owner `onnx/model.onnx` | 428,127,016 | `79f8cda2b1230585a95ea0514a6f1bd21c5c986ba0529bb3261213a3e195fa6e` |
| Community `onnx/model_int8.onnx` | 107,415,176 | `55614f3c7da74184742eaa0006b978744437aa91de9ba4913db42f94d7844a8f` |
| Owner `onnx/tokenizer.json` | 17,082,854 | `b2116c05e7305eea30394284760789681c5b3440dd4cd9a8c77539da68f9e8a6` |
| Owner `onnx/tokenizer_config.json` | 1,255 | `10dd51e1952b6725b3c65edd16411a4ffe97a6f61636f11a7505bcb0bdb6b360` |
| Owner `onnx/config.json` | 921 | `e08b628c4d46c8601dda34ddb40a7857e5961870b80482382d420db6dfb6e00e` |
| Community `config.json`, local `community_config.json` | 989 | `3ebbbdf3c3803649b49715fd169207c0f42c4250dfea5dd304b1d8b8f745852a` |

Download space before acquisition was 11,894,063,104 bytes. Node reported 16,869,351,424 bytes OS-visible RAM and 1,536,299,008 bytes free at the preflight check. Native workers run sequentially, use the existing isolated E5 research installation and load one graph at a time. Node 24.11.1 uses `@huggingface/tokenizers@0.1.3` and `onnxruntime-node@1.24.3` on Windows x64. No production dependency is added.

Both graph inputs are dynamic rank-two int64 tensors named `input_ids` and `attention_mask`, with one float32 `logits` output of shape `[batch_size, 3]`. Both verified configs map indices 0, 1, and 2 to entailment, neutral and contradiction. The worker verifies both label maps and file digests. Pair encoding is XLM-R with `<s> premise </s> </s> hypothesis </s>`. Token IDs 0, 2, and 1 denote BOS, separator and PAD. Real tokens have mask 1 and padding has mask 0. MiniLM uses no segment-ID input, and the worker rejects pairs above 128 tokens instead of truncating evidence.

## Frozen transfer configuration

The runtime and development checks selected the **owner FP32 export, batches of up to eight, the language-matched arm, and the conservative policy**. This configuration was recorded before the benchmark. For each fixture, the adapter uses the original anchored phrase in a short declarative sentence and the five concise source hypotheses. It uses the Russian or Kazakh hypothesis set when the source language hint is `ru` or `kk`, with English fallback. Selection uses the single entailment score per category, a **0.82 floor**, a **0.20 lead**, and entailment dominance. No local context participates in the prediction.

Pairs are batched within each fixture in candidate and category order, with right-padding to the longest pair in each batch. CPU uses four intra-op threads and one inter-op thread. Native initialization has a 90-second deadline and each fixture a 30-second deadline. The parent kills a timed-out child and rejects further requests. The shared benchmark checks the historical fixture hash, retains the existing scope gates and assessable masks, and reconstructs evidence from candidate IDs. The benchmark profile uses one fresh process pair. It excludes model initialization from fixture latencies and leaves OS caches intact.

## Native checks and graph comparison

The Rust-backed Hugging Face Tokenizers 0.22.2 reference matched **742/742** JavaScript pair encodings for token IDs and attention-mask entries. This covered all diagnostic hypotheses, the context stress examples, ordinary and food-source controls, and the padding filler. Maximum length was 91 tokens. Graph checks ran with one worker at a time.

| Native control | Expected | Owner FP32 top class and score | Community INT8 top class and score |
| --- | --- | --- | --- |
| Ordinary entailment | Entailment | Entailment .9451 | Entailment .6318 |
| Ordinary neutral | Neutral | Neutral .9249 | Neutral .8428 |
| Ordinary contradiction | Contradiction | Contradiction .9965 | Contradiction .9682 |
| Exact sentence identity | Entailment | Entailment .9845 | Entailment .4323 |
| Explicit soybean source | Entailment | Entailment .9914 | Entailment .4349 |
| Explicit no-milk contrast | Contradiction | Contradiction .9517 | **Neutral .6685** |

Both pinned configs, both output shapes, and input token semantics were verified. The FP32 graph also passed all six controls using the selected batched strategy. The INT8 graph failed the no-milk control despite correct graph execution and the verified label mapping. The export comparison used identical inputs and the verified owner tokenizer. It measures graph-to-graph behavior and does not isolate quantization from differences between the two export pipelines.

The INT8 graph contains 26 `DynamicQuantizeLinear` and 38 `MatMulInteger` nodes with int8 initializers. The owner graph has neither operator and its 105 initializers use float32. The comparison uses the owner ONNX graph as reference. PyTorch or pre-export parity was outside this stage.

| Comparison | Mean/max absolute logit difference | Mean/max absolute softmax difference | Top NLI label agreement | Top / full category ranking agreement | Policy decision agreement (both policies) |
| --- | ---: | ---: | ---: | ---: | ---: |
| FP32 identical-row batch vs FP32 single | 0 / 0 | 0 / 0 | 186/186 | 36/36 / 36/36 | 36/36 |
| FP32 mixed padded vs FP32 single | 0 / 0 | 0 / 0 | 186/186 | 36/36 / 36/36 | 36/36 |
| INT8 identical-row batch vs INT8 single | 0 / 0 | 0 / 0 | 186/186 | 36/36 / 36/36 | 36/36 |
| INT8 mixed padded vs INT8 single | .1387 / .5979 | .0314 / .1742 | 180/186 | 28/36 / 13/36 | 36/36 |
| INT8 single vs FP32 single | 1.6950 / 3.7237 | .4345 / .8663 | 14/186 | 15/36 / 1/36 | 30/36 |

Neither graph changed a decision on its six nearest anchors per policy when only its batch regime changed. This agrees with the within-graph counts above but does not establish behavior outside the subset. The nearest FP32 conservative anchor was within .0132 of a boundary. Comparing exports, two of the six nearest conservative FP32 anchors changed from an accepted category to abstention. The selected FP32 mixed batches had no observed drift; the INT8 ranking drift and failed native contrast ruled it out under the predeclared criteria.

## Development diagnostics

There were 24 expected-positive anchors and 12 negative or unresolved anchors. The mean lead is expected-category entailment minus the highest competing entailment, averaged over positives. Results are synthetic development measurements.

| Arm and policy | Correct / wrong / abstained | Selection precision | Correct top rank / 24 | Mean positive lead | Mean top score on negative or unresolved anchors | Correct EN / RU / KK |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Concise, conservative | 5/1/30 | 83.3% | 13 | .1570 | .0837 | 3/0/2 |
| Concise, balanced | 5/1/30 | 83.3% | 13 | .1570 | .0837 | 3/0/2 |
| Atomic, conservative | 5/1/30 | 83.3% | 16 | .1674 | .1483 | 3/0/2 |
| Atomic, balanced | 7/1/28 | 87.5% | 16 | .1674 | .1483 | 4/0/3 |
| **Matched, conservative** | **12/1/23** | **92.3%** | **17** | **.3280** | **.4647** | **3/4/5** |
| Matched, balanced | 13/4/19 | 76.5% | 17 | .3280 | .4647 | 3/5/5 |

Matching hypothesis language improved selections and positive category lead on these examples, but raised scores on unresolved or negative anchors. In Russian that group's mean maximum rose from .0888 with concise English hypotheses to .7634 with matched hypotheses. The balanced matched arm selected one ambiguous and one distractor anchor. The separate context stress arm made the nearby egg the top category on the Kazakh pear-purée anchor (entailment .4320); neither policy accepted any of the three context cases. A context-conditioned challenger was not advanced.

## Single frozen benchmark run

All comparisons used **45 synthetic fixtures, 506 assessable cells**, and SHA-256 `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. Historical figures describe earlier synthetic runs. MiniLM and the exploratory union were measured here. Typed scores combine direct and precautionary cells; a dash is an undefined precision denominator.

| Run | TP / FP / FN | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: |
| Lexical control, historical | 23 / 2 / 11 | 92.0% | 67.6% | 78.0% |
| E5 initial, historical | 11 / 1 / 23 | 91.7% | 32.4% | 47.8% |
| E5 zero additional margin, historical | 17 / 2 / 17 | 89.5% | 50.0% | 64.2% |
| E5 no absolute threshold, historical | 13 / 2 / 21 | 86.7% | 38.2% | 53.1% |
| Original mDeBERTa A and B, historical | 0 / 0 / 34 each | — | 0.0% | 0.0% |
| Atomic mDeBERTa transfer, historical | 4 / 3 / 30 | 57.1% | 11.8% | 19.5% |
| **MiniLM FP32 matched conservative, new** | **11 / 11 / 23** | **50.0%** | **32.4%** | **39.3%** |
| Lexical ∪ MiniLM, synthetic accepted typed cells | 25 / 12 / 9 | 67.6% | 73.5% | 70.4% |

| MiniLM subgroup | TP / FP / FN | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: |
| Direct | 8 / 11 / 16 | 42.1% | 33.3% | 37.2% |
| Precautionary | 3 / 0 / 7 | 100.0% | 30.0% | 46.2% |
| Ambiguous, separate endpoint | 0 / 0 / 3 | — | 0.0% | 0.0% |
| English typed | 2 / 0 / 8 | 100.0% | 20.0% | 33.3% |
| Russian typed | 3 / 11 / 8 | 21.4% | 27.3% | 24.0% |
| Kazakh typed | 5 / 0 / 5 | 100.0% | 50.0% | 66.7% |
| Mixed typed | 1 / 0 / 2 | 100.0% | 33.3% | 50.0% |

Candidate coverage was **37/37** and qualifier coverage **10/10**. Exact finding recovery was **11/37 (29.7%)**, and **28/28** emitted evidence spans matched their original UTF-16 slices. There were 16 cases with findings, **26 abstentions (57.8%)**, three no-input cases, and **0 operational failures**. The shared scope and source gates rejected seven proposals. A verified slice establishes textual provenance; a selected category can still misidentify the ingredient.

### Synthetic complementarity

| Comparator | MiniLM shared correct | MiniLM new correct | MiniLM new false positives | Comparator true positives missed by MiniLM |
| --- | ---: | ---: | ---: | ---: |
| Historical lexical control | 9 | 2 | 10 | 14 |
| Historical E5 initial | 4 | 7 | 11 | 7 |

MiniLM missed 23 typed positives overall. It added a Russian direct egg cell for `яичный белок` (the novel-cell comparison can cite the shorter anchored `яичный` span) and a Kazakh direct peanut cell for the controlled OCR corruption `жержаңғаk`, which both comparators missed. Compared with E5 it also recovered a Kazakh egg-powder example with exact array evidence, and separate direct and precautionary cells for egg and peanut in two fixtures. Every new false-positive cell relative to either comparator was Russian. Examples include peanut on `казеинат`, egg on `соя`, and milk, egg, or peanut proposals on `Кокосовое молоко` and its subspans. Wrong source associations can attach to either a misleading short anchor or a complete phrase even when neighboring context is excluded.

The lexical-plus-MiniLM union deduplicates accepted assessable typed cells. It gained two true positives and ten false positives over lexical alone, increasing recall by 5.9 points and reducing F1 by 7.6 points. This is a synthetic experiment using the lexical control. It is separate from production `rules-v2` and any Hybrid Engine. The raw report also includes the E5 union for inspection; no production fusion behavior was changed.

## Profiling

| Metric | New MiniLM owner FP32 |
| --- | ---: |
| Graph + owner tokenizer and configuration files | 445,212,046 bytes (424.6 MiB) |
| INT8 graph + same tokenizer and its config, for comparison | 124,500,274 bytes (118.7 MiB) |
| Reused runtime installation | 221,982,686 bytes (211.7 MiB), excluding caches and outputs |
| Initialization wall time | 2,063 ms |
| Artifact verification / tokenizer load / session creation | 922 / 409 / 614 ms |
| Cold fixture | 48.6 ms |
| Warm p50 / p95 (41 calls) | 103.0 / 307.1 ms |
| Candidate enumeration | 26.6 ms |
| Child tokenization / native inference | 252.0 / 4,951.7 ms |
| Benchmark wall time after initialization | 5.344 s |
| End-to-end including initialization | 7.407 s |
| Parent / child peak RSS | 74.4 / 1,106.5 MiB |
| Pairs / batches / size range | 1,080 / 156 / 1–8 |
| Active tokens / pair length range | 27,729 / 20–44 |

The measured CPU was an Intel Core i5-13420H on Windows build 26300, with 12 available logical processors and about 15.7 GiB OS-visible RAM. The GPU was unused. Peak RSS is the process lifetime high-water mark. Historical warm p95 and child RSS were 18.60 ms and 606.7 MiB for E5 initial, 2,751 ms and 876.3 MiB for mDeBERTa A, 5,724 ms and 908.4 MiB for mDeBERTa B, and 2,770 ms and 906.4 MiB for the atomic mDeBERTa transfer.

## Recommendation

Retain the FP32 export as a diagnostic reference and deprioritize the tested MiniLM configuration for the current hybrid integration. It runs locally, with stable batches on the parity suite and useful recovery in Kazakh. The unfettered union loses precision overall, and Russian false positives outweigh the small complement over lexical. The INT8 artifact also failed a native control. These results apply to the tested exports, source hypotheses, and synthetic data. They establish no independent scientific accuracy.

For the Qwen3-1.7B stage, freeze a small anchored, category-only output contract before evaluation. Test ordinary controls, explicit abstention, plant alternatives, unresolved origin, and decoy neighboring allergens in separate development examples. Require the model to return a supplied candidate ID and allowed category with no fabricated spans. Compare new valid findings and added false positives against lexical and E5 under the identical masks, and gate the candidate on format validity, batch or sampling reproducibility, and hardware cost. Do not use model confidence or generated explanations as evidence.

## Reproduce the run

From `backend/api`, reuse the existing research runtime from [E5's locked installation procedure](e5-feasibility.md#artifact-and-reproduction). Place the pinned files from the artifact table outside Git using their basenames. Name the community config `community_config.json` alongside the owner config. Only the pinned files in the table are needed. The FP32 worker reads the owner graph and the INT8 worker reads the community graph. Both verify the same owner tokenizer before inference.

```powershell
$miniTmp = [IO.Path]::GetTempPath()
$miniArtifact = Join-Path $miniTmp 'TazaScan-TAZA-15-minilm-0a71e92'
$miniRuntime = Join-Path $miniTmp 'TazaScan-TAZA-15-e5-runtime'
$miniResults = Join-Path $miniTmp 'TazaScan-TAZA-15-minilm-results'
$miniCli = 'research/allergen-nlp/minilm-cli.ts'
New-Item -ItemType Directory -Force -Path $miniResults | Out-Null
$miniCommon = @('--artifact-dir', $miniArtifact, '--runtime-dir', $miniRuntime)
node --import tsx $miniCli --mode tokenizer @miniCommon |
  Set-Content -Encoding UTF8 (Join-Path $miniResults 'tokenizer.json')
if ($LASTEXITCODE) { throw 'Tokenizer capture failed' }
```

Compare the JSON rows against the pinned tokenizer with Hugging Face Python `tokenizers==0.22.2` in an isolated environment. For each row, call `Tokenizer.from_file("<artifact directory>/tokenizer.json").encode(row["premise"], row["hypothesis"], add_special_tokens=True)` and compare `ids` and `attention_mask` to the row's `ids` and `mask`. Use UTF-8 with BOM support when reading PowerShell output.

```powershell
foreach ($miniGraph in @('fp32', 'int8')) {
  node --import tsx $miniCli --mode parity --artifact $miniGraph @miniCommon |
    Set-Content -Encoding UTF8 (Join-Path $miniResults "$miniGraph.json")
  if ($LASTEXITCODE) { throw "Parity capture failed for $miniGraph" }
}
$miniChoice = Join-Path $miniResults 'runtime-selection.json'
node --import tsx $miniCli --mode choose-runtime --fp32 (Join-Path $miniResults 'fp32.json') --int8 (Join-Path $miniResults 'int8.json') |
  Set-Content -Encoding UTF8 $miniChoice
if ($LASTEXITCODE) { throw 'Artifact selection failed' }
$miniDiagnostics = Join-Path $miniResults 'diagnostics.json'
node --import tsx $miniCli --mode diagnostics --selection $miniChoice @miniCommon |
  Set-Content -Encoding UTF8 $miniDiagnostics
if ($LASTEXITCODE) { throw 'Development diagnostics failed' }
$miniFrozen = Join-Path $miniResults 'benchmark.json'
if (Test-Path -LiteralPath $miniFrozen) { throw 'Preserve the existing frozen benchmark result' }
node --import tsx $miniCli --mode benchmark --selection $miniDiagnostics --lexical (Join-Path $miniRuntime 'lexical.json') --e5 (Join-Path $miniRuntime 'e5-initial.json') @miniCommon |
  Set-Content -Encoding UTF8 $miniFrozen
if ($LASTEXITCODE) { throw 'Frozen benchmark failed' }
```

Use the historical full lexical and E5 initial reports from Stage 9.3.1 for the two comparison inputs. If needed, recreate them with the commands in that report and omit `--summary`. The comparison rejects reports with a changed fixture hash or different case order. The generated files contain raw pair logits, scores, evidence and ablation outcomes and stay outside Git with the artifacts.

## Automated verification and repository scope

- Final targeted run passed **71 tests across five files**, including **nine new model-free tests**. Benchmark type checking, lint, and tracked and new-file whitespace validation passed. The first type check flagged an inferred array type and a duplicated metadata key. Both were fixed. Lint then flagged an unused type import, which was removed. The metadata fix preserves the tokenizer artifact hashes alongside the runtime package version. Inference configuration and outcomes were unchanged, and the single benchmark run was not repeated.
- The full backend run `npm test -- --maxWorkers=2` passed **1,125 tests across 65 files** on its first attempt. The E5 initial replay reproduced the historical fixture hash and all aggregate and language metrics. An additional native MiniLM control with a 1 ms deadline killed the child, prevented reuse, and recorded zero completed batches.
- The first memory preflight probe failed because of PowerShell quoting. A stdin-based Node probe returned the measurement before downloads. The Xenova metadata lookup returned no usable export; the owner FP32 and attributed community INT8 files above were used instead. The INT8 native-control failure was preserved without retry or tuning.
- Only new research files were added. The frozen rules-v2 implementation and dictionary, existing fixtures and masks, historical adapters and results, production code, and evaluation methodology remain unchanged. The private research workspace and independent holdout were not accessed. No commits or pushes were made.
