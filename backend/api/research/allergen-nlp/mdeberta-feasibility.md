# TAZA-15 Stage 9.3.2 · Multilingual mDeBERTa NLI CPU feasibility

## Artifact and runtime

The checkpoint owner's [MoritzLaurer/mDeBERTa-v3-base-mnli-xnli export](https://huggingface.co/MoritzLaurer/mDeBERTa-v3-base-mnli-xnli/tree/8adb042d524ecd5c26d3e3ba0e3fbcf7e2d0864c) was pinned at `8adb042d524ecd5c26d3e3ba0e3fbcf7e2d0864c`. The Hub model card declares MIT. The quantized ONNX model and its tokenizer files come from the same owner and revision. The DeBERTa-v3 architecture uses a SentencePiece-derived tokenizer. [Model card](https://huggingface.co/MoritzLaurer/mDeBERTa-v3-base-mnli-xnli) · [DeBERTaV3 paper](https://arxiv.org/abs/2111.09543).

| File at pinned revision | Bytes | SHA-256 |
| --- | ---: | --- |
| `onnx/model_quantized.onnx` | 338,679,133 | `27c39e884c14b03cf46cfc5485971b6db70ff330220d93dfe729c63fde43af0e` |
| `tokenizer.json` | 16,331,396 | `3aca3ce69a0a35aeb144a52c4f1d41c4246b8785f8f398315cc8fb6b24057810` |
| `tokenizer_config.json` | 1,256 | `df9fd3a4482cc4a866788244824573fab8e74dadd1609d4f0e5997f9e96921dc` |
| `config.json` | 1,066 | `4e4430c95100d613df80fa01276f231931e1b535557cf62fbb3cc50323e50cca` |

The two large files match Hub LFS hashes. The JSON settings are checked against SHA-256 values recorded from pinned downloads. The local worker checks all four hashes and byte counts before inference. These files total **355,012,851 bytes (338.6 MiB)**. Free temp-drive space before download was **15,007,838,208 bytes**. No full-precision checkpoint was downloaded, so full-precision logit parity remains unmeasured.

The worker reuses the locked E5 research environment with JavaScript `@huggingface/tokenizers@0.1.3` (Apache-2.0) and `onnxruntime-node@1.24.3` (MIT). No production dependency was added. The ONNX graph takes `input_ids` and `attention_mask` as int64, and emits three float32 logits. The pinned config maps 0 to entailment, 1 to neutral and 2 to contradiction. Runtime checks verify both directions of that mapping. The pair template is `[CLS] premise [SEP] hypothesis [SEP]`; IDs 1, 2 and 0 denote CLS, SEP and PAD respectively. Only the first two graph inputs are supplied, and batch padding uses attention mask zero. A Rust-backed Hugging Face `tokenizers@0.22.2` reference matched all 2,150 JavaScript pair encodings on token IDs, unpadded masks and segment IDs. The longest pair used 92 tokens. The worker rejects pairs above 128 tokens without truncating the anchor.

## Predeclared experiment

Each of the five hypotheses is an English sentence about the **named ingredient**. The referenced food sources are dairy milk, soybean, egg, wheat/rye/barley/oats and their hybrids, and peanut. The hypotheses ask whether the named ingredient is that source or derived from it. No fixture answers or production dictionary matches were used. The file `mdeberta.ts` contains the exact versioned wording. [TR CU 022/2011 §4.4](https://eec.eaeunion.org/upload/medialibrary/9db/TrTsPishevkaMarkirovka.pdf#page=11) · [CFIA ingredient source names](https://inspection.canada.ca/en/food-labels/labelling/industry/list-ingredients-and-allergens).

- **A. Category-only** uses the original anchored phrase as `Named ingredient: "<phrase>".` This is the primary E5 comparison.
- **B. Context-conditioned** appends `Surrounding label text, for context only: "<local context>".` The hypothesis still refers to the named ingredient. This wording tests conditioning. It does not guarantee the model ignores unrelated ingredients in the context.
- Both choose at most one category with entailment softmax ≥ **0.70**, entailment greater than neutral and contradiction for that pair, and a lead of ≥ **0.15** over the next category. Subtracting the maximum logit makes softmax stable. These are model scores and exploratory selection gates. They have no calibrated interpretation as allergen probabilities.
- The policy was fixed before outcome inspection. Both configurations use unchanged fixtures, masks, candidate enumeration, and the existing evidence and statement-scope gates. No threshold tuning or hybrid detector comparison was run. Candidate IDs come from the existing runner. The model supplies neither statement classes nor evidence offsets.
- Category pairs are batched in groups of up to eight, with identical premises deduplicated within each fixture. A single native child runs CPU inference. Parent deadlines allow 90 seconds for model startup and 30 seconds per case. Abort terminates the worker and prevents reuse. These generous limits cover startup and slow cases, rather than representing target latency.

## Reproduction

From `backend/api`, install the existing isolated runtime outside Git. Use the same directories on subsequent runs and keep generated JSON outside the repository.

```powershell
$nliRuntimeDir = Join-Path ([IO.Path]::GetTempPath()) 'TazaScan-TAZA-15-e5-runtime'
$nliArtifactDir = Join-Path ([IO.Path]::GetTempPath()) 'TazaScan-TAZA-15-mdeberta-8adb042'
New-Item -ItemType Directory -Force -Path $nliRuntimeDir, $nliArtifactDir | Out-Null
Copy-Item -Path research/allergen-nlp/e5-runtime/package*.json -Destination $nliRuntimeDir
$env:ONNXRUNTIME_NODE_INSTALL = 'skip'
npm ci --prefix $nliRuntimeDir --no-audit --no-fund
if ($LASTEXITCODE) { throw 'Runtime installation failed' }
$nliHub = 'https://huggingface.co/MoritzLaurer/mDeBERTa-v3-base-mnli-xnli/resolve/8adb042d524ecd5c26d3e3ba0e3fbcf7e2d0864c'
foreach ($nliFile in @('config.json', 'tokenizer_config.json', 'tokenizer.json', 'onnx/model_quantized.onnx')) {
  curl.exe -fLsS "$nliHub/$nliFile" -o (Join-Path $nliArtifactDir (Split-Path -Leaf $nliFile))
  if ($LASTEXITCODE) { throw "Could not download $nliFile" }
}
foreach ($nliMode in @('category-only', 'context-conditioned')) {
  $nliReport = Join-Path $nliArtifactDir "$nliMode.json"
  npm run --silent benchmark:nlp -- --adapter mdeberta-nli --nli-configuration $nliMode --artifact-dir $nliArtifactDir --runtime-dir $nliRuntimeDir --profile |
    Set-Content -Encoding UTF8 -LiteralPath $nliReport
  if ($LASTEXITCODE) { throw "Benchmark failed for $nliMode" }
  if ((Get-Content -Raw $nliReport | ConvertFrom-Json).fixtureHash -cne 'b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57') {
    throw 'Unexpected fixture hash'
  }
}
```

## Comparative results

Each report held the fixture hash at `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. All runs used 45 synthetic, AI-assisted fixtures and 506 assessable cells. The lexical and E5 measurements are historical Stage 9.3.1 results. A and B were newly measured. All values describe synthetic engineering behavior.

Each cell shows **TP/FP/FN · Precision/Recall/F1**. Typed combines direct and precautionary findings. Ambiguous findings are separate. A dash indicates an undefined denominator.

| Run | Measurement | Typed | Direct | Precautionary | Ambiguous |
| --- | --- | --- | --- | --- | --- |
| Lexical | Historical | 23/2/11 · 92.0%/67.6%/78.0% | 15/2/9 · 88.2%/62.5%/73.2% | 8/0/2 · 100.0%/80.0%/88.9% | 3/0/0 · 100.0%/100.0%/100.0% |
| E5 initial | Historical | 11/1/23 · 91.7%/32.4%/47.8% | 6/1/18 · 85.7%/25.0%/38.7% | 5/0/5 · 100.0%/50.0%/66.7% | 2/0/1 · 100.0%/66.7%/80.0% |
| E5 zero margin | Historical | 17/2/17 · 89.5%/50.0%/64.2% | 11/2/13 · 84.6%/45.8%/59.5% | 6/0/4 · 100.0%/60.0%/75.0% | 2/0/1 · 100.0%/66.7%/80.0% |
| E5 no threshold | Historical | 13/2/21 · 86.7%/38.2%/53.1% | 7/2/17 · 77.8%/29.2%/42.4% | 6/0/4 · 100.0%/60.0%/75.0% | 2/0/1 · 100.0%/66.7%/80.0% |
| mDeBERTa A | New | 0/0/34 · —/0.0%/0.0% | 0/0/24 · —/0.0%/0.0% | 0/0/10 · —/0.0%/0.0% | 0/0/3 · —/0.0%/0.0% |
| mDeBERTa B | New | 0/0/34 · —/0.0%/0.0% | 0/0/24 · —/0.0%/0.0% | 0/0/10 · —/0.0%/0.0% | 0/0/3 · —/0.0%/0.0% |

### Typed results by fixture language

| Run | English (14 cases, 158 cells) | Russian (14, 159) | Kazakh (14, 159) | Mixed (3, 30) |
| --- | --- | --- | --- | --- |
| Lexical | 8/1/2 · 88.9%/80.0%/84.2% | 4/1/7 · 80.0%/36.4%/50.0% | 8/0/2 · 100.0%/80.0%/88.9% | 3/0/0 · 100.0%/100.0%/100.0% |
| E5 initial | 8/1/2 · 88.9%/80.0%/84.2% | 0/0/11 · —/0.0%/0.0% | 1/0/9 · 100.0%/10.0%/18.2% | 2/0/1 · 100.0%/66.7%/80.0% |
| E5 zero margin | 9/1/1 · 90.0%/90.0%/90.0% | 1/1/10 · 50.0%/9.1%/15.4% | 5/0/5 · 100.0%/50.0%/66.7% | 2/0/1 · 100.0%/66.7%/80.0% |
| E5 no threshold | 8/2/2 · 80.0%/80.0%/80.0% | 2/0/9 · 100.0%/18.2%/30.8% | 1/0/9 · 100.0%/10.0%/18.2% | 2/0/1 · 100.0%/66.7%/80.0% |
| mDeBERTa A | 0/0/10 · —/0.0%/0.0% | 0/0/11 · —/0.0%/0.0% | 0/0/10 · —/0.0%/0.0% | 0/0/3 · —/0.0%/0.0% |
| mDeBERTa B | 0/0/10 · —/0.0%/0.0% | 0/0/11 · —/0.0%/0.0% | 0/0/10 · —/0.0%/0.0% | 0/0/3 · —/0.0%/0.0% |

### Candidate coverage, evidence, and outcomes

| Run | Exact finding recall | Exact valid emitted evidence | Case abstentions | Operational failures |
| --- | ---: | ---: | ---: | ---: |
| Lexical | 23/37 (62.2%) | 36/36 (100.0%) | 6/45 (13.3%) | 0/45 (0.0%) |
| E5 initial | 12/37 (32.4%) | 25/25 (100.0%) | 31/45 (68.9%) | 0/45 (0.0%) |
| E5 zero margin | 18/37 (48.6%) | 38/38 (100.0%) | 24/45 (53.3%) | 0/45 (0.0%) |
| E5 no threshold | 14/37 (37.8%) | 30/30 (100.0%) | 29/45 (64.4%) | 0/45 (0.0%) |
| mDeBERTa A | 0/37 (0.0%) | 0/0 (—) | 42/45 (93.3%) | 0/45 (0.0%) |
| mDeBERTa B | 0/37 (0.0%) | 0/0 (—) | 42/45 (93.3%) | 0/45 (0.0%) |

All runs had **37/37** exact expected candidate mentions and **10/10** exact qualifiers. Each run separately counted three no-input cases. Historical lexical empty matches can count as successful empty results. The ranking adapters abstain when nothing passes the selection and grounding gates. In A and B, all 42 non-empty cases abstained. No evidence was emitted, so evidence validity is undefined. Both configurations recovered zero new true positives and introduced zero false positives relative to either the lexical control or E5 initial. No winner was selected, so no proposal reached the selection-dependent scope rejection counter in either new run.

## CPU profiling

The host was Windows x64 build 26300, Intel Core i5-13420H with 12 available logical processors and 15.7 GiB OS-visible RAM. Node.js 24.11.1 and npm 11.6.2 were used. ONNX Runtime used CPU execution with four intra-op threads and one inter-op thread. The RTX 3050 was unused. The reused runtime installation occupied **221,982,686 bytes (211.7 MiB)**. Storage figures exclude caches and reports.

One run per configuration used a fresh parent and inference child. OS file caches were left intact. The two cold fixture calls exclude startup, and the warm summaries contain 41 calls each. Latency includes per-fixture tokenization, IPC, native inference and scoring. The breakdown below separates candidate enumeration and subprocess timings from the complete suite.

| Measurement | A · category-only | B · context-conditioned |
| --- | ---: | ---: |
| Startup wall time | 2.586 s | 2.576 s |
| Artifact verification / tokenizer load / ONNX session load | 766 / 363 / 1,295 ms | 742 / 452 / 1,267 ms |
| Cold fixture after startup | 431 ms | 742 ms |
| Warm fixture p50 / p95 | 993 / 2,751 ms | 1,938 / 5,724 ms |
| Candidate enumeration for the suite | 34.9 ms | 29.1 ms |
| Child tokenization and tensor construction | 512 ms | 985 ms |
| Child native inference | 50.807 s | 105.227 s |
| Suite wall time after startup | 51.566 s | 106.458 s |
| Total wall time including startup | 54.151 s | 109.034 s |
| Parent / child peak RSS | 82.7 / 876.3 MiB | 67.2 / 908.4 MiB |
| Candidate IDs / deduplicated candidate–hypothesis pairs | 216 / 1,070 | 216 / 1,080 |
| Batches / batch size range | 155 / 1–8 | 156 / 1–8 |
| Active tokens / maximum padded width | 33,942 / 62 | 58,988 / 92 |

RSS is a process lifetime high-water mark. Peaks need not coincide. The historical E5 initial run used 18.60 ms warm p95 and 606.7 MiB child peak RSS. mDeBERTa is technically runnable offline on this laptop. The measured configurations offer no detection gain and their second-scale case latencies would matter for interactive use.

## Examination of rankings and errors

The strongest entailment score anywhere in A was **0.206**, for the incorrect peanut association with the Russian ambiguous phrase `пшеница или рис`. In B the maximum was **0.165**, for the correctly ranked but unselected ambiguous `soy`. Therefore the absolute floor alone explains why nothing was selected. Simply relaxing the floor would also expose high-ranked mistakes. The experiment kept its original policy.

| Fixture | Observed A and B behavior | Attribution |
| --- | --- | --- |
| `en-01`, `en-02` | Plain `milk` ranked milk at 0.079 and 0.097. For `whey protein isolate`, A ranked soy at 0.100 and B ranked milk at 0.083. Historical E5 found milk through the shorter `whey protein` evidence. | Low scores on plain mentions and model ranking errors on derivatives. The expected spans were available. |
| `en-03` | On `milk` within `Coconut milk`, A ranked milk at 0.069 and B ranked soy at 0.071. Neither emitted a finding, while the lexical control and E5 emitted milk from the short subspan. | Correct abstention on this hard negative, with abstention on plain milk as well. The experiment cannot establish improved contextual disambiguation. |
| `en-05`, `ru-05` | On the English soy warning, A ranked soy at 0.100, and B ranked egg at 0.086 with nearby egg in the same clause. In the Russian warning, B also ranked soy on the peanut anchor `арахиса` at 0.064. | Rankings are consistent with context contamination. Original offsets alone could ground a misleading category on the wrong anchor. The qualifier was available in both cases. |
| `ru-02`, `ru-09` | A ranked milk on `казеинат натрия` at 0.079. B raised milk on the unrelated `пюре` candidate to 0.155 and ranked soy on the exact caseinate phrase. Barley malt was misranked by both. | Inadequate grounding of contextual semantic decisions and missed derivatives. |
| `kk-05`, `kk-12`, `mix-03` | The Kazakh warning had a milk candidate and qualifier, but scored 0.101 in A and 0.034 in B. Both misranked `соя лецитині`, which E5 recovered exactly. The separate mixed-language peanut mention was ranked as milk in A and gluten cereals in B. | Cross-language ranking and selection errors. The existing scope logic still marked the separate negated egg. |
| `en-07`, `en-08`, `kk-08` | Both ranked soy first on explicitly ambiguous soy. Both missed the controlled OCR terms, including `mi1k` and `жержаңғаk`. | The ambiguous label came from the independent scope layer. The exact OCR spans existed, but raw category rankings were wrong on the expected anchors. |

### Native diagnostic outside the 45 fixtures

A separate six-pair smoke test used the same graph and tokenizer. Ordinary sentence pairs had the expected top NLI labels in a padded batch: entailment **0.835**, neutral **0.993**, and contradiction **0.742**. An identical dairy-milk sentence pair ranked entailment first at **0.891**. With the benchmark's disjunctive milk hypothesis and the same declarative premise, entailment dropped to **0.033** and neutral rose to **0.958**. A label-style milk premise with the same hypothesis scored **0.132** entailment in the smoke batch. This points to hypothesis phrasing as one contributor. Full-precision parity was outside the downloaded artifact scope, so the effect of quantization is unresolved. Top labels were stable in this smoke test, but some scores shifted when run singly. For the contradiction pair, the contradiction score was **0.961** singly. The benchmark uses fixed batch construction and does not assume exact score equivalence across padding or batch compositions.

## Verification and next review

- All **55 targeted benchmark tests** passed, including **13 new model-free checks** for pair formatting, label mapping, score processing, thresholds, batching, candidate identities, context, invalid responses and cancellation. Benchmark type checking, lint and Git whitespace validation passed.
- The full backend run `npm test -- --maxWorkers=2` passed **1,109 tests across 63 files** on its first attempt. This stage used two workers from the outset following the [Stage 9.3.1 default-concurrency timeouts](e5-feasibility.md#verification-history). No default-concurrency run or backend retry was performed in this stage.
- An intentional 1 ms native smoke test returned CLI exit 1, one timeout and 41 later unavailable cases. Three no-input cases remained separate.
- The initial reference-tokenizer import failed under the default sandbox when reading the isolated Python installation. Running that check with access to the same installed files succeeded. All 2,150 pair encodings matched.
- A real-model E5 regression run using the shared process code reproduced the Stage 9.3.1 fixture hash and all aggregate and per-language metrics.

For the next MiniLM benchmark, pin the checkpoint and verify class indices, native CPU performance and tokenizer parity. Before running the synthetic suite, verify premise and hypothesis wording on a separate, small set of known NLI contrasts and ingredient-source examples that are excluded from evaluation. Preserve the same frozen fixtures, masks and exact evidence checks. Compare the effect of concise atomic hypotheses and anchored context independently. Leave live integration and model selection pending.
