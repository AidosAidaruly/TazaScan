# TAZA-15 Stage 9.3.1 · Multilingual E5 Small CPU feasibility

The first real-model benchmark ran on 45 fixed synthetic development fixtures. The selected configuration is technically viable on the development laptop. Its initial scoring policy recovered one direct finding the exact-match control missed, and its overall typed recall was lower. These engineering results do not establish research accuracy or select the final NLP model.

## Artifact and reproduction

The reference checkpoint is [intfloat/multilingual-e5-small at `614241f622f53c4eeff9890bdc4f31cfecc418b3`](https://huggingface.co/intfloat/multilingual-e5-small/tree/614241f622f53c4eeff9890bdc4f31cfecc418b3), marked MIT. The [Xenova conversion at `761b726dd34fb83930e26aab4e9ac3899aa1fa78`](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78) identifies the intfloat model as its source and supplies no separate license declaration. Use the conversion for this local trial under the upstream terms and confirm redistribution notices before bundling it commercially. Full-precision parity with the original checkpoint was outside this run. The tokenizer JSON matches the upstream LFS SHA-256, and the tokenizer config matches its Git blob.

| Local filename | Bytes | SHA-256 |
| --- | ---: | --- |
| `model_quantized.onnx` | 118,308,185 | `f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193` |
| `tokenizer.json` | 17,082,730 | `0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39` |
| `tokenizer_config.json` | 443 | `a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b` |

The downloaded artifacts occupy 135,391,358 bytes (129.1 MiB). The isolated Windows runtime installation occupied 221,982,686 logical bytes (211.7 MiB). This excludes npm's cache and all generated reports. Windows x64 Node.js 24.11.1 and npm 11.6.2 ran `@huggingface/tokenizers@0.1.3` (Apache-2.0) and `onnxruntime-node@1.24.3` (MIT). The local worker verifies the three file sizes and SHA-256 values and checks package versions before loading native inference. [E5 model card](https://huggingface.co/intfloat/multilingual-e5-small) · [Technical report](https://arxiv.org/abs/2402.05672) · [ONNX Runtime Node binding](https://onnxruntime.ai/docs/get-started/with-javascript/node.html).

From `backend/api`, copy the optional runtime manifest and lockfile outside the repository and fetch only the pinned files. The runner makes no network calls.

```powershell
$e5RuntimeDir = Join-Path ([IO.Path]::GetTempPath()) 'TazaScan-TAZA-15-e5-runtime'
$e5ArtifactDir = Join-Path ([IO.Path]::GetTempPath()) 'TazaScan-TAZA-15-e5-761b726'
New-Item -ItemType Directory -Force -Path $e5RuntimeDir, $e5ArtifactDir | Out-Null
Copy-Item -Path research/allergen-nlp/e5-runtime/package*.json -Destination $e5RuntimeDir
$env:ONNXRUNTIME_NODE_INSTALL = 'skip'
npm ci --prefix $e5RuntimeDir --no-audit --no-fund
$e5Hub = 'https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78'
foreach ($e5File in @('onnx/model_quantized.onnx', 'tokenizer.json', 'tokenizer_config.json')) {
  curl.exe -fLsS "$e5Hub/$e5File" -o (Join-Path $e5ArtifactDir (Split-Path -Leaf $e5File))
  if ($LASTEXITCODE -ne 0) { throw "Could not download $e5File" }
}
npm run --silent benchmark:nlp -- --adapter lexical --profile |
  Set-Content -Encoding UTF8 (Join-Path $e5RuntimeDir 'lexical.json')
foreach ($e5Policy in @('initial', 'no-margin', 'no-threshold')) {
  npm run --silent benchmark:nlp -- --adapter e5-small --artifact-dir $e5ArtifactDir --runtime-dir $e5RuntimeDir --e5-policy $e5Policy --profile |
    Set-Content -Encoding UTF8 (Join-Path $e5RuntimeDir "e5-$e5Policy.json")
  if ($LASTEXITCODE -ne 0) { throw "E5 failed for $e5Policy" }
}
```

Use `--summary` to omit the detailed evidence and candidate rankings. Use the existing offline `npm run test:nlp-benchmark`, `npm run typecheck:nlp-benchmark` and `npm run lint:nlp-benchmark` commands for verification without a model.

## Verification history

| Check | Observed result |
| --- | --- |
| First backend run with default concurrency (`npm test`) | Four test timeouts |
| Second backend run with default concurrency (`npm test`) | Three test timeouts |
| Backend run with `npm test -- --maxWorkers=2` | All 1,096 tests passed across 62 files |
| Targeted NLP benchmark tests | All 42 tests passed |
| Benchmark type checking, lint, and Git whitespace checks | Passed |

The cause of the default-concurrency timeouts was not established.

## Inference design and pre-run policy

- E5 embeds each candidate's normalized phrase and five English category descriptions. Both sides use the documented `query: ` prefix for symmetric similarity, including non-English candidates. The export uses XLM-R tokenization and 384-dimensional output. Single-sequence segment IDs are zero. Pooling averages only unmasked token vectors, then L2-normalizes. The dot product of unit vectors is cosine similarity.
- The versioned positive descriptions use the five sources defined in TR CU 022/2011 and illustrative ingredient terms from CFIA. Four additional prototypes describe plant alternatives, unspecified ingredient sources, other nuts and seeds, and generic foods. The CFIA terminology supplies examples of ingredient associations rather than EAEU legal interpretation. These semantic descriptions do not use production dictionary matches or expected fixture answers. Unspecified origins remain unresolved. [TR CU 022/2011 §4.4](https://eec.eaeunion.org/upload/medialibrary/9db/TrTsPishevkaMarkirovka.pdf#page=11) · [CFIA ingredient examples](https://inspection.canada.ca/en/food-safety-industry/preventive-control-plans/food-allergens-gluten-and-added-sulphites) · [CFIA source and unspecified-source examples](https://inspection.canada.ca/en/food-labels/labelling/industry/list-ingredients-and-allergens).
- Initial selection requires a cosine of at least **0.82** and a lead of at least **0.025** over both the next category and the best confounder. The strict winner condition also rejects ties. The model card describes a high, compressed cosine range, so these are exploratory gates for a first run. They were fixed before inference and are neither confidence probabilities nor calibration estimates. Two predefined ablations isolate the gates. `no-margin` keeps 0.82 and requires a strict winner with zero additional margin. `no-threshold` retains 0.025 and removes the absolute floor.
- The worker computes nine static vectors once. The adapter deduplicates normalized phrases within each case and batches at most 16 for inference. The worker rejects inputs beyond 512 tokens to avoid silently truncating evidence. The adapter returns original IDs and uncalibrated category rankings. The existing runner applies scope and verifies original UTF-16 spans. E5 cannot emit evidence or independently decide negation, precautionary scope, or ambiguity.
- The parent allows 60 seconds for startup and artifact verification, 15 seconds for prototype preparation and 15 seconds per case by default. These generous guards account for Windows disk and process variance and are not latency targets. The parent terminates the native child on abort or failure and prevents subsequent reuse. A forced 1 ms case deadline produced one timeout, 41 unavailable cases, three no-input cases, zero completed candidate batches and CLI exit 1.

## Results

All four runs used 45 cases, 506 assessable cells, the same masks and metric definitions, and fixture SHA-256 `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. TP/FP/FN counts are unique assessable category-by-statement cells per case. Typed scores combine direct and precautionary findings. A dash marks undefined precision.

| Run | Outcome | TP/FP/FN | Precision | Recall | F1 |
| --- | --- | ---: | ---: | ---: | ---: |
| Lexical | Typed | 23/2/11 | 92.0% | 67.6% | 78.0% |
| E5 initial | Typed | 11/1/23 | 91.7% | 32.4% | 47.8% |
| Lexical | Direct | 15/2/9 | 88.2% | 62.5% | 73.2% |
| E5 initial | Direct | 6/1/18 | 85.7% | 25.0% | 38.7% |
| Lexical | Precautionary | 8/0/2 | 100% | 80.0% | 88.9% |
| E5 initial | Precautionary | 5/0/5 | 100% | 50.0% | 66.7% |
| Lexical | Ambiguous | 3/0/0 | 100% | 100% | 100% |
| E5 initial | Ambiguous | 2/0/1 | 100% | 66.7% | 80.0% |
| E5 no margin | Typed | 17/2/17 | 89.5% | 50.0% | 64.2% |
| E5 no threshold | Typed | 13/2/21 | 86.7% | 38.2% | 53.1% |

| Language | Cases · cells | Lexical TP/FP/FN · P/R/F1 | E5 initial TP/FP/FN · P/R/F1 |
| --- | ---: | --- | --- |
| English | 14 · 158 | 8/1/2 · 88.9/80.0/84.2% | 8/1/2 · 88.9/80.0/84.2% |
| Russian | 14 · 159 | 4/1/7 · 80.0/36.4/50.0% | 0/0/11 · —/0/0% |
| Kazakh | 14 · 159 | 8/0/2 · 100/80.0/88.9% | 1/0/9 · 100/10.0/18.2% |
| Mixed | 3 · 30 | 3/0/0 · 100/100/100% | 2/0/1 · 100/66.7/80.0% |

| Run | Exact findings | Valid emitted evidence | Case abstentions | Operational failures |
| --- | ---: | ---: | ---: | ---: |
| Lexical | 23/37 (62.2%) | 36/36 (100%) | 6/45 (13.3%) | 0/45 |
| E5 initial | 12/37 (32.4%) | 25/25 (100%) | 31/45 (68.9%) | 0/45 |
| E5 no margin | 18/37 (48.6%) | 38/38 (100%) | 24/45 (53.3%) | 0/45 |
| E5 no threshold | 14/37 (37.8%) | 30/30 (100%) | 29/45 (64.4%) | 0/45 |

Every run enumerated 37/37 exact expected mentions and 10/10 matching qualifier spans. Each had three no-input cases, counted separately from abstentions. Lexical returns an empty successful response when it matches nothing, while E5 returns unselected rankings which the runner counts as abstentions when there is no accepted finding. This difference affects case abstention comparisons. E5 rejected eight selected proposals at the existing scope or source gate. Removing the margin recovered six extra typed cells and introduced one additional false positive. Removing the absolute floor recovered two extra typed cells and introduced one additional false positive. Both ablations are synthetic development comparisons.

## Performance

Each configuration started in a fresh Node process. E5 used one additional fresh native inference child with the CPU provider, four intra-op threads and one inter-op thread. Host was Windows build 26300, Intel Core i5-13420H with 12 logical processors and 15.7 GiB available to the OS. The RTX 3050 was unused. Model loading and the first prototype inference may benefit from OS file caching. These are single-run measurements per configuration, with 41 warm fixture calls per run.

| Measurement | Lexical | E5 initial |
| --- | ---: | ---: |
| Initialization wall time | — | 1,119.7 ms |
| Artifact verification / tokenizer load / ONNX load | — | 283.9 / 389.6 / 276.8 ms |
| Category preparation wall time / native inference | — | 34.7 / 26.1 ms |
| Cold fixture adapter call after initialization | 0.52 ms | 6.82 ms |
| Warm fixture adapter call, p50 / p95 | 0.033 / 0.103 ms | 5.62 / 18.60 ms |
| Candidate enumeration, all cases | 18.3 ms | 18.4 ms |
| Benchmark wall time after preparation | 30.6 ms | 329.6 ms |
| Total including E5 initialization and preparation | 30.6 ms | 1,484.0 ms |
| Process peak RSS, parent / child | 88.9 MiB / — | 75.1 / 606.7 MiB |

The source preprocessor produced 216 candidate IDs. The E5 worker handled 213 candidate texts in 43 batches of 1–16 plus one nine-description batch. Candidate tokenizer and tensor construction, native inference, and pooling accounted for 14.7 ms, 251.8 ms and 7.1 ms respectively, summed across batches. Case call latencies also include IPC and scoring. RSS is the lifetime working-set high-water mark per process. Peaks need not coincide.

## Error analysis and next comparison

| Case | Observed behavior | Attribution |
| --- | --- | --- |
| `en-02` | E5 recovered the milk cell with `whey protein` at 0.847. The lexical control missed it. The full `whey protein isolate` span was available and scored 0.818. | Useful semantic recovery. Shorter text passed selection and missed the exact expected span. |
| `en-03` | Both systems classified the subspan `milk` inside `Coconut milk`. E5 abstained on the full phrase. | Candidate hierarchy and contextual validation. Exact source slicing alone preserves the misleading fragment. |
| `en-04`, `mix-03` | The deterministic scope gate suppressed selected negated egg or peanut proposals. In the mixed case E5 still missed the separate direct `жержаңғақ`, ranked as gluten cereals at 0.783 and left unselected. | Scope protection worked. The mixed-language miss is a semantic ranking error. |
| `ru-02`, `ru-09` | `казеинат натрия` ranked milk at 0.787 and still abstained with the floor removed. `ячменный солод` ranked soy at 0.766. | Close cross-category associations, English prototype transfer, and a wrong derivative ranking. |
| `kk-02`, `kk-12` | `сүт сарысуы` ranked milk at 0.843 and passed only when the margin was removed. `соя лецитині` correctly produced exact original evidence at 0.822 under the initial policy. | Policy-sensitive Kazakh recall with evidence of useful transfer. |
| `mix-01`, `mix-02` | The explicit warning in `mix-01` produced soy with a grounded qualifier. The split warning in `mix-02` remained unsupported because the qualifier sits in a separate array entry. | Deterministic warning coverage. The embedder has no mechanism to establish a cross-entry qualifier. |
| `en-08`, `ru-08`, `kk-08` | Controlled OCR corruptions were missed even though their exact synthetic spans were available. | Semantic ranking and decision policy. Unicode mapping did not prevent candidate recovery. |

For mDeBERTa, pin one licensed ONNX export and independently verify tokenizer output and the entailment, contradiction and neutral indices. Predeclare the hypotheses and decision rules. Use the same candidates, masks, fixture hash and evidence guards. Evaluate category-only NLI first so scope remains comparable, then separately assess any use of local clause context for hard negatives and negation. Keep CPU profiling isolated and compare candidate gains, incorrect new findings and exact evidence by language. A later hybrid evaluation needs approved development and independent human-reviewed evaluation data.
