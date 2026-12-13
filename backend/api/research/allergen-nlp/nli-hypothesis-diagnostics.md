# TAZA-15 Stage 9.3.2b · NLI hypothesis and inference diagnostics

## Predeclared design

This investigation uses 36 synthetic, AI-assisted development examples and three ordinary NLI controls. Its labels describe the ingredient source supported by the **named anchor**. Source identity or derivation can support a category. It does not establish allergenic protein content, a clinical risk, or a safety guarantee. Each language has five source examples, three derivatives, one unrelated ingredient, one plant alternative, one ambiguous origin, and one distractor anchor with an unrelated allergen elsewhere in context. An uncertain origin does not supply a unique positive label. The cases, expected categories, distractors, and controls are in [nli-diagnostic-fixtures.ts](nli-diagnostic-fixtures.ts). They have no independent human validation.

Category names use [TR CU 022/2011 §4.4](https://eec.eaeunion.org/upload/medialibrary/9db/TrTsPishevkaMarkirovka.pdf#page=11). Ingredient terminology uses [CFIA allergenic ingredient examples](https://inspection.canada.ca/en/food-safety-industry/preventive-control-plans/food-allergens-gluten-and-added-sulphites) and [CFIA ingredient and source-name examples](https://inspection.canada.ca/en/food-labels/labelling/industry/list-ingredients-and-allergens). Some derivative examples name the source explicitly to avoid inferring an uncertain origin. Kazakh phrases and translations are draft wording informed by [Kazakh cereal and ingredient terminology](https://old.adilet.zan.kz/kaz/docs/V2500035778) and [Kazakh dairy terminology](https://adilet.zan.kz/kaz/docs/H23EK000170). These references support terminology and diagnostic design. They do not certify the annotation or regulatory treatment of these synthetic ingredients.

### Exact templates and tested combinations

| ID | Premise | Hypothesis |
| --- | --- | --- |
| A-original | `Named ingredient: "<term>".` | Five exact Stage 9.3.2 disjunctive hypotheses from [mdeberta.ts](mdeberta.ts) |
| B-label | `Named ingredient: "<term>".` | `The named ingredient comes from <source>.` |
| B-raw | `<term>` | Same B hypothesis |
| B-declarative | `The named ingredient is <term>.` | Same B hypothesis |
| B-anchored | `Named ingredient: "<term>". Surrounding label text, for context only: "<context>".` | Same B hypothesis |
| C-atomic | `The named ingredient is <term>.` | Two separate heads, `The named ingredient is <source>.` and `The named ingredient is derived from <source>.` |
| D-matched | `The named ingredient is <term>.` | B for English. Russian `Указанный ингредиент получен из <source>.` and Kazakh `Аталған ингредиент <source> алынған.` |

The anchored arm uses the named phrase as its context when the fixture has no separate local clause. The three distractor cases supply a wider clause. Premise wrappers add no new facts about the named anchor. Language-matched wording changes only the hypothesis. D is an exploratory wording comparison, not a controlled cross-lingual translation study. The concise category name for gluten-containing cereals is shorter than A's explicit cereal list, so the A/B change also tests terminology specificity.

| Source category | English B/C | Russian D | Kazakh D |
| --- | --- | --- | --- |
| Milk | dairy milk | молока животных | мал сүтінен |
| Soy | soybeans | соевых бобов | соя бұршақтарынан |
| Egg | eggs | яиц | жұмыртқадан |
| Gluten-containing cereals | gluten-containing cereal grains | злаков, содержащих глютен | құрамында глютені бар дәнді дақылдардан |
| Peanut | peanuts | арахиса | жержаңғақтан |

For C, both heads are reported independently. Ranking uses the larger entailment score per category with the winning head's neutral and contradiction scores. All seven matrix arms use batches up to eight. The three ordinary controls run singly once because their input is identical across arms. The original policy uses a 0.70 entailment floor and 0.15 category margin. The single exploratory policy uses 0.50 and 0.10. Both also require entailment to beat neutral and contradiction for the winning pair. All softmax scores are uncalibrated. Ranking alone is diagnostic and never emits a finding.

An arm may advance to one frozen benchmark run only if it improves correct selections over A, correctly selects at least four positives in at least two languages, selects no wrong category or unresolved/hard-negative anchor, and improves mean positive separation over A. Positive separation is expected-category entailment minus the highest competing category entailment. The ordinary NLI controls must retain their expected top labels. These screening thresholds are engineering criteria for this small diagnostic, not estimates of deployment quality. If more than one arm qualifies, prefer the one with the most correct selections, then the simpler premise and policy. No additional thresholds or wording variants will be evaluated against the benchmark.

The batching and graph comparison uses B-declarative with six prespecified cases (en01, en10, ru06, ru12, kk07, kk11) and the three controls. Evaluate each identical pair singly, in a four-row batch of the same pair (equal width, no padding), and in a four-row mixed-width batch padded to a fixed longer control. This separates the repeated-row test from mixed padding plus different samples. It does not isolate padding and cross-row quantization as independent variables. Compare all 33 pairs for logits, softmax and NLI label. Compare the five-category ranking and both policies on the six ingredient anchors. The unquantized owner export runs singly on the same inputs in its own child.

## Reproduction

Use the [Stage 9.3.2 pinned quantized model, tokenizer, and locked CPU runtime](mdeberta-feasibility.md#artifact-and-runtime). The optional comparison graph is [the same owner's unquantized model.onnx at the same revision](https://huggingface.co/MoritzLaurer/mDeBERTa-v3-base-mnli-xnli/blob/8adb042d524ecd5c26d3e3ba0e3fbcf7e2d0864c/onnx/model.onnx), 1,116,115,065 bytes with SHA-256 `7d39629484bdad052176a0cff26ffe408d8c2b69c7abd242716fee320badd661`. The worker checks the exact graph, tokenizer, and label-config hashes before inference. The export is listed under the model card's MIT license. Each graph uses the existing local Node.js 24.11.1, `@huggingface/tokenizers@0.1.3`, and `onnxruntime-node@1.24.3` installation. No new dependency is required.

From `backend/api`, with the pinned artifacts already available:

```powershell
$diagTemp = [IO.Path]::GetTempPath()
$diagArtifact = Join-Path $diagTemp 'TazaScan-TAZA-15-mdeberta-8adb042'
$diagRuntime = Join-Path $diagTemp 'TazaScan-TAZA-15-e5-runtime'
$diagOutput = Join-Path $diagTemp 'TazaScan-TAZA-15-nli-diagnostics'
New-Item -ItemType Directory -Force -Path $diagOutput | Out-Null
foreach ($diagMode in @('matrix', 'reference')) {
  node --import tsx research/allergen-nlp/nli-diagnostics.ts --artifact-dir $diagArtifact --runtime-dir $diagRuntime --mode $diagMode |
    Set-Content -Encoding UTF8 -LiteralPath (Join-Path $diagOutput "$diagMode.json")
  if ($LASTEXITCODE) { throw "Diagnostic failed for $diagMode" }
}
```

Use `--mode parity` in place of `reference` for the three quantized batching conditions alone. Matrix JSON contains every hypothesis, premise, raw logit, all three NLI scores, ranking, and both policy decisions. Reference JSON stores all raw logits and comparison statistics on the parity subset. Generated JSON and model files stay outside Git.

## Frozen transfer configuration

Two configuration-policy pairs passed the predeclared diagnostic gate. C-atomic with the exploratory policy selected seven correct examples across English and Russian, with no wrong selections. D-matched with the original policy selected four correct examples across three languages, also with no wrong selections. Applying the predeclared selection order advances C-atomic only.

Before the frozen benchmark, freeze `nli-atomic-diagnostics-transfer-v1` with the same quantized graph, declarative original phrase, the two English atomic hypotheses per category, maximum entailment aggregation, and the exploratory policy (0.50 floor, 0.10 category margin, strict entailment dominance). The benchmark groups candidate–hypothesis pairs by fixture in its existing candidate order and processes consecutive groups of up to eight. The diagnostic matrix instead grouped across its own diagnostic rows. Batch sensitivity makes this difference a transfer limitation. The benchmark uses exactly one pass, retains the existing scope and UTF-16 evidence gates, and checks the historical fixture hash before inference.

```powershell
node --import tsx research/allergen-nlp/nli-diagnostics.ts --artifact-dir $diagArtifact --runtime-dir $diagRuntime --mode frozen-benchmark |
  Set-Content -Encoding UTF8 -LiteralPath (Join-Path $diagOutput 'frozen-benchmark.json')
if ($LASTEXITCODE) { throw 'Frozen benchmark failed' }
```

## Diagnostic results

The matrix ran **1,440 ingredient-source pairs** and three ordinary controls. The controls correctly ranked entailment, neutral, and contradiction, respectively. Their single-pair score vectors in entailment/neutral/contradiction order were **0.8364/0.1496/0.0141**, **0.0021/0.9922/0.0057**, and **0.0014/0.0046/0.9940**. All three scores, logits, and rankings for every pair are in the generated matrix JSON.

| Arm | Correct top rank / 24 positive anchors | Mean expected entailment | Mean expected-minus-competing entailment | Mean best score on 12 unresolved or negative anchors | Original policy correct/wrong/abstained | Exploratory policy correct/wrong/abstained |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A-original | 9 | .0823 | −.0046 | .1187 | 0/0/36 | 0/0/36 |
| B-label | 16 | .1243 | .0600 | .0951 | 0/0/36 | 1/0/35 |
| B-raw | 15 | .0596 | .0053 | .0698 | 0/0/36 | 0/0/36 |
| B-declarative | 17 | .2451 | .1252 | .2045 | 2/0/34 | 4/1/31 |
| B-anchored | 10 | .0212 | .0094 | .0238 | 0/0/36 | 0/0/36 |
| C-atomic | 19 | .3534 | .1630 | .3234 | 3/0/33 | 7/0/29 |
| D-matched | 17 | .3159 | .2238 | .1434 | 4/0/32 | 8/1/27 |

| Arm | English correct top / 8 | Russian correct top / 8 | Kazakh correct top / 8 | Exploratory correct EN/RU/KK |
| --- | ---: | ---: | ---: | ---: |
| A-original | 5 | 2 | 2 | 0/0/0 |
| B-label | 6 | 6 | 4 | 1/0/0 |
| B-raw | 7 | 4 | 4 | 0/0/0 |
| B-declarative | 6 | 7 | 4 | 3/1/0 |
| B-anchored | 5 | 2 | 3 | 0/0/0 |
| C-atomic | 7 | 6 | 6 | 4/3/0 |
| D-matched | 6 | 6 | 5 | 3/3/2 |

- **Wording and premise both mattered.** With identical premise format, B-label improved correct ranking from 9/24 to 16/24 and reduced the mean best score on unresolved or negative anchors from .1187 to .0951. Declarative wording raised scores on positives and negatives. C-atomic improved separation but also raised the average negative maximum to .3234, including .4174 for Russian plant-alternative cases (one case in that group). The winning Kazakh atomic category was correct on six of eight positive anchors while no Kazakh anchor cleared the policy.
- **Language matching changed separation.** Compared with B-declarative, D-matched raised the mean positive lead from .1100 to .2227 for Russian and .0279 to .2109 for Kazakh. D with original thresholds selected a correct example in each language. The exploratory threshold accepted soy on `lecithin from soy or rapeseed` at .5046 in both B-declarative and D. That is an unresolved origin.
- **Context moved rankings to the wrong anchor.** B-anchored ranked dairy milk first for `fig purée` near buttermilk and egg first for `алмұрт езбесі` near chicken egg. These were two of the three distractors, with entailment of .0780 and .0442. Both policies abstained. Low scores on plant alternatives were accompanied by low scores on correct ingredient anchors, so this does not establish reliable disambiguation.
- **Thresholds helped only with separation.** Lowering the threshold alone had no effect for A, B-raw or B-anchored. It increased the number of correct C selections from three to seven without a wrong selection in this synthetic suite. The same change admitted an unresolved origin in B-declarative and D. The diagnostic results do not calibrate an operating threshold.

## Batching and graph parity

The parent verified the input widths using the pinned tokenizer and enforced its pair separators and unpadded mask. The graph takes int64 `input_ids` and `attention_mask`, and returns three logits under the checked entailment, neutral, contradiction mapping. The quantized worker fills pad IDs and attention-mask pads with zero. Target widths were 20–36 tokens. All mixed batches padded their target to width 99. Quantized and unquantized single-pair runs used the same premise and hypothesis texts, tokenizer, CPU provider, and thread configuration. The fresh diagnostic subprocess peaks were about **903 MiB** for quantized and **2,164 MiB** for unquantized. Each parity condition used one measured pass of the selected pairs. OS file caches were left intact.

| Compared with quantized singles | Mean/max absolute logit change | Mean/max absolute softmax change | Top NLI label agreement | Top category agreement | Full ranking agreement | Decision agreement original / exploratory |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Quantized identical-row batch | 0 / 0 | 0 / 0 | 33/33 | 6/6 | 6/6 | 6/6 / 6/6 |
| Quantized mixed-length padded batch | .4303 / 4.4855 | .0883 / .8284 | 32/33 | 3/6 | 1/6 | 6/6 / 6/6 |
| Unquantized singles | 2.5159 / 6.0329 | .4404 / .9676 | 4/33 | 5/6 | 0/6 | 3/6 / 3/6 |

In the mixed batch the ordinary contradiction control changed from **.9940 contradiction** to **.4999 neutral** as its top label. All six B-declarative ingredients abstained under both policies across quantized conditions, so the policy decisions were stable on this subset even when rankings moved. This agreement cannot establish stability for near-threshold examples or other arms. The unquantized export selected three correct sources that the quantized singleton run abstained on. Dairy-milk entailment for cow's milk changed from **.2527 to .9528**, while the gluten-cereal category for the Kazakh wheat-flour example was top-ranked only on the unquantized graph (**.7907**). The unquantized graph still gave the ambiguous Kazakh wheat-or-rice anchor **.8390** milk entailment, but the **.7527** soy runner-up kept that anchor below both category margins.

The large graph disagreement supports quantization or other export differences as contributors. This comparison does not isolate which graph transformation caused the change. The mixed-batch comparison also combines padding with a different batch composition. Neither result makes the hypothesis and premise effects disappear: those effects were observed with the same quantized graph. No full 45-fixture run of the unquantized graph was scheduled.

## One frozen benchmark run

The exploratory atomic transfer ran once on the unchanged 45 synthetic fixtures and 506 assessable cells. The fixture hash was `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. This is development material informed by the previous benchmark's observed weaknesses. It cannot establish independent generalization.

| Typed comparison | TP/FP/FN | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: |
| Lexical, historical | 23/2/11 | 92.0% | 67.6% | 78.0% |
| E5 initial, historical | 11/1/23 | 91.7% | 32.4% | 47.8% |
| E5 zero additional margin, historical | 17/2/17 | 89.5% | 50.0% | 64.2% |
| E5 no absolute threshold, historical | 13/2/21 | 86.7% | 38.2% | 53.1% |
| mDeBERTa category-only, historical | 0/0/34 | Undefined | 0.0% | 0.0% |
| mDeBERTa context-conditioned, historical | 0/0/34 | Undefined | 0.0% | 0.0% |
| mDeBERTa atomic exploratory, new | 4/3/30 | 57.1% | 11.8% | 19.5% |

| Atomic subgroup | TP/FP/FN | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: |
| Direct | 2/3/22 | 40.0% | 8.3% | 13.8% |
| Precautionary | 2/0/8 | 100.0% | 20.0% | 33.3% |
| Ambiguous, separate endpoint | 1/0/2 | 100.0% | 33.3% | 50.0% |
| English typed | 3/2/7 | 60.0% | 30.0% | 40.0% |
| Russian typed | 0/0/11 | Undefined | 0.0% | 0.0% |
| Kazakh typed | 0/1/10 | 0.0% | 0.0% | 0.0% |
| Mixed typed | 1/0/2 | 100.0% | 33.3% | 50.0% |

Enumerated coverage was **37/37** expected mentions and **10/10** qualifiers. Exact finding recall was **4/37 (10.8%)**. Evidence validity was **11/11 (100%)** for exact slices. Among 45 cases, eight emitted findings, 34 abstained (75.6%), three had no input and none failed operationally. The unchanged scope/source gates rejected five selected proposals.

There were **zero new true-positive cells** and **three new false-positive cells** relative to the historical lexical control, including the separate ambiguous cell comparison. All three new errors were peanut direct findings on `zest` (en-02), the artificial `mi1k` corruption (en-08), and the flour subspan `ұны` in a Kazakh hard-negative case (kk-03). Exact offsets preserved the original words while the inferred source was wrong. The arm recovered four typed matches after the all-abstention baseline, but its useful detections did not add coverage to the lexical control.

On the same CPU, warm p50/p95 were **884/2,770 ms** over 41 calls. Benchmark wall time after model initialization was **48.40 s**. Peak RSS was **81.3 MiB** parent and **906.4 MiB** inference child. Historical E5 initial had warm p95 **18.60 ms** and child peak RSS **606.7 MiB**. Historical mDeBERTa category-only and context-conditioned p95 were **2,751 ms** and **5,724 ms** respectively.

## Next-model recommendation

Deprioritize the tested quantized mDeBERTa configuration for the current hybrid integration. It is practical to execute locally, but the single frozen transfer was slower than E5 and introduced false positives without adding a lexical true positive. Keep the checkpoint and both export measurements as diagnostic references. The results pertain to the tested model, graphs and task formulation.

For MiniLM, first pin the artifact and verify label indices and matching tokenization. Use the ordinary NLI controls and a separate ingredient-source development set to check concise atomic source and derivation hypotheses on short declarative premises. Compare singleton and mixed-padded inference on the same anchors and include a near-threshold sample before choosing a fixed batching strategy. Use plant alternatives, ambiguous origin, and wrong-anchor controls to establish meaningful score separation. The first frozen comparison should remain category-only with explicit abstention and the unchanged deterministic scope and evidence gates. Test context separately only if it contributes information to the named anchor. Do not reuse the mDeBERTa threshold values as MiniLM calibration.

## Verification and scope

- All 62 benchmark tests passed, including seven new model-free checks. Benchmark type checking, lint and Git whitespace validation passed.
- `npm test -- --maxWorkers=2` passed all 1,116 backend tests across 64 files. The run used the two-worker configuration from the outset, following the previous stage's documented default-concurrency timeouts. No test or inference retry was needed.
- A real E5 initial replay reproduced the historical fixture hash and all aggregate and language metrics. The prior mDeBERTa adapter, worker, thresholds, historical reports, frozen fixture set, and shared benchmark metrics remained unchanged.
- All changes are new research files. The frozen rule-based engine and dictionary, production components, dataset code, and independent evaluation methodology remain unchanged. No private research or holdout records were accessed.
