# TAZA-16 Stage 10.4.2b · Controlled multilingual semantic representations

Localizing categories and confounders together raised raw typed F1 from **44.4% to 70.4%** on the exposed development fixtures. Arm D recovered ten positives relative to Arm A, lost one, and added no false-positive typed cells. The existing evidence fusion policy returned **82.8% F1 in every arm**. No representation contributed a uniquely correct fused cell beyond deterministic references. Final configuration selection remains pending human-reviewed development evidence.

## Design and controls

Stage 10.4.2a found that 52 Russian candidates reached E5 and none passed selection. This experiment asks whether changing category descriptions, changing confounders, combining both changes, or using multilingual centroids changes selection and evidence recovery. The hypotheses were improved language-specific separation with localized text and broader coverage with centroids. The control also measures which previously correct cells are lost. [Earlier diagnostics](../diagnostics/MULTILINGUAL.md) · [Comparison methodology](../hybrid/COMPARATIVE.md) · [Fusion policy](../hybrid/FUSION.md)

| Arm | Category prototypes | Confounder prototypes |
| --- | --- | --- |
| A | Original English | Original English |
| B | Source-language matched | Original English |
| C | Original English | Source-language matched |
| D | Source-language matched | Source-language matched |
| E | Equal-weight EN/RU/KK unit centroid per category | Equal-weight EN/RU/KK unit centroid per confounder |

B–D use the language hint on the selected stored source. English uses the exact original prototypes. Mixed, absent and unknown hints fall back to English. Routing does not use the annotation or the fixture's reporting language. E averages the three L2-normalized language vectors per slot and L2-normalizes each centroid. It preserves five positive and four confounder slots. There is no maximum across prototypes. A centroid can still change the score distribution, and no threshold was recalibrated.

Russian and Kazakh text are **unreviewed, AI-assisted translations** of the five frozen category descriptions and four confounders. They retain the original concepts and examples and do not add deterministic registry terms or fixture exceptions. The cited EAEU, Kazakhstan and Canadian materials informed terminology. The translations do not constitute regulatory equivalence or expert validation. [TR CU 022/2011, §4.4](https://eec.eaeunion.org/upload/medialibrary/9db/TrTsPishevkaMarkirovka.pdf#page=11) · [Kazakhstan terminology](https://old.adilet.zan.kz/kaz/docs/V2500035778) · [CFIA labelling examples](https://inspection.canada.ca/en/food-labels/labelling/industry/food-allergen-labelling)

The serial runner uses the pinned quantized multilingual E5 Small worker, historical query prefix and normalization, 0.82 score floor and two 0.025 margins, existing ranking, evidence and comparative scoring. Candidate extraction, scope, registry, and fusion are unchanged. Experimental configurations require this runner. Representation identity is recorded separately from the semantic transport envelope's pinned model and scoring policy identity.

Arm A initialized the exact original nine English prototype descriptions in the same order. RU and KK were embedded later in separate nine-slot batches. Padded widths were **40, 55, and 59** for EN, RU and KK. The report records the ordered contents, dimensions and hashes. Different widths mean the translation effect and prototype tensor geometry are not isolated from one another.

A recorded **37 native raw batches**. B–E reused all 37 each, for **148 cache hits** and no extra raw embedding computations. Ordered windows, original scopes, normalized text and actual ordered embedding input were checked. Recomputed A reproduced all 37 embedding hashes and all decisions. Each language prototype cohort reproduced its vector hash. Optional phrase diagnostics use the frozen English representation across arms. Those requests depend on which proposals reach validation and are logged separately. They do not decide fusion eligibility.

Arm A matched the saved Stage 10.4.1 outcomes on all 45 fixtures and the saved Stage 10.4.2a candidate rankings, raw proposals and aggregate results. All four historical reports replayed 45 rows. The exposed frozen set has 45 fixtures, 506 assessable cells, 34 typed positives and SHA-256 `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. The JSON records the pinned model revision, runtime settings and hashes for all three artifacts. The production reference remains `d78617b7e9e45db17858286bdcd063fa59e4c36e`.

## Frozen development outcomes

Rules-v2 returned **24/0/10 TP/FP/FN, 82.8% F1**. Rules plus references returned **25/0/9, 84.7% F1**. Each control assessed 42 fixtures. The semantic arms assessed 39. Three source rejections and three insufficient inputs had **zero assessable cells**, so all 506 mask cells remain comparable. Unavailable outcomes are counted separately from predictions, and semantic abstentions are successful evaluations with no raw proposals. Operational failures were zero.

| Arm | Raw TP/FP/FN | Raw P / R / F1 (%) | Union TP/FP/FN | Union F1 | Fusion TP/FP/FN | Fusion F1 | Raw abstained / 45 |
| --- | --- | --- | --- | ---: | --- | ---: | ---: |
| A | 10/1/24 | 90.9 / 29.4 / 44.4 | 27/1/7 | 87.1% | 24/0/10 | 82.8% | 29 |
| B | 19/3/15 | 86.4 / 55.9 / 67.9 | 28/3/6 | 86.2% | 24/0/10 | 82.8% | 20 |
| C | 13/1/21 | 92.9 / 38.2 / 54.2 | 28/1/6 | 88.9% | 24/0/10 | 82.8% | 27 |
| D | 19/1/15 | 95.0 / 55.9 / 70.4 | 29/1/5 | 90.6% | 24/0/10 | 82.8% | 22 |
| E | 8/0/26 | 100 / 23.5 / 38.1 | 26/0/8 | 86.7% | 24/0/10 | 82.8% | 31 |

| Raw endpoint, TP/FP/FN | A | B | C | D | E |
| --- | --- | --- | --- | --- | --- |
| Direct | 5/1/19 | 11/3/13 | 7/1/17 | 11/1/13 | 4/0/20 |
| Precautionary | 5/0/5 | 8/0/2 | 6/0/4 | 8/0/2 | 4/0/6 |
| Ambiguous, secondary | 2/0/1 | 3/1/0 | 1/0/2 | 2/0/1 | 2/0/1 |
| Milk | 0/1/10 | 2/2/8 | 4/1/6 | 3/1/7 | 0/0/10 |
| Soy | 3/0/2 | 5/0/0 | 2/0/3 | 4/0/1 | 4/0/1 |
| Egg | 3/0/4 | 6/0/1 | 3/0/4 | 6/0/1 | 3/0/4 |
| Gluten cereals | 3/0/2 | 4/1/1 | 3/0/2 | 4/0/1 | 0/0/5 |
| Peanut | 1/0/6 | 2/0/5 | 1/0/6 | 2/0/5 | 1/0/6 |

Raw exact finding recovery was **12, 22, 13, 21, and 10 of 37**, respectively. All emitted raw slices validated, with denominators 24, 41, 26, 36, and 16. A valid slice can still support an incorrect association. The machine-readable report includes full precision, recall, F1, case and mask counts for each category, language, statement, and channel, plus original scores, evidence, paired changes and fusion reasons.

| Raw F1, with proposal count in parentheses | A | B | C | D | E |
| --- | ---: | ---: | ---: | ---: | ---: |
| English | 77.8% (14) | 77.8% (14) | 77.8% (14) | 77.8% (14) | 46.2% (6) |
| Russian | 0.0% (0) | 81.8% (14) | 0.0% (0) | 90.0% (11) | 30.8% (2) |
| Kazakh | 18.2% (3) | 18.2% (3) | 57.1% (4) | 18.2% (1) | 18.2% (2) |
| Mixed | 80.0% (2) | 80.0% (2) | 80.0% (2) | 80.0% (2) | 80.0% (2) |

## Paired gains, losses and attribution

The paired denominator is 39 fixtures and 506 assessable cells. Each cell below shows TP gained/lost, then FP added/removed, relative to A.

| Arm | Raw | Union | Fusion | Supported semantic proposals after fusion |
| --- | --- | --- | --- | ---: |
| B | 9/0, 2/0 | 1/0, 2/0 | 0/0, 0/0 | 5 |
| C | 4/1, 0/0 | 1/0, 0/0 | 0/0, 0/0 | 5 |
| D | 10/1, 0/0 | 2/0, 0/0 | 0/0, 0/0 | 5 |
| E | 2/4, 0/1 | 0/1, 0/1 | 0/0, 0/0 | 2 |

- **Russian.** The soy anchor on ru-01 rose from 0.818853 in A to 0.856855 in B/D. B recovered nine Russian positives but also proposed direct milk and gluten cereal on ru-03, the Russian coconut-milk fixture. D retained nine raw Russian positives while avoiding both new false positives. Fusion rejected the B milk candidate by the plant-source constraint and withheld the cereal claim for missing positive support. The OCR-corrupted milk span on ru-08 was a new correct union cell in B and D, and remained outside fusion.
- **Kazakh.** On kk-01, A and C both scored milk at 0.873112. Localized confounders increased the lead from 0.019262 to 0.049582 and admitted the anchor. With both sets localized in D, the milk score was 0.841438 and the lead was 0.017909. C recovered four milk cells but lost the prior soy cell on kk-12. C and D each supplied a new milk union cell on kk-02. The reference policy withheld these Kazakh additions.
- **Centroids.** Across 169 inferred candidates in each arm, score floor failures fell from **135 in A to 14 in E**, while confounder failures rose from **145 to 157**. E removed the baseline English coconut-milk false positive, lost four English raw positives, and added two Russian positives already covered by rules. Score distributions shifted under the same selector.
- **Scope and grounding.** Mixed-language egg and soy warning proposals remained raw recoveries and were withheld on unresolved native scope. Negated anchors remained excluded before ranking, and ambiguous scopes remained a secondary endpoint. No arm changed the fused typed cells. The reference-only control retained its distinct whey cell. None of its gain is credited to NLP. Cosine scores are ranking quantities, with no clinical or probability interpretation.

## Reproduction and limitations

The JSON format is `multilingual-representation-experiment-v1`. It contains model and input identities, full manifests, candidate ranks and evidence, paired changes and unavailable outcomes. From `backend/api` with the existing local installation:

```powershell
$repTemp = [IO.Path]::GetTempPath()
$runtime = Join-Path $repTemp 'TazaScan-TAZA-15-e5-runtime'
$artifacts = Join-Path $repTemp 'TazaScan-TAZA-15-e5-761b726'
$output = Join-Path $repTemp 'TazaScan-TAZA-16-representations.json'
node --import tsx research/allergen-nlp/representations/cli.ts --artifact-dir $artifacts --runtime-dir $runtime --history-dir $runtime --comparative-report (Join-Path $repTemp 'TazaScan-TAZA-16-comparative.json') --diagnostic-report (Join-Path $repTemp 'TazaScan-TAZA-16-multilingual-diagnostics.json') --development-input research/allergen-nlp/diagnostics/development-smoke.json |
  Set-Content -Encoding utf8 -LiteralPath $output
if ($LASTEXITCODE) { throw 'Representation experiment failed' }
```

The four separate synthetic smoke records yielded raw F1 of **50%, 50%, 80%, 50%, and 0%** in A–E. They were not pooled with the frozen fixtures. For later evaluation, replace the optional development argument with a file conforming to `multilingual-development-input-v1` and retain its review, provenance, family, evidence, mask and exposure fields. Keep private files and generated reports outside Git. No human-reviewed development set was supplied, and no private or holdout records were accessed. The observed false-positive counts do not establish a safe operating point.

Verification passed 212 targeted tests across 14 files and 1,266 backend tests across 74 files with `npm test -- --maxWorkers=2`. Both research and backend type checks and lint commands passed. The initial targeted run found a test that executed the invalid-arm call before passing it to the exception assertion. The test now passes a function to the assertion. No ranking behavior changed. The final native report verified identical per-fixture raw submissions for all arms, byte-for-byte historical replay files, unchanged artifact hashes, and Arm A parity against both saved checkpoints. Git whitespace and the frozen production diff passed.

For Stage 10.4.2c, first review Russian and Kazakh wording with language-competent food terminology reviewers and repeat B/C/D on a family-separated development set with predeclared adverse cases. Retest the Russian plant-substitute and neighboring-ingredient errors and the Kazakh confounder-only trade-off. Then isolate prototype width and padding in a separate diagnostic. Evaluate new grounded relationships separately from ranking, keeping the deterministic reference-only control. The small exposed set cannot establish causal language effects, statistical superiority or independent effectiveness.
