# TAZA-16 Stage 10.4.2c · Controlled context-aware ingredient representations

## Protocol declared before inference

Cross each of the Stage 10.4.2b prototype profiles A (original English), B (localized categories), C (localized confounders) and D (both localized) with all four input contexts below. This is a fixed sixteen-arm matrix. The centroid arm is outside this experiment. Profiles are never selected per language based on benchmark outcomes. The profile's existing source-hint routing applies and the original English control is mandatory. The question is whether original local context helps separate ingredient identity from related terms and confounders without introducing new errors. A decline in recall or an increase in false positives is a possible result.

| Context | Embedding input and decision |
| --- | --- |
| A | Existing normalized anchor |
| B | Verified containing ingredient leaf, using the original anchor when unavailable |
| C | Normalized anchor, a period and space, then the verified leaf. Keep the anchor when the leaf is identical or the constructed input exceeds 180 UTF-16 units. |
| D | Separate A and B passes. Average each category and confounder cosine with equal weights, then apply the existing floor and margins once to the averaged vectors of scores. |

Use only the existing mapped ingredient leaf, from the same source field and array index and containing the complete anchor. Original offsets, quotations, scope and warning qualifiers never change. An unavailable or invalid leaf falls back to the anchor. Do not concatenate a whole ingredient list, a sibling clause, an independent warning or a parent compound name. Keep negated or unclear candidates outside semantic eligibility. Preserve ambiguity. The average in D creates a different score representation without a maximum-over-views bonus. No weight, margin, or threshold is tuned here.

Run on the frozen exposed 45 fixtures and keep the established synthetic smoke file and any separately identified adversarial synthetic inputs outside those scores. A separately supplied reviewed-development file must pass the existing provenance, family, review, exposure, mask and evidence contract. No genuinely reviewed dataset was supplied at setup. Repository inspection found the tracked synthetic smoke data, and no private or holdout workspace was inspected. The Russian and Kazakh descriptions remain unreviewed. Final configuration selection is out of scope.

Prepare the original English prototypes first, with their exact historical batch. Use each localized prototype bank unchanged across the four contexts. Freeze original candidate submissions. Record each unique ordered anchor, leaf and combined batch with its worker mask/width and vector hash. Within each fixture, reuse vectors only for identical ordered inference texts. For each input-view manifest, repeat native batches independently of the scored results. Optional proposal-driven phrase diagnostics remain English and do not decide fusion eligibility.

Run a separate prototype geometry diagnostic with the same nine original English texts and their fixed order at natural width and forced widths 55 and 59. Repeat the three inputs and check active masks and embedding hashes. Use a diagnostic-only width option and never feed the geometry outputs into baseline or experimental prototype banks. As an additional bounded input check, take the first anchor and leaf batch pair with equal row counts and different ordered texts. Compare their native and common-width vectors. The geometry diagnostic varies width while holding active token encodings and row order fixed within each input. It does not identify a numerical mechanism or make unequal original and context texts semantically equivalent.

This study reuses [the diagnostic protocol](../diagnostics/MULTILINGUAL.md), [the prototype study](../representations/REPRESENTATIONS.md), [the comparative scorer](../hybrid/COMPARATIVE.md), and [the existing fusion policy](../hybrid/FUSION.md). Results remain exploratory.

## Boundaries and evidence

The research caller uses the existing candidate enumerator to recover the leaf mapping from the same immutable ingredient snapshot. Both spans must round-trip to their exact UTF-16 source slices. The enclosing candidate must have the same statement scope and, for a precautionary candidate, the same verified qualifier. A recognized conjunction, list separator, embedded statement cue or sentence break prevents expansion, including inside parentheses. Decimal periods can remain inside a leaf. Negation and unresolved scope remain subject to the existing engine's eligibility checks. The original candidate remains the source of proposal evidence, including in the combined view. A constructed query such as `milk. coconut milk` only goes into the embedder. The report stores the original anchor, contextual source span when present, fallback reason, and the text of both derived views.

The experiment uses the same bounded E5 adapter, source selection, fixed score floor of 0.82, category and confounder margins of 0.025, statement parsing, and fusion across arms. Context D applies the gates to each candidate's averaged category and confounder score vectors. The runtime continues to emit its historical native method identifiers for compatibility with the fusion checks. The experiment's context and prototype hashes identify the actual arm in the research report. Score differences are cosine ranking differences. Repeated proposals from different anchors can point to one typed cell.

Roman and Cyrillic strings in the same disclosure retain the existing source-hint routing, including the English prototype fallback for a mixed or missing hint. No gold labels or fixture language tags select prototypes. Reporting groups use fixture language metadata. [The terminology checklist](TERMINOLOGY-REVIEW.md) reproduces the exact unreviewed Russian and Kazakh strings for language and ingredient-labeling review.

## Baseline and geometry results

The fixture hash is `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. The 45 fixtures contain 506 assessed cells and 34 positive typed cells. The anchor plus English control matched all 45 Stage 10.4.1 decisions and the Stage 10.4.2a raw proposals, ranks and aggregate. The four original anchor profiles reproduced their Stage 10.4.2b decisions. All four historical reports replayed 45 rows each. The frozen rules-v2 source also matched `d78617b7e9e45db17858286bdcd063fa59e4c36e`.

The nine fixed English prototype rows had identical active tokenizer encodings and embedding hashes at padded widths 40, 55 and 59. Both executions at each width matched, and the maximum absolute coordinate difference from width 40 was zero. Width 40 also reproduced the original English initialization hash. No recorded native anchor and changed-leaf batch pair met the equal-row diagnostic criteria. An explicitly supplemental four-row comparison aligned candidates on `en-01` without native text deduplication. Both input views used natural and common width 9 and repeated exactly. That comparison provides little evidence about padding in the changed input paths. The controlled prototype result applies only to this fixed collection of English rows and these widths. It does not isolate language translation effects or explain the earlier batch sensitivity.

The main run recorded 37 batches per input view and repeated all 111 batches. There were 34 identical-text aliases across views, so 77 physical batches established the 111 records. There were 629 compatible reuse requests across the matrix, no ordered-request or vector hash mismatches, and no repeated-decision changes. English, Russian and Kazakh prototype hashes repeated exactly. There were 113 separate proposal-dependent phrase requests. Among 169 eligible candidates, 55 had a distinct verified leaf and 114 used the anchor fallback for identical leaves (86), unsafe boundaries (23) or missing leaves (5). Context A uses the anchor by design. No contextual arm changed the eligible candidate list.

## Controlled comparative results

Each cell in the raw and union count columns gives TP/FP/FN. The main typed endpoint covers direct and precautionary cells. Ambiguous cells are reported separately. Each arm had 506 usable assessed cells, with zero unavailable assessed cells. Raw and union paired comparisons included 39 fixtures. The other six had no semantic input and contributed zero assessed cells. No frozen arm recorded an operational failure. The abstention column uses all 45 fixtures as denominator. All emitted mentions and qualifiers exactly matched their source slices across the frozen channels. The exact column measures full masked mention, category, statement and qualifier agreement against 37 expected evidence findings.

| Arm | Raw counts | Precision % | Recall % | Raw F1 % | Union counts | Union F1 % | Raw abstained | Raw exact |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AA | 10/1/24 | 90.9 | 29.4 | 44.4 | 27/1/7 | 87.1 | 29 | 12/37 |
| AB | 19/3/15 | 86.4 | 55.9 | 67.9 | 28/3/6 | 86.2 | 20 | 22/37 |
| AC | 13/1/21 | 92.9 | 38.2 | 54.2 | 28/1/6 | 88.9 | 27 | 13/37 |
| AD | 19/1/15 | 95.0 | 55.9 | 70.4 | 29/1/5 | 90.6 | 22 | 21/37 |
| BA | 11/0/23 | 100.0 | 32.4 | 48.9 | 27/0/7 | 88.5 | 29 | 13/37 |
| BB | 20/0/14 | 100.0 | 58.8 | 74.1 | 28/0/6 | 90.3 | 21 | 23/37 |
| BC | 13/0/21 | 100.0 | 38.2 | 55.3 | 27/0/7 | 88.5 | 28 | 14/37 |
| BD | 19/0/15 | 100.0 | 55.9 | 71.7 | 29/0/5 | 92.1 | 23 | 21/37 |
| CA | 10/0/24 | 100.0 | 29.4 | 45.5 | 27/0/7 | 88.5 | 30 | 12/37 |
| CB | 20/1/14 | 95.2 | 58.8 | 72.7 | 28/1/6 | 88.9 | 20 | 23/37 |
| CC | 13/0/21 | 100.0 | 38.2 | 55.3 | 27/0/7 | 88.5 | 28 | 14/37 |
| CD | 21/0/13 | 100.0 | 61.8 | 76.4 | 29/0/5 | 92.1 | 21 | 22/37 |
| DA | 11/0/23 | 100.0 | 32.4 | 48.9 | 27/0/7 | 88.5 | 29 | 13/37 |
| DB | 20/1/14 | 95.2 | 58.8 | 72.7 | 28/1/6 | 88.9 | 20 | 23/37 |
| DC | 14/0/20 | 100.0 | 41.2 | 58.3 | 28/0/6 | 90.3 | 27 | 14/37 |
| DD | 20/0/14 | 100.0 | 58.8 | 74.1 | 29/0/5 | 92.1 | 22 | 22/37 |

The table below gives raw F1 by language, followed by raw TP/FP/FN per statement type. Full per-category, per-language and per-statement precision, recall, evidence, ranking gates and failure counts for each channel are in the JSON report. The main controls had 82.8% F1 for rules-v2 (24/0/10) and 84.7% for rules plus deterministic references (25/0/9). Evidence fusion stayed at 82.8% (24/0/10) for all 16 arms and recovered zero uniquely correct typed cells beyond deterministic references. The context arms produced six supported existing-occurrence decisions versus five in the anchor arms. The extra decision did not add a finding. Grounding and ambiguous statement scope still blocked semantic proposals. The unrestricted union is an exploratory projection.

| Arm | EN % | RU % | KK % | Mixed % | Direct | Precautionary | Ambiguous |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AA | 77.8 | 0.0 | 18.2 | 80.0 | 5/1/19 | 5/0/5 | 2/0/1 |
| AB | 77.8 | 81.8 | 18.2 | 80.0 | 11/3/13 | 8/0/2 | 3/1/0 |
| AC | 77.8 | 0.0 | 57.1 | 80.0 | 7/1/17 | 6/0/4 | 1/0/2 |
| AD | 77.8 | 90.0 | 18.2 | 80.0 | 11/1/13 | 8/0/2 | 2/0/1 |
| BA | 88.9 | 0.0 | 18.2 | 80.0 | 6/0/18 | 5/0/5 | 2/0/1 |
| BB | 88.9 | 90.0 | 18.2 | 80.0 | 12/0/12 | 8/0/2 | 3/1/0 |
| BC | 88.9 | 0.0 | 46.2 | 80.0 | 7/0/17 | 6/0/4 | 1/0/2 |
| BD | 88.9 | 84.2 | 18.2 | 80.0 | 11/0/13 | 8/0/2 | 2/0/1 |
| CA | 88.9 | 0.0 | 0.0 | 80.0 | 5/0/19 | 5/0/5 | 2/0/1 |
| CB | 88.9 | 85.7 | 18.2 | 80.0 | 12/1/12 | 8/0/2 | 3/1/0 |
| CC | 88.9 | 0.0 | 46.2 | 80.0 | 7/0/17 | 6/0/4 | 1/0/2 |
| CD | 88.9 | 90.0 | 33.3 | 80.0 | 13/0/11 | 8/0/2 | 2/0/1 |
| DA | 88.9 | 0.0 | 18.2 | 80.0 | 6/0/18 | 5/0/5 | 2/0/1 |
| DB | 88.9 | 85.7 | 18.2 | 80.0 | 12/1/12 | 8/0/2 | 3/1/0 |
| DC | 88.9 | 0.0 | 57.1 | 80.0 | 8/0/16 | 6/0/4 | 1/0/2 |
| DD | 88.9 | 90.0 | 18.2 | 80.0 | 12/0/12 | 8/0/2 | 2/0/1 |

## Paired changes and false positives

The JSON compares every context with the anchor using the same prototype profile. Counts in each column below order newly recovered TP, lost TP, added FP, and removed FP. All fusion pairs had zero changes on these four typed-cell measures. Proposal-level category, confounder and margin shifts remain available even when the typed cell is unchanged. Gate counts can overlap because one candidate can fail more than one test.

| Context and profile | Raw | Unrestricted union |
| --- | --- | --- |
| BA | 1/0/0/1 | 0/0/0/1 |
| BB | 1/0/0/3 | 0/0/0/3 |
| BC | 1/1/0/1 | 0/1/0/1 |
| BD | 1/1/0/1 | 0/0/0/1 |
| CA | 1/1/0/1 | 0/0/0/1 |
| CB | 1/0/0/2 | 0/0/0/2 |
| CC | 1/1/0/1 | 0/1/0/1 |
| CD | 2/0/0/1 | 0/0/0/1 |
| DA | 1/0/0/1 | 0/0/0/1 |
| DB | 1/0/0/2 | 0/0/0/2 |
| DC | 1/0/0/1 | 0/0/0/1 |
| DD | 1/0/0/1 | 0/0/0/1 |

All three context strategies recovered direct milk on `en-01` and removed the coconut-milk false positive on `en-03`. The best raw arm on this set, CD, also recovered direct soy on `kk-12`. Both recovered cells were already in the same-profile anchor union. The Kazakh soy cell was lost in CA, and direct milk was lost on `kk-02` in BC and CC and on `ru-14` in BD. BB removed two Russian false positives on `ru-03`. CB and DB removed the cereal false positive and retained the milk false positive. The ambiguous false positive persisted for profile B throughout. Across the frozen matrix no contextual arm added a new typed false positive relative to its own anchor control. That observation describes these masks and examples only.

Under the fully localized profile, adding the coconut leaf changed the `milk` anchor's top score from 0.880347 to 0.861605 and its confounder margin from 0.026335 to −0.016195. The category remained the winner among the five positive categories, but the confounder gate rejected it. On `kk-12` the `соя` anchor's top score rose from 0.836913 to 0.845389 and the confounder margin from 0.018239 to 0.027472, clearing the 0.025 gate. CD recorded 88 score-floor, 111 category-margin and 130 confounder-gate failures across candidates. These gate changes show how the scores affected decisions without identifying the model's internal reasoning.

## Separate adversarial observations

| Example | Observable result |
| --- | --- |
| English coconut milk, roasted oats and a separate soy-lecithin warning | Context views suppressed the anchor milk and oats proposals. The soy proposals kept their original precautionary qualifier. The source spans kept the oats and warning outside the coconut leaf. |
| English pea-based milk alternative, eggplant and generic vegetable protein | Context removed the milk proposal. The anchor, leaf and averaged English views still proposed egg on `eggplant`. The combined view abstained on that input. |
| English nested whey isolate | The anchor selected milk on `whey protein`. Every contextual arm abstained on this separate input. The parent coating phrase remained ineligible for raw ranking. |
| Russian negation, coconut milk, dairy whey and soy lecithin | The negated clause stayed excluded. The English-only anchor abstained. Localized categories produced dairy and soy proposals. Some Russian localized configurations still proposed milk on the coconut leaf's anchor. |
| Russian vegetable protein and a separate egg warning | The generic protein did not acquire the warning's category. Localized categories proposed precautionary egg with the original qualifier. |
| Kazakh OCR-corrupted milk text and a soy warning | The damaged milk token was unrecovered in every arm. Soy warning proposals were profile-dependent and remained precautionary where emitted. |
| Kazakh coconut milk and dried milk | Localized confounders with anchor input proposed milk for both. Averaging with the same profile retained the dried-milk proposal and removed the coconut one. |
| Mixed ingredient list with a separate egg warning | Leaf-only input suppressed the soy-lecithin proposal while preserving precautionary egg. Combined and averaged views retained direct soy and precautionary egg. The negation stayed excluded. |

These authored checks had no positive or negative evaluation masks. Checking leaf boundaries prevents known sibling text from being attached. Unrecognized separators, ambiguous names and mixed-language scope remain limitations of the parser and the model. A valid source quote does not confirm the category interpretation.

## Limits and Stage 10.4.2d

The fixture set was exposed during earlier engineering. The matrix is small and the language groups contain different observations. It supports a development comparison with no independent effectiveness claim. The added views change both the text and the deduplicated batch composition. The English prototype padding result leaves broader numerical effects unresolved. The initial experiment and verification used Node 24.11.1 and CPU inference on the Intel Core i5-13420H. Local Chrome and PostgreSQL processes were present. The JSON timings include cache reuse and optional phrase diagnostics and are unsuitable for deployment latency claims.

For Stage 10.4.2d, obtain language-competent terminology review and genuine reviewed development records before selecting a configuration. Predeclare comparisons that track exact evidence, typed positive recovery, false-positive changes and the deterministic reference baseline separately. Include context cases that lose whey evidence, mixtures with regional wording, and corrupted ingredient text. Test a wider range of controlled prototype and candidate batch geometries if drawing numerical conclusions. A future grounding change would need its own preregistered comparison and should keep the independent holdout outside development. No configuration is selected here.

## Reproduction

Run from `backend/api` with the previously provisioned E5 artifact and runtime directories. The pinned revision is `761b726dd34fb83930e26aab4e9ac3899aa1fa78`. The worker verifies SHA-256 and byte lengths for the ONNX model and both tokenizer files and checks the installed runtime versions against the existing pins. CPU inference uses four threads and the existing 16-row batch cap. This experiment uses a separate worker for the geometry diagnostic. It reopens the pinned runtime for each separate development-data run.

```powershell
$contextTemp = $env:TEMP
$contextArtifacts = Join-Path $contextTemp 'TazaScan-TAZA-15-e5-761b726'
$contextRuntime = Join-Path $contextTemp 'TazaScan-TAZA-15-e5-runtime'
node --import tsx research/allergen-nlp/contexts/cli.ts --artifact-dir $contextArtifacts --runtime-dir $contextRuntime --history-dir $contextRuntime --comparative-report (Join-Path $contextTemp 'TazaScan-TAZA-16-comparative.json') --diagnostic-report (Join-Path $contextTemp 'TazaScan-TAZA-16-multilingual-diagnostics.json') --representation-report (Join-Path $contextTemp 'TazaScan-TAZA-16-representations.json') --output (Join-Path $contextTemp 'TazaScan-TAZA-16-contexts-review.json')
```

Use an unused output filename outside Git. The command writes `controlled-context-representations-v1` JSON with the revision and dirty flag, dataset and artifact hashes, adapter and policy identities, ordered texts and batch hashes, candidate traces, complete scores, paired differences and geometry observations. The first letter of each arm is the input context, the second is the prototype profile. `frozen.arms` holds the main results. `adversarial` holds the eight new authored inputs with empty scoring masks. `development` is separate and remains null when no input is supplied. To run on approved reviewed examples later, append `--development-input $approvedDevelopmentFile` where the file is a private `multilingual-development-input-v1` file. The parser checks required source and family identities, provenance type, review and exposure state, unique IDs and masked exact evidence. It validates declared metadata and cannot independently certify who reviewed a record.

From the same directory, run `npm run test:nlp-benchmark -- --maxWorkers=2`, `npm test -- --maxWorkers=2`, `npm run typecheck:nlp-benchmark`, `npm run typecheck`, `npm run lint:nlp-benchmark` and `npm run lint`. The reproduction command also replays the historical lexical and three E5 result files and compares fresh decisions against the three saved checkpoints. Run `git diff --check` for tracked files and review each untracked file with `git diff --no-index --check -- NUL <file>` on Windows.

The verification run passed 226 targeted tests across 15 files and 1,280 standard backend tests across 75 files, including 14 new model-free checks. Research and backend type checking and lint passed. The final machine-readable report had SHA-256 `f5d7204ff50c06631f414a286bca8b520e20f55d7c452a8e90e47e908b4e1ff2`. Its timings and file hash are specific to that run. The preliminary and final runs reproduced the complete aggregate scores and paired results.

The pre-commit review found that sentence punctuation inside brackets could widen a contextual leaf across an independent statement. The revised guard checks the original and normalized leaf for a nondecimal period or line break, with a regression covering a nested statement and a decimal quantity. All 227 targeted and 1,281 standard backend tests passed after the change, including 15 new model-free checks overall. A fresh native run reproduced the aggregate and paired results, baseline checkpoints, availability counts, and geometry findings. The pre-commit JSON has SHA-256 `ae4d07fbdf50cd63711ca1d7ead65c2036fc613c56552ae7b45e4693a531e5a2`.
