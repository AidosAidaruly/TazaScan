# NLP Model Selection for Hybrid Food Ingredient Analysis

*Development of a Mobile Application for Potential Allergen Detection Based on Hybrid Food Ingredient Analysis*

**Research record · TAZA-15, Stage 9.4.1.** This chapter consolidates the completed engineering investigations through the Stage 9.4 merge at `6e262429eabf10034615902b0ac8f94a32657b58`. It reports published repository measurements and identifies one supplementary result from the archived MiniLM run. The independent scientific evaluation and production integration decisions remain open.

## 1. Research Background and Motivation

The TazaScan diploma project investigates potential allergen detection from packaged-food ingredient declarations. Its original design seeks to combine deterministic analysis with NLP and to compare the resulting method with a rule-based baseline using precision, recall, and F1. The application must preserve understandable textual evidence. The original report records integration and independent evaluation as project objectives. [Pre-defense 1 report](pre-defense-1/TazaScan_PreDefense1_Report.docx) · [Allergen domain design](allergen-domain-design.md)

The production dictionary covers common ingredient and warning expressions in English, Russian, and Kazakh. Stable rules provide reproducible matches and explicit handling of negation, alternatives, source conflicts, and some precautionary constructions. Coverage still depends on the vocabulary and syntax known to the engine. Synonyms, inflected forms, compounds, unfamiliar derivative names, and OCR corruption can prevent a match. The same script can encode more than one language, and a stored language hint can describe only part of a mixed declaration. Source names such as milk may also occur in descriptions of substitutes. A description such as an emulsifier of unspecified origin supplies insufficient information to infer a unique source.

A direct composition statement and a warning such as “may contain” express different relationships to the named ingredient. A method that recognizes the category but misses the scope changes the meaning of the result. Semantic methods can suggest associations beyond literal matches, including some derivatives, but may confuse related sources, neighboring ingredients, and substitutes. A hybrid design can use semantic proposals for additional coverage while preserving deterministic scope, original evidence, conflict handling, and abstention. The target is textual evidence of potential allergens in the available disclosure. Neither a source association nor the absence of a finding establishes clinical safety. [Production rules and evidence contracts](allergen-domain-design.md#rule-based-demonstration-baseline) · [Evaluation methodology](allergen-evaluation-methodology.md)

## 2. Research Questions

1. Which supported ingredient-source associations can a semantic method recover that the frozen production baseline misses, and how often do such proposals merely reclassify existing ambiguous evidence?
2. What precision and recall trade-offs arise from different selection policies and from adding semantic proposals to deterministic findings?
3. How does performance vary across English, Russian, Kazakh, and mixed-language declarations, including unfamiliar derivatives, warnings, and competing sources?
4. Can a semantic proposal be linked to the correct original ingredient, source field, offsets, and statement scope? Which errors survive exact quotation checks?
5. What latency, memory, model storage, and runtime reliability constraints affect local evaluation and a future backend deployment?
6. Which hybrid decision strategies can add useful findings without unacceptable false confirmations, and when should a system abstain or retain a review state?

The studies below provide evidence for engineering decisions on the tested configurations. The primary scientific question remains a paired test of typed micro-F1 on independently annotated data. Its target effect and acceptable precision loss require prior agreement. [Evaluation methodology](allergen-evaluation-methodology.md#inputs-and-comparison)

## 3. Candidate Model Selection

The investigation sampled three computational approaches. An embedding encoder was selected for efficient ranking against reusable food-source descriptions. Two natural language inference (NLI) classifiers tested whether explicit source hypotheses could improve interpretation of the same anchors. A local generative model tested whether constrained category selection and explicit abstention could work without a remote service.

**Table 1. Model provenance and reasons for inclusion.** The license column records declarations in the cited model repositories. Runtime and conversion notices require separate review before redistribution.

| Candidate | Approach and reason for inclusion | Upstream checkpoint and tested export | Recorded license |
| --- | --- | --- | --- |
| multilingual E5 Small | Multilingual embedding encoder with 384-dimensional vectors. Reusable description embeddings and a single candidate encoding support a low-cost CPU comparison. | [intfloat/multilingual-e5-small at `614241f622f53c4eeff9890bdc4f31cfecc418b3`](https://huggingface.co/intfloat/multilingual-e5-small/tree/614241f622f53c4eeff9890bdc4f31cfecc418b3) and [Xenova ONNX at `761b726dd34fb83930e26aab4e9ac3899aa1fa78`](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78) | MIT upstream. The conversion identified the source checkpoint without a separate license declaration in the reviewed metadata. |
| multilingual mDeBERTa-v3 | DeBERTa-v3 multilingual NLI classifier. Premise–hypothesis scoring permits explicit tests of identity, derivation, local context, and hypothesis wording. | [Microsoft mDeBERTa-v3 base model card](https://huggingface.co/microsoft/mdeberta-v3-base) and [MoritzLaurer/mDeBERTa-v3-base-mnli-xnli at `8adb042d524ecd5c26d3e3ba0e3fbcf7e2d0864c`](https://huggingface.co/MoritzLaurer/mDeBERTa-v3-base-mnli-xnli/commit/8adb042d524ecd5c26d3e3ba0e3fbcf7e2d0864c), including the owner's quantized and unquantized graphs | MIT on the evaluated checkpoint card. |
| multilingual MiniLMv2 | Six-layer, 384-hidden-dimension XLM-R sequence classifier distilled from XLM-R Large. It tests a smaller NLI alternative and export stability. | [Owner FP32 at `0a71e92a985b6e1ad1828cf67ce9c459639c1dca`](https://huggingface.co/MoritzLaurer/multilingual-MiniLMv2-L6-mnli-xnli/tree/0a71e92a985b6e1ad1828cf67ce9c459639c1dca) and [community INT8 at `ca5daf3d11b6c4b3143b1f4602a2edfb64c3ad7e`](https://huggingface.co/onnx-community/multilingual-MiniLMv2-L6-mnli-xnli-ONNX/tree/ca5daf3d11b6c4b3143b1f4602a2edfb64c3ad7e) | MIT owner checkpoint. The reviewed community export metadata identified the base checkpoint without a separate license declaration. |
| Qwen3-1.7B | Dense causal language model with 1.7 billion parameters and 28 layers. It tests local grammar-constrained generation, including explicit `null` on unresolved ingredients. | [Qwen/Qwen3-1.7B at `70d244cc86ccca08cf5af4e1e306ecf908b1ad5e`](https://huggingface.co/Qwen/Qwen3-1.7B/tree/70d244cc86ccca08cf5af4e1e306ecf908b1ad5e) and [ggml-org Q4_K_M GGUF at `daeb8e2d528a760970442092f6bf1e55c3b659eb`](https://huggingface.co/ggml-org/Qwen3-1.7B-GGUF/tree/daeb8e2d528a760970442092f6bf1e55c3b659eb) | Apache-2.0 on both model repositories. The recorded attribution does not establish byte-level conversion parity with the pinned upstream weights. |

The publications describe model families and training methods. The application-specific behavior and measurements come from the pinned exports and experimental protocols documented below. [Original publications and artifact references](#16-references-and-traceability)

## 4. Experimental Methodology

The frozen benchmark contains **45 fictional, AI-assisted fixtures and 506 assessable cells** for milk, soy, egg, gluten-containing cereals, and peanut. It covers direct and precautionary findings, separately assessed ambiguity, competing ingredient sources, incomplete warnings, negation, substitutions, nested lists, arrays, and controlled OCR corruption. The input and assessment masks have SHA-256 `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. [Frozen fixture definitions](../../backend/api/research/allergen-nlp/fixtures.ts) · [Benchmark documentation](../../backend/api/research/allergen-nlp/README.md#fixtures-and-measurements)

**Table 2. Benchmark support by language.** The cell totals include the separately scored ambiguous endpoint.

| Language stratum | Fixtures | Assessable cells |
| --- | ---: | ---: |
| English | 14 | 158 |
| Russian | 14 | 159 |
| Kazakh | 14 | 159 |
| Mixed | 3 | 30 |
| Total | 45 | 506 |

The NLP harness selects eligible stored text, normalizes it with a reversible offset map, and enumerates bounded phrases, nested fragments, and short word windows. It supplies stable candidate IDs, original anchors, and locally derived scope. A model may rank or select categories, while the harness rejects unknown IDs, invalid evidence, or incompatible scope. Warning qualifiers can be shared within a supported clause. The NLP harness does not infer a qualifier across separate array entries. The independent lexical control uses a separate small vocabulary with normalized exact matching in this same harness. Stage 9.4 invokes the genuine production detector separately on each unchanged fixture input. Expected labels and masks enter scoring only, after inference and experimental fusion. [Candidate generation](../../backend/api/research/allergen-nlp/candidates.ts) · [Scope implementation](../../backend/api/research/allergen-nlp/scope.ts) · [Model-selection policy](../../backend/api/research/allergen-nlp/model-selection-policy.md)

The primary-shaped synthetic endpoint pools unique assessable `(fixture, category, statement)` cells for direct and precautionary findings. Duplicate mentions of a cell count once. Ambiguous findings are scored separately. An unassessable cell is omitted from both positive and negative scoring. A wrong statement can yield a false positive and a false negative when both cells are assessable. Precision is `TP/(TP+FP)`, recall is `TP/(TP+FN)`, and F1 is `2TP/(2TP+FP+FN)`. A zero denominator makes that metric undefined. A configuration that never reaches the frozen benchmark has unavailable scores.

Exact finding recovery requires the correct category and statement plus the annotated original mention and qualifier where applicable. The denominator is 37 expected findings, including ambiguous findings. The shared candidate harness enumerated 37 expected mentions and 10 qualifiers in the reported E5 and NLI comparisons. Evidence integrity separately tests whether the emitted quote is the original UTF-16 slice at the recorded source field, array index where applicable, and start and end offsets. A correctly reconstructed quote can still express the wrong source or meaning. Semantic abstention, unavailable ingredient input, a usable case with empty findings, and operational failure remain distinguishable. An abstention or failed call leaves any otherwise expected, assessable positives unrecovered. [Scoring and evidence implementation](../../backend/api/research/allergen-nlp/benchmark.ts) · [Production assessment report](../../backend/api/research/allergen-nlp/model-selection-report.md#baseline-inputs-and-reproduction)

The frozen suite provided continuity across engineering experiments. The same synthetic cases were repeatedly inspected during development. The separate wording, export, and generative diagnostics have their own denominators. Independent generalization requires human-reviewed labels and a sealed holdout independent of development exposure. [Independent evaluation protocol](allergen-evaluation-methodology.md)

## 5. Experimental Environment

The measurements came from a Windows x64 development machine, build 26300, with an Intel Core i5-13420H and 12 logical processors. The Qwen preflight recorded 16,869,351,424 bytes of OS-visible RAM (approximately 15.7 GiB) and 3,922,030,592 bytes free at that observation. Free memory is a snapshot. The NVIDIA RTX 3050 Laptop GPU was used for a separate Qwen probe. It reported 6,144 MiB total VRAM, 6,002 MiB free at preflight, WDDM, driver 581.15, and driver-reported CUDA capability 13.0. The tested CUDA distribution was built for CUDA 12.4. [E5 CPU profile](../../backend/api/research/allergen-nlp/e5-feasibility.md#performance) · [Qwen artifacts and hardware](../../backend/api/research/allergen-nlp/qwen-feasibility.md#artifacts-and-hardware)

**Table 3. Recorded execution environments.**

| Workload | Software | Execution configuration |
| --- | --- | --- |
| E5 and both NLI model families | Node.js 24.11.1, npm 11.6.2 for the recorded isolated installation, `onnxruntime-node@1.24.3`, `@huggingface/tokenizers@0.1.3` | CPU provider, four intra-op threads, one inter-op thread, isolated native inference child. The NLI tokenizer comparisons used the Rust-backed Hugging Face Python `tokenizers==0.22.2` reference. |
| Qwen CPU | llama.cpp `1.1.1-dev`, build `13361`, commit `96ffc6887`, Windows x86-64 | Four generation and batch threads, one server slot, no GPU offload. |
| Qwen CUDA diagnostic | Same pinned llama.cpp build with Windows CUDA 12.4 backend and runtime libraries | Successful probe selected `CUDA0` and requested up to 99 offloaded layers. Actual offloaded layer count was unverified. |
| Stage 9.4 production bridge | Node.js 24.11.1 on Windows x64 | In-process detector calls from original fixture data. Timing excludes HTTP, database access, historical replay, and E5 worker startup. |

The ONNX profiles time warm adapter calls within fixtures after initialization, and the production profile times detector calls. The Qwen data time individual diagnostic requests that can contain one or several anchors. These units and workloads must remain distinct in comparisons. [ONNX Runtime Node.js binding](https://onnxruntime.ai/docs/get-started/with-javascript/node.html) · [Hugging Face Tokenizers documentation](https://huggingface.co/docs/tokenizers/index) · [llama.cpp release b13361](https://github.com/ggml-org/llama.cpp/releases/tag/b13361)

## 6. E5 Semantic Embedding Experiments

E5 encoded normalized candidate phrases and static English descriptions with the `query: ` prefix on both sides of the comparison. The worker mean-pooled unmasked token vectors and L2-normalized each 384-dimensional vector. It embedded five category descriptions and four confounders for plant alternatives, unspecified sources, other nuts and seeds, and generic foods. The adapter deduplicated phrases within a case and used batches of up to 16. Candidates beyond 512 tokens were rejected to avoid truncating evidence. Rankings used cosine similarity. The scores and thresholds are exploratory and uncalibrated. Scope and original evidence came from the shared harness. [E5 design and implementation](../../backend/api/research/allergen-nlp/e5-feasibility.md#inference-design-and-pre-run-policy) · [E5 adapter](../../backend/api/research/allergen-nlp/e5.ts)

**Table 4. Predeclared E5 rank-selection policies.** The category must strictly beat both its closest competing category and the best confounder. Table 9 records the typed outcome of each policy.

| Policy | Minimum cosine | Additional lead |
| --- | ---: | ---: |
| Initial | 0.82 | 0.025 |
| Zero additional margin | 0.82 | 0 |
| No absolute threshold | No separate floor | 0.025 |

Initial E5 recovered 11 of 34 typed positives, with eight in English, none in Russian, one in Kazakh, and two in mixed fixtures. Removing the additional margin increased the total to 17, including five in Kazakh, while adding a false positive. Removing the absolute floor recovered 13, including two in Russian, and also added a false positive relative to initial E5. The initial model recovered a milk cell from `whey protein` at 0.847. The full annotated `whey protein isolate` scored 0.818 and did not pass the floor. It correctly anchored Kazakh `соя лецитині` at 0.822. It also selected `milk` within `Coconut milk` while abstaining on the complete phrase. All three E5 policies and the production detector missed the same three controlled OCR cases. [E5 results and error analysis](../../backend/api/research/allergen-nlp/e5-feasibility.md#results) · [Production complementarity](../../backend/api/research/allergen-nlp/model-selection-report.md#e5-complementarity-with-production-rules-v2)

The initial run reached 18.60 ms warm p95 and a 606.7 MiB child peak using the pinned local CPU artifact. Both ablations used the same artifact. Stage 9.4 subsequently initialized the pinned runtime, verified the model files and package versions, and embedded the nine static descriptions. It reused the complete historical predictions for all three policies. The loader verified fixture hash, case order, adapter configuration and artifact metadata, then replayed saved proposals through the unchanged candidate, scope, evidence, and scoring logic. It performed no new fixture embedding inference. [E5 profile](../../backend/api/research/allergen-nlp/e5-feasibility.md#performance) · [Historical replay](../../backend/api/research/allergen-nlp/model-selection-history.ts)

## 7. mDeBERTa NLI Experiments

The initial mDeBERTa comparison evaluated five English source hypotheses per anchored ingredient. A used the original phrase in a named-ingredient premise. B added surrounding label text to that premise. Both required entailment of at least 0.70, a lead of at least 0.15 over the second category, and higher entailment than neutrality or contradiction. The JavaScript encoding matched a Rust-backed reference across 2,150 pairs. Both configurations abstained on all 42 usable cases. The remaining three cases had no input and there were zero operational failures. Their typed result was 0 TP, 0 FP, and 34 FN each. Precision and emitted-evidence validity were undefined. Context shifted some rankings toward an unrelated ingredient in the same clause. [Initial design and results](../../backend/api/research/allergen-nlp/mdeberta-feasibility.md)

The follow-up used 36 synthetic ingredient anchors, with 24 positives and 12 unresolved or negative cases, and three ordinary NLI controls. It compared the original disjunctive hypotheses with concise source wording, different premise wrappers, separate identity and derivation hypotheses, and hypotheses matched to English, Russian, or Kazakh. The atomic arm took the larger entailment of the identity and derivation heads. The exploratory policy used a 0.50 floor and 0.10 margin while retaining entailment dominance. The three ordinary controls retained their expected top labels in singleton inference. Anchored context shifted rankings towards buttermilk near fig purée and egg near Kazakh pear purée without producing accepted predictions in those examples. Lower thresholds admitted an unresolved soy-or-rapeseed anchor in two arms. [Hypothesis wording and diagnostic controls](../../backend/api/research/allergen-nlp/nli-hypothesis-diagnostics.md)

**Table 5. mDeBERTa wording diagnostics.** Correct top ranks refer to positive anchors. Decision counts are correct / wrong / abstained on all 36 anchors.

| Arm | Correct top rank / 24 | Original policy | Exploratory policy |
| --- | ---: | ---: | ---: |
| A-original disjunctive | 9 | 0 / 0 / 36 | 0 / 0 / 36 |
| B-label concise | 16 | 0 / 0 / 36 | 1 / 0 / 35 |
| B-raw phrase | 15 | 0 / 0 / 36 | 0 / 0 / 36 |
| B-declarative | 17 | 2 / 0 / 34 | 4 / 1 / 31 |
| B-anchored context | 10 | 0 / 0 / 36 | 0 / 0 / 36 |
| C-atomic | 19 | 3 / 0 / 33 | 7 / 0 / 29 |
| D-language-matched | 17 | 4 / 0 / 32 | 8 / 1 / 27 |

The predeclared selection rule advanced the atomic exploratory policy to a single frozen transfer. It recovered four typed cells at 19.5% F1, added no new true positives over the independent lexical control, and introduced three new false positives. Exact recovery was 4/37, with 11/11 valid original evidence spans, 34 case abstentions, and no operational failures. Quantized identical-row batching reproduced singleton outputs on the tested subset. Mixed batches changed rankings despite retaining the six tested policy decisions. The unquantized export differed substantially when given the same singleton inputs. The export comparison does not isolate quantization from other graph differences, and the mixed-batch comparison does not isolate padding from batch composition. The full benchmark was not run on the unquantized graph. The tested quantized formulation was deprioritized because it added no correct coverage over the lexical control while increasing cost and introducing errors. [Transfer results and profiling](../../backend/api/research/allergen-nlp/nli-hypothesis-diagnostics.md#one-frozen-benchmark-run) · [Batching and graph parity](../../backend/api/research/allergen-nlp/nli-hypothesis-diagnostics.md#batching-and-graph-parity)

## 8. MiniLM NLI Experiments

The experiment compared the owner's FP32 ONNX export with a separately produced community INT8 export. The JavaScript pair encoding matched 742/742 Rust-backed reference encodings. Native controls covered ordinary entailment, neutrality and contradiction, exact sentence identity, an explicit soybean source, and an explicit no-milk contrast. Owner FP32 passed all six and preserved all 186 top NLI labels, all 36 full category rankings, and policy decisions in the tested repeated-row and mixed padded batches. Community INT8 labeled the explicit no-milk contrast neutral and agreed with owner FP32 on only 14/186 singleton labels. Both exports used the same tokenization and verified label order. The graph-to-graph comparison does not identify quantization as the sole cause of the differences. [Native and graph checks](../../backend/api/research/allergen-nlp/minilm-feasibility.md#native-checks-and-graph-comparison)

The three wording arms compared concise source hypotheses, separate identity and derivation hypotheses, and language-matched hypotheses. The conservative policy required entailment of at least 0.82 and a lead of at least 0.20. The balanced policy used 0.64 and 0.14. Both required entailment dominance. Language-matched wording improved selection on the development cases while raising scores on some unresolved inputs. In a separate context stress check, a nearby egg changed the top category for the Kazakh pear-purée anchor, although the proposal still abstained. The predeclared gate selected owner FP32, language-matched conservative hypotheses, category-only premises, and batches of up to eight for a single frozen transfer. [MiniLM frozen configuration](../../backend/api/research/allergen-nlp/minilm-feasibility.md#frozen-transfer-configuration)

**Table 6. MiniLM development policy results.** Counts refer to the separate 36-anchor wording set. Precision here is selection precision.

| Arm and policy | Correct / wrong / abstained | Precision | Correct top rank / 24 | Correct selections EN / RU / KK |
| --- | ---: | ---: | ---: | ---: |
| Concise, conservative | 5 / 1 / 30 | 83.3% | 13 | 3 / 0 / 2 |
| Concise, balanced | 5 / 1 / 30 | 83.3% | 13 | 3 / 0 / 2 |
| Atomic, conservative | 5 / 1 / 30 | 83.3% | 16 | 3 / 0 / 2 |
| Atomic, balanced | 7 / 1 / 28 | 87.5% | 16 | 4 / 0 / 3 |
| Matched, conservative | 12 / 1 / 23 | 92.3% | 17 | 3 / 4 / 5 |
| Matched, balanced | 13 / 4 / 19 | 76.5% | 17 | 3 / 5 / 5 |

The transfer yielded 11 TP, 11 FP, and 23 FN, with exact recovery of 11/37, evidence integrity of 28/28, 26 abstentions, three no-input cases, and no operational failures. All 11 false-positive typed cells were in Russian. MiniLM contributed a direct Russian egg cell and a Kazakh peanut cell in an OCR-corrupted anchor that both comparison systems missed. The lexical union gained two correct cells and ten false positives and reduced F1 from 78.0% to 70.4%. The owner graph ran locally at 307.1 ms warm p95 with 1,106.5 MiB child peak RSS. Russian false positives, the weak union trade-off, and the failed INT8 control support deprioritizing this tested configuration. [Frozen transfer, complementarity, and profile](../../backend/api/research/allergen-nlp/minilm-feasibility.md#single-frozen-benchmark-run)

## 9. Qwen3 Generative NLP Experiments

The local llama.cpp server ran the pinned Q4_K_M GGUF. The prompt framed ingredient text as data and required a supplied candidate ID and one allowed category or JSON `null`. A grammar fixed the alias order, row count, and value syntax. The parser independently checked shapes, IDs, and termination. ChatML delimiter-like text was escaped and thinking was disabled in the prompt template. Greedy decoding and fixed configuration, verified artifacts, a pinned runtime, and repeat checks supported reproducibility. A forced timeout terminated the server and made it unavailable for subsequent requests. [Prompt, diagnostics, and reproduction](../../backend/api/research/allergen-nlp/qwen-feasibility.md#prompt-output-and-predeclared-diagnostics) · [Pinned llama.cpp server documentation](https://github.com/ggml-org/llama.cpp/blob/b13361/tools/server/README.md)

**Table 7. Qwen CPU semantic gate.** Both arms covered the same 44 separate diagnostic anchors, including 27 positives and 17 negative or unresolved anchors.

| Strategy | Valid requests | Correct positive | Wrong selected | Explicit abstentions | Selection precision | Guarded controls correct | Wrong-anchor selections |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Singleton | 44/44 | 23/27 | 21 | 0 | 52.3% | 1/6 | 4/4 |
| Groups of four | 11/11 | 22/27 | 22 | 0 | 50.0% | 1/6 | 4/4 |

**Table 8. Qwen diagnostic outcomes by language.** Counts are correct / wrong selections in the diagnostic matrix, separate from the frozen benchmark.

| Diagnostic language | Anchors | Singleton | Grouped |
| --- | ---: | ---: | ---: |
| English | 18 | 8 / 10 | 8 / 10 |
| Russian | 12 | 8 / 4 | 8 / 4 |
| Kazakh | 12 | 5 / 7 | 5 / 7 |
| Mixed | 2 | 2 / 0 | 1 / 1 |

Every negative or unresolved anchor received a category in both strategies. The model followed instruction-like ingredient strings in both modes, including a case where escaped markers remained inside the original message. A separate null-only grammar probe showed that strict JSON could encode abstention. When the tested policy offered `null` alongside categories, the model did not select it. The CPU repeat subset was byte-identical across 6/6 singleton response pairs and 2/2 grouped pairs. Repeatability therefore coexisted with systematic semantic errors. Neither strategy passed the predeclared semantic gate, so Qwen did not run on the frozen benchmark and has no frozen scores. [Diagnostic outcome and gate disposition](../../backend/api/research/allergen-nlp/qwen-feasibility.md#diagnostic-outcome)

The CUDA probe replayed a small subset of grouped diagnostic requests with 4/4 raw-response and 12/12 category-and-candidate-ID agreement against matching CPU repetitions. It reproduced the same instruction-text error. GPU initialization was 2.734 s excluding file checks, and warm diagnostic p95 was 756 ms over three requests. Two subsequent startup-only attempts to determine the offloaded layer count returned `invalid device: CUDA0`. The loader later listed no CUDA device. The actual layer count, the cause of the startup failures, and sustained CUDA reliability remain unverified. [CUDA profile](../../backend/api/research/allergen-nlp/qwen-feasibility.md#cuda-diagnostic-profile)

## 10. Comparative Results

**Table 9. Frozen synthetic typed results across historical configurations.** All numerical rows refer to the common 45 fixtures and 506 assessable cells. `Undefined` indicates a zero metric denominator. `Unavailable` indicates absence of a frozen run. Unions are exploratory comparisons of accepted cells, with no production Hybrid Engine deployment.

| Group | Configuration | TP | FP | FN | Precision | Recall | F1 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Independent control | Lexical | 23 | 2 | 11 | 92.0% | 67.6% | 78.0% |
| Standalone NLP | E5 initial | 11 | 1 | 23 | 91.7% | 32.4% | 47.8% |
| Standalone NLP | E5 zero additional margin | 17 | 2 | 17 | 89.5% | 50.0% | 64.2% |
| Standalone NLP | E5 no absolute threshold | 13 | 2 | 21 | 86.7% | 38.2% | 53.1% |
| Standalone NLP | mDeBERTa A, category-only | 0 | 0 | 34 | Undefined | 0.0% | 0.0% |
| Standalone NLP | mDeBERTa B, context-conditioned | 0 | 0 | 34 | Undefined | 0.0% | 0.0% |
| Standalone NLP | mDeBERTa atomic transfer | 4 | 3 | 30 | 57.1% | 11.8% | 19.5% |
| Standalone NLP | MiniLM FP32, matched conservative | 11 | 11 | 23 | 50.0% | 32.4% | 39.3% |
| Standalone NLP | Qwen3-1.7B Q4_K_M | Unavailable | Unavailable | Unavailable | Unavailable | Unavailable | Unavailable |
| Production baseline | Frozen rules-v2 | 24 | 0 | 10 | 100% | 70.6% | 82.8% |
| Exploratory union | Lexical + MiniLM FP32 | 25 | 12 | 9 | 67.6% | 73.5% | 70.4% |
| Exploratory union | Lexical + E5 initial | 24 | 2 | 10 | 92.3% | 70.6% | 80.0% |
| Exploratory union | Lexical + E5 zero additional margin | 24 | 2 | 10 | 92.3% | 70.6% | 80.0% |
| Supplementary archived union | E5 initial + MiniLM FP32 | 18 | 12 | 16 | 60.0% | 52.9% | 56.25% |
| Experimental fusion | Rules-v2 + E5 initial, unrestricted | 28 | 1 | 6 | 96.6% | 82.4% | 88.9% |
| Experimental fusion | Rules-v2 + E5 zero additional margin, unrestricted | 29 | 2 | 5 | 93.5% | 85.3% | 89.2% |
| Experimental fusion | Rules-v2 + E5 no absolute threshold, unrestricted | 28 | 2 | 6 | 93.3% | 82.4% | 87.5% |
| Experimental fusion | Rules-v2 + E5 initial, grounded | 24 | 1 | 10 | 96.0% | 70.6% | 81.4% |
| Experimental fusion | Rules-v2 + E5 zero additional margin, grounded | 24 | 2 | 10 | 92.3% | 70.6% | 80.0% |
| Experimental fusion | Rules-v2 + E5 no absolute threshold, grounded | 24 | 2 | 10 | 92.3% | 70.6% | 80.0% |

The supplementary MiniLM union comes from `e5Comparison.union` in the archived synthetic `benchmark.json` (SHA-256 `4b2169d6458bb246eb1721291a8fbb1287c6ed68e59e0e41ee9ab2763aca603a`). The tracked MiniLM report describes the archived field and points to the reproduction procedure. The remaining rows are tabulated in the repository reports. [MiniLM complementarity](../../backend/api/research/allergen-nlp/minilm-feasibility.md#synthetic-complementarity) · [Historical control and E5 unions](../../backend/api/research/allergen-nlp/qwen-feasibility.md#frozen-benchmark-disposition-and-historical-complementarity) · [Production and E5 fusion results](../../backend/api/research/allergen-nlp/model-selection-report.md#experimental-fusion)

**Table 10. Frozen typed results by fixture language.** Entries are TP/FP/FN and F1. The mixed stratum contains only three cases. Historical lexical-control unions and the supplementary archived union are presented as aggregate comparisons in Table 9.

| Configuration | English | Russian | Kazakh | Mixed |
| --- | --- | --- | --- | --- |
| Lexical | 8/1/2 · 84.2% | 4/1/7 · 50.0% | 8/0/2 · 88.9% | 3/0/0 · 100% |
| E5 initial | 8/1/2 · 84.2% | 0/0/11 · 0.0% | 1/0/9 · 18.2% | 2/0/1 · 80.0% |
| E5 zero additional margin | 9/1/1 · 90.0% | 1/1/10 · 15.4% | 5/0/5 · 66.7% | 2/0/1 · 80.0% |
| E5 no absolute threshold | 8/2/2 · 80.0% | 2/0/9 · 30.8% | 1/0/9 · 18.2% | 2/0/1 · 80.0% |
| mDeBERTa A and B, each | 0/0/10 · 0.0% | 0/0/11 · 0.0% | 0/0/10 · 0.0% | 0/0/3 · 0.0% |
| mDeBERTa atomic transfer | 3/2/7 · 40.0% | 0/0/11 · 0.0% | 0/1/10 · 0.0% | 1/0/2 · 50.0% |
| MiniLM FP32 | 2/0/8 · 33.3% | 3/11/8 · 24.0% | 5/0/5 · 66.7% | 1/0/2 · 50.0% |
| Rules-v2 | 7/0/3 · 82.4% | 9/0/2 · 90.0% | 8/0/2 · 88.9% | 0/0/3 · 0.0% |
| Rules-v2 + initial, unrestricted | 9/1/1 · 90.0% | 9/0/2 · 90.0% | 8/0/2 · 88.9% | 2/0/1 · 80.0% |
| Rules-v2 + zero margin, unrestricted | 9/1/1 · 90.0% | 9/1/2 · 85.7% | 9/0/1 · 94.7% | 2/0/1 · 80.0% |
| Rules-v2 + no floor, unrestricted | 9/2/1 · 85.7% | 9/0/2 · 90.0% | 8/0/2 · 88.9% | 2/0/1 · 80.0% |
| Rules-v2 + initial, grounded | 7/1/3 · 77.8% | 9/0/2 · 90.0% | 8/0/2 · 88.9% | 0/0/3 · 0.0% |
| Rules-v2 + zero margin, grounded | 7/1/3 · 77.8% | 9/1/2 · 85.7% | 8/0/2 · 88.9% | 0/0/3 · 0.0% |
| Rules-v2 + no floor, grounded | 7/2/3 · 73.7% | 9/0/2 · 90.0% | 8/0/2 · 88.9% | 0/0/3 · 0.0% |

Sources for Table 10 include the [initial NLI language results](../../backend/api/research/allergen-nlp/mdeberta-feasibility.md#typed-results-by-fixture-language), [atomic NLI transfer](../../backend/api/research/allergen-nlp/nli-hypothesis-diagnostics.md#one-frozen-benchmark-run), [MiniLM transfer](../../backend/api/research/allergen-nlp/minilm-feasibility.md#single-frozen-benchmark-run), and [production comparison](../../backend/api/research/allergen-nlp/model-selection-report.md#production-lexical-control-and-e5-results).

**Table 11. Recorded computational performance.** Warm values are p50 and p95 in milliseconds. Startup and input enumeration are excluded from adapter-call latency. Qwen requests and production detector calls represent different workloads.

| Configuration | Warm timed unit | Warm calls | p50 (ms) | p95 (ms) |
| --- | --- | ---: | ---: | ---: |
| Rules-v2 | Local production detector call | 44 | 0.121 | 0.433 |
| Lexical | CPU fixture adapter call | 41 | 0.033 | 0.103 |
| E5 initial | CPU fixture adapter call | 41 | 5.62 | 18.60 |
| E5 zero additional margin | CPU fixture adapter call | 41 | 5.77 | 21.09 |
| E5 no absolute threshold | CPU fixture adapter call | 41 | 5.91 | 19.15 |
| mDeBERTa A | CPU fixture adapter call | 41 | 993 | 2,751 |
| mDeBERTa B | CPU fixture adapter call | 41 | 1,938 | 5,724 |
| mDeBERTa atomic | CPU fixture adapter call | 41 | 884 | 2,770 |
| MiniLM FP32 | CPU fixture adapter call | 41 | 103.0 | 307.1 |
| Qwen CPU singleton | Diagnostic request, one anchor | 43 | 768 | 1,018 |
| Qwen CPU grouped | Diagnostic request, four anchors | 10 | 2,519 | 2,805 |
| Qwen CUDA probe | Grouped diagnostic replay request | 3 | 391 | 756 |

The initial E5 run took 1,119.7 ms to initialize and 34.7 ms to prepare its prototypes, with 329.6 ms benchmark wall time after preparation. MiniLM FP32 took 2,063 ms to initialize and 5.344 s for the benchmark after initialization. Qwen CPU diagnostic matrices took 36.36 s singleton and 29.07 s grouped after startup. These are separate workload measurements. [E5 profile](../../backend/api/research/allergen-nlp/e5-feasibility.md#performance) · [mDeBERTa CPU profile](../../backend/api/research/allergen-nlp/mdeberta-feasibility.md#cpu-profiling) · [Atomic transfer profile](../../backend/api/research/allergen-nlp/nli-hypothesis-diagnostics.md#one-frozen-benchmark-run) · [MiniLM profile](../../backend/api/research/allergen-nlp/minilm-feasibility.md#profiling) · [Qwen CPU profile](../../backend/api/research/allergen-nlp/qwen-feasibility.md#cpu-diagnostic-profiling) · [Stage 9.4 selection matrix](../../backend/api/research/allergen-nlp/model-selection-report.md#comparative-selection-matrix)

**Table 12. Artifact sizes and measurement boundaries.** Summed packages include the recorded tokenizer and settings files where specified. Runtime installations and generated outputs are outside these numbers.

| Artifact | Quantity measured | Bytes |
| --- | --- | ---: |
| E5 quantized | ONNX, tokenizer, and tokenizer configuration | 135,391,358 |
| mDeBERTa quantized | ONNX, tokenizer, tokenizer configuration, and model configuration | 355,012,851 |
| mDeBERTa unquantized | Owner ONNX graph alone, diagnostic reference | 1,116,115,065 |
| MiniLM owner FP32 | ONNX and owner tokenizer and configuration files | 445,212,046 |
| MiniLM community INT8 | INT8 ONNX, community model configuration, owner tokenizer and tokenizer configuration | 124,500,274 |
| Qwen Q4_K_M | GGUF model file alone | 1,282,439,264 |

The shared isolated Node runtime occupied 221,982,686 logical bytes. For Qwen the extracted CPU runtime occupied 71,751,965 bytes, and the extracted CUDA runtime with DLLs occupied 1,439,219,485 bytes. These are runtime footprints rather than model-file sizes. Per-file hashes are in the source experiment reports. [Artifact and runtime references](#16-references-and-traceability)

**Table 13. Recorded memory consumption.** CPU values describe process peak resident set size or Windows working set as reported. GPU device memory comes from snapshots around the Qwen probe. Process peaks need not occur simultaneously.

| Configuration | Parent or in-process peak (MiB) | Native child peak (MiB) | GPU snapshot after requests (MiB) |
| --- | ---: | ---: | ---: |
| Rules-v2 bridge | 85.4 | — | — |
| Lexical | 88.9 | — | — |
| E5 initial | 75.1 | 606.7 | — |
| E5 zero additional margin | — | 591.4 | — |
| E5 no absolute threshold | — | 569.0 | — |
| mDeBERTa A | 82.7 | 876.3 | — |
| mDeBERTa B | 67.2 | 908.4 | — |
| mDeBERTa atomic | 81.3 | 906.4 | — |
| mDeBERTa graph diagnostic, quantized / unquantized | — | About 903 / 2,164 | — |
| MiniLM FP32 | 74.4 | 1,106.5 | — |
| Qwen CPU singleton | — | 2,054.6 | — |
| Qwen CPU grouped | — | 2,058.5 | — |
| Qwen CUDA diagnostic | 131.0 | 1,548.0 | 1,427 |

**Table 14. Quantization and runtime observations.** Numerators and denominators refer to the diagnostic protocol named in each row. No accuracy ranking follows from these comparisons alone.

| Comparison | Observation | Interpretation limit |
| --- | --- | --- |
| E5 quantized conversion | Verified artifact files and initialized the pinned CPU worker. | Full-precision checkpoint parity was outside the experiment. |
| mDeBERTa repeated-row / mixed batching | Top-label agreement with quantized singles was 33/33 and 32/33. Full category-ranking agreement was 6/6 and 1/6. | Padding and batch composition varied together in the mixed condition. |
| mDeBERTa unquantized vs quantized singletons | Top-label agreement 4/33, full category-ranking agreement 0/6, decision agreement 3/6 under either policy. | Differences could include export transformations beyond quantization. |
| MiniLM owner FP32 batching | 186/186 top labels, 36/36 full rankings, 36/36 decisions across the tested batch comparisons. | Controlled suite with one graph and the specified tokenization and padding. |
| MiniLM community INT8 vs owner FP32 singletons | 14/186 top-label agreement and 30/36 policy decision agreement. INT8 failed the no-milk contrast. | Different exports and pipelines prevent isolating quantization. |
| Qwen CUDA vs recorded CPU repeats | 4/4 raw responses and 12/12 category-and-ID assignments agreed on the probe. Two later CUDA startups failed. | Small diagnostic replay. Offloaded layers and sustained runtime reliability were unverified. |

## 11. Production Baseline Assessment

Stage 9.4 evaluated `rules-v2/eaeu-allergens-v1/demo-dictionary-v1`, frozen at `d78617b7e9e45db17858286bdcd063fa59e4c36e`. The production allergens directory has the same Git tree at the freeze commit and Stage 9.4. The evaluation bridge calls `analyzeAllergensWithRules` on the original input and preserves the native result. It uses no NLP candidate generation to filter production findings. Production can select original label text, source-provided Russian text, or a stored array. On cases eligible for fallback it can retain evidence from distinct source representations with their separate provenance and review reasons. The bridge projects native category and statement findings onto common assessment cells, retaining the source, original array indexes, UTF-16 offsets, and qualifying evidence. It keeps the raw native grouping and scores evidence integrity separately. [Detector](../../backend/api/src/allergens/rule-based-detector.ts) · [Dictionary](../../backend/api/src/allergens/allergen-dictionary.ts) · [Production comparison bridge](../../backend/api/research/allergen-nlp/production-bridge.ts)

**Table 15. Production rules-v2 results by endpoint.** All rows use the synthetic masks. The typed row pools direct and precautionary cells.

| Endpoint | TP | FP | FN | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Typed | 24 | 0 | 10 | 100% | 70.6% | 82.8% |
| Direct | 15 | 0 | 9 | 100% | 62.5% | 76.9% |
| Precautionary | 9 | 0 | 1 | 100% | 90.0% | 94.7% |
| Ambiguous | 3 | 8 | 0 | 27.3% | 100% | 42.9% |

Production recovered 25/37 exact findings and all 52 native evidence records passed source-slice validation. The 45 inputs returned two completed, 40 needs-review, and three insufficient-data results. No operational failure occurred. Warm latency was 0.121 ms p50 and 0.433 ms p95 over 44 calls. The detector and bridge took 11.14 ms across the full run. The zero false-positive count applies only to the primary typed endpoint on these synthetic cases. The ambiguous endpoint contained eight false-positive cells. Neither endpoint estimates field or clinical safety. [Stage 9.4 production results](../../backend/api/research/allergen-nlp/model-selection-report.md#production-lexical-control-and-e5-results)

The independent lexical control recovered some mixed-language cells that production reported as ambiguous. Production treats the recorded `mul` hint as unsupported for those scalar fixtures, while the experimental harness accepts it and determines local scope separately. Production recovered Russian inflections and selected derivatives the lexical control missed, and its plant-milk exclusions prevented the lexical control's coconut-milk false positives. These differences show why a lexical control and the production baseline answer different questions. [Production and lexical comparison](../../backend/api/research/allergen-nlp/model-selection-report.md#production-lexical-control-and-e5-results)

## 12. Experimental Hybrid Fusion

Stage 9.4 compared the three historical E5 policies under two predefined augmentation strategies. Both preserve all production findings and native statuses. **Unrestricted union** adds accepted direct and precautionary NLP findings, removes exact duplicates, and retains conflicting overlaps for analysis. **Grounded additive fusion** requires a selected source without competing representations or native source-conflict, equivalence, unsupported-language, or unmappable-evidence reasons. The proposal must match a freshly enumerated candidate in that source with the same scope and an exact qualifier if precautionary. Existing typed cells receive no new evidence under this policy. A new candidate is rejected if its mention overlaps another grounded NLP proposal or native finding with a different category or statement in the same source field and entry. The policy does not promote an NLP-only ambiguous finding or clear a native review reason. Labels and assessment masks are used only after fusion. [Predeclared policy](../../backend/api/research/allergen-nlp/model-selection-policy.md) · [Fusion implementation](../../backend/api/research/allergen-nlp/model-selection.ts)

**Table 16. Incremental typed findings and evidence recovery for the six production-plus-E5 configurations.** Changes are relative to rules-v2. All six retain the native ambiguous endpoint in Table 15. The full typed results are in Table 9. “Valid common evidence” refers to the projected scoring records, while the 52 native records include context.

| Strategy | E5 policy | Additional TP | Additional FP | Exact findings | Valid common evidence |
| --- | --- | ---: | ---: | ---: | ---: |
| Unrestricted | Initial | 4 | 1 | 28/37 | 58/58 |
| Unrestricted | Zero additional margin | 5 | 2 | 29/37 | 63/63 |
| Unrestricted | No absolute threshold | 4 | 2 | 28/37 | 59/59 |
| Grounded | Initial | 0 | 1 | 25/37 | 50/50 |
| Grounded | Zero additional margin | 0 | 2 | 25/37 | 52/52 |
| Grounded | No absolute threshold | 0 | 2 | 25/37 | 51/51 |

In the whey example, production reported ambiguous milk on `whey`. E5 proposed direct milk using `whey protein`, a shorter anchor than the annotated `whey protein isolate`. The unrestricted result recovered the direct cell while preserving the native ambiguous finding and the anchor discrepancy. The grounded gate rejected the overlapping statement upgrade. It also withheld typed upgrades overlapping native ambiguity on `wheat` and Kazakh `сүт`, and withheld mixed-language egg and soy proposals when native language coverage remained unresolved. These were the routes by which the unrestricted unions gained correct typed cells. The grounded policies recovered none of them.

In the coconut-milk example, `milk` is an exact, source-grounded slice of `Coconut milk` with no overlapping native milk finding. The grounded check accepted the fragment despite its misleading source interpretation. The zero-margin policy also admitted the Russian counterpart. The no-floor policy selected direct egg from `Dried apple`, at a different anchor from the genuine egg warning. These errors show why evidence integrity and scope consistency are necessary but insufficient grounds for automatic semantic conclusions. The observed unrestricted improvement was on an exposed development suite, and each union introduced false positives while retaining contrary or unresolved statement evidence. [Fusion results and cases](../../backend/api/research/allergen-nlp/model-selection-report.md#experimental-fusion) · [Whey and coconut-milk evidence](../../backend/api/research/allergen-nlp/model-selection-report.md#e5-complementarity-with-production-rules-v2)

## 13. Provisional Model Selection

Production rules-v2 remains the only automatic source of allergen findings. E5 initial is the provisional candidate for **offline, review-only experimentation**. Its recorded CPU latency and child working set were lower than those of the tested NLI configurations. It produced some source associations beyond the independent lexical control and showed lower false-positive counts than the E5 ablations in the tested production unions. Its standalone recall, especially on the Russian and Kazakh strata, and the failure of grounded fusion to add any correct typed cells limit the conclusion. The initial E5 configuration offers a starting point for reviewing proposals and failure modes. Automatic semantic confirmation and production integration remain unapproved. [Comparative selection matrix](../../backend/api/research/allergen-nlp/model-selection-report.md#comparative-selection-matrix)

Experimental NLP and hybrid research remain part of the diploma. A final decision requires separately reviewed development data showing useful additional findings and acceptable false-confirmation rates, operational testing under deployment conditions, and the independent paired evaluation. A result confined to uncertain statement upgrades could support analyst review while leaving automatic findings unchanged. [Decision conditions](../../backend/api/research/allergen-nlp/model-selection-report.md#stage-95-design-and-decision-conditions)

## 14. Threats to Validity and Limitations

- **Sampling and independence.** The synthetic fixtures are few, were constructed with AI assistance, and were repeatedly inspected. Controlled adversarial cases can isolate failure modes, while prevalence, terminology diversity, and correlation across real labels remain unknown. Neither the fixture labels nor the reviewed diagnoses supply an independent human gold standard. A model's pretrained exposure to public text also requires consideration in future evaluation.
- **Language and category coverage.** English, Russian, and Kazakh examples have limited support and mixed results rely on three cases. Language hints, script overlap, candidate coverage, and the draft status of some Kazakh wording can influence the scores. Findings apply to the five demonstrated categories. They cannot be generalized to the other taxonomy categories, markets, or clinical thresholds.
- **Representation and evidence.** Candidate enumeration favors detectable phrase boundaries and can supply misleading short fragments. Production and NLP differ in source selection, mixed-language handling, and warning scope across array entries. A valid UTF-16 slice confirms provenance. It does not resolve ingredient identity, warning scope, source completeness, or the allergen content of a derivative.
- **Model and export effects.** E5 cosine scores and NLI scores are uncalibrated. NLI wording, context, padding, batch composition, and graph differences can change decisions. FP32/INT8 comparisons involve different exports. Qwen's structured output verifies syntax and grounding IDs while leaving semantic mistakes possible.
- **Runtime and replication.** Single-machine measurements depend on the CPU, graph implementations, cache state, and worker settings. Production HTTP latency, deployment concurrency, and sustained GPU reliability were unmeasured. Peak working set is an upper observation per process. Repository protocols pin artifacts and versions, and the underlying reports record per-file hashes, startup failures, and software verification. Model weights and raw artifacts are outside Git, so exact reproduction requires locally verified copies and review of conversion and runtime license notices.
- **Software verification.** The finalized Stage 9.4 record reports 99 targeted tests, including 12 model-free additions, and 1,153 backend tests across 67 files. These tests verify software behavior and are independent of the experimental score denominators. [Stage 9.4 verification record](../../backend/api/research/allergen-nlp/model-selection-report.md#verification)

## 15. Future Research and Implementation

1. **Stage 9.5, experimental NLP Engine.** Implement a separate offline, review-only path for approved development inputs. Preserve source fields and exact anchors. Record artifact revisions, coverage, abstention, and operational failures. Evaluate resource usage and process isolation before deployment decisions.
2. **Stage 9.6, semantic context and evidence validation.** Investigate how to verify that the selected ingredient, its local phrase, its source identity, and its statement scope support the proposed category. Include plant alternatives, derivative names, and ambiguous or competing representations on distinct development material. Measure false confirmations as well as recovered findings.
3. **Stage 10, experimental Hybrid Engine.** Define a research policy that preserves deterministic findings and adds or routes semantic proposals according to predeclared evidence and conflict criteria. Version scoring and operational rules, including how abstention and rules-only fallback are counted. Keep experimental output separate from the production contract until a later integration decision.
4. **Dataset collection and human annotation.** Follow the existing research protocol on provenance, section completeness, independent annotation, reconciliation, and product-family grouping. The repository retains provisional targets of about 50 pilot records and 300–500 final records, with 360 preferred, subject to feasibility and supervisor review. Keep AI-assisted labels outside the independent gold set and exclude exposed families from the final holdout. [Dataset research workspace](allergen-dataset/README.md) · [Annotation guidelines](allergen-dataset/annotation-guidelines.md)
5. **Independent paired evaluation and final integration decision.** Freeze accepted dataset splits, reviewed masks, target effect and precision guardrail, baseline and experimental versions, evidence criteria, and the failure policy before holdout access. Compare typed micro-F1 on the same original inputs and assessable cells, with precision, recall, language and statement results, evidence metrics, and uncertainty. Use family-cluster resampling where independent group support permits. Base any deployment decision on these findings plus operational capacity and licensing review. [Evaluation methodology](allergen-evaluation-methodology.md) · [Stage 9.4 evaluation preparation](../../backend/api/research/allergen-nlp/model-selection-report.md#independent-evaluation-preparation)

## 16. References and Traceability

### Academic publications

1. Liang Wang et al. *Multilingual E5 Text Embeddings: A Technical Report*. [arXiv:2402.05672](https://arxiv.org/abs/2402.05672).
2. Pengcheng He, Jianfeng Gao, and Weizhu Chen. *DeBERTaV3: Improving DeBERTa using ELECTRA-Style Pre-Training with Gradient-Disentangled Embedding Sharing*. [arXiv:2111.09543](https://arxiv.org/abs/2111.09543).
3. Wenhui Wang, Hangbo Bao, Shaohan Huang, Li Dong, and Furu Wei. *MiniLMv2: Multi-Head Self-Attention Relation Distillation for Compressing Pretrained Transformers*. [ACL Anthology, 2021.findings-acl.188](https://aclanthology.org/2021.findings-acl.188/).
4. An Yang et al. *Qwen3 Technical Report*. [arXiv:2505.09388](https://arxiv.org/abs/2505.09388).

### Model cards, runtime documentation, and terminology

- Table 1 links each upstream model and exact tested artifact revision. The feasibility reports list per-file hashes, tokenizer and export provenance, and local reproduction steps. [E5 artifact](../../backend/api/research/allergen-nlp/e5-feasibility.md#artifact-and-reproduction) · [mDeBERTa artifact](../../backend/api/research/allergen-nlp/mdeberta-feasibility.md#artifact-and-runtime) · [Unquantized mDeBERTa graph at `8adb042d524ecd5c26d3e3ba0e3fbcf7e2d0864c`](https://huggingface.co/MoritzLaurer/mDeBERTa-v3-base-mnli-xnli/blob/8adb042d524ecd5c26d3e3ba0e3fbcf7e2d0864c/onnx/model.onnx) · [MiniLM artifacts](../../backend/api/research/allergen-nlp/minilm-feasibility.md#artifact-and-runtime) · [Qwen artifacts](../../backend/api/research/allergen-nlp/qwen-feasibility.md#artifacts-and-hardware)
- The mDeBERTa revision was verified on its commit page. The direct unquantized graph page and the pinned community MiniLM revision could not be reopened in the web verification environment. Their identities and hashes are documented in the archived reports and tracked manifests. The historical MiniLM report's community repository hyperlink omits the `-ONNX` suffix. Table 1 uses the repository name in the adapter manifest and on the [community model card](https://huggingface.co/onnx-community/multilingual-MiniLMv2-L6-mnli-xnli-ONNX). [mDeBERTa artifact manifest](../../backend/api/research/allergen-nlp/mdeberta.ts) · [MiniLM artifact manifest](../../backend/api/research/allergen-nlp/minilm.ts)
- Runtime documentation explains supported execution and tokenization interfaces. The recorded installed versions are listed in Table 3. [ONNX Runtime Node.js binding](https://onnxruntime.ai/docs/get-started/with-javascript/node.html) · [Hugging Face Tokenizers](https://huggingface.co/docs/tokenizers/index) · [llama.cpp b13361 server documentation](https://github.com/ggml-org/llama.cpp/blob/b13361/tools/server/README.md) · [llama.cpp b13361 release](https://github.com/ggml-org/llama.cpp/releases/tag/b13361)
- The category scope draws on TR CU 022/2011, Article 4.4, as documented in the project. The Canadian examples informed derivative and ingredient-source terminology in the experiments. They serve as terminology references within this study. [TR CU 022/2011](https://eec.eaeunion.org/upload/medialibrary/9db/TrTsPishevkaMarkirovka.pdf#page=11) · [CFIA ingredient and allergen guidance](https://inspection.canada.ca/en/food-labels/labelling/industry/list-ingredients-and-allergens) · [Regulatory basis in the domain design](allergen-domain-design.md#regulatory-foundation)

### Repository research reports, methodology, and code

- Experiment records contain the original results, negative findings, and verification histories. [E5 feasibility](../../backend/api/research/allergen-nlp/e5-feasibility.md) · [mDeBERTa feasibility](../../backend/api/research/allergen-nlp/mdeberta-feasibility.md) · [NLI hypothesis and inference diagnostics](../../backend/api/research/allergen-nlp/nli-hypothesis-diagnostics.md) · [MiniLM feasibility](../../backend/api/research/allergen-nlp/minilm-feasibility.md) · [Qwen3 feasibility](../../backend/api/research/allergen-nlp/qwen-feasibility.md) · [Production model-selection report](../../backend/api/research/allergen-nlp/model-selection-report.md) · [Model-selection policy](../../backend/api/research/allergen-nlp/model-selection-policy.md)
- Methodology and project context establish the distinct evaluation roles. [Pre-defense 1 report](pre-defense-1/TazaScan_PreDefense1_Report.docx) · [Allergen domain design](allergen-domain-design.md) · [Offline benchmark documentation](../../backend/api/research/allergen-nlp/README.md) · [Independent evaluation methodology](allergen-evaluation-methodology.md) · [Annotation guidelines](allergen-dataset/annotation-guidelines.md)
- Reproduction entry points and implementation references delimit the actual algorithms. [Frozen fixtures](../../backend/api/research/allergen-nlp/fixtures.ts) · [Benchmark scoring](../../backend/api/research/allergen-nlp/benchmark.ts) · [Production bridge](../../backend/api/research/allergen-nlp/production-bridge.ts) · [Historical replay](../../backend/api/research/allergen-nlp/model-selection-history.ts) · [Stage 9.4 CLI](../../backend/api/research/allergen-nlp/model-selection-cli.ts) · [Experimental fusion](../../backend/api/research/allergen-nlp/model-selection.ts) · [Production detector](../../backend/api/src/allergens/rule-based-detector.ts) · [Source preprocessor](../../backend/api/src/allergens/ingredient-preprocessing.ts)

## Proposed Figure and Table Inventory

**Table 17. Proposed diploma figures and their source tables.** These are specifications for later figures. This document introduces no plotted estimates.

| Proposed figure | Exact source | Interpretation and measurement boundary |
| --- | --- | --- |
| Comparative standalone F1 | Table 9, standalone NLP rows, with lexical and rules-v2 shown as named reference series if desired | Include both zero-F1 mDeBERTa arms. Mark Qwen unavailable rather than plotting zero. The scores refer to synthetic development cells. |
| Precision and recall comparison | Table 9, precision and recall columns | Leave precision undefined for the two all-abstention NLI arms. Identify each measured configuration and scope. |
| Production baseline versus experimental fusion | Table 9, frozen rules-v2 and six production fusion rows, with Table 16 for added TP/FP | Use identical frozen masks. Keep accepted typed gains distinct from ambiguous results and evidence counts. No deployment gain is measured. |
| Multilingual performance comparison | Table 10, with Table 2 for fixture and cell support | Report the small mixed stratum and retain language-specific denominators. Qwen diagnostics belong in a separate panel using Table 8 if shown. |
| CPU latency comparison | Table 11, CPU fixture adapter rows | Show p50 and p95 with their units. If production or Qwen is shown, use separate panels for detector calls and diagnostic requests. HTTP, startup, and concurrent load are outside the fixture timings. |
| Artifact size comparison | Table 12, byte counts and measurement boundaries | Distinguish model-file sizes from tokenizer/configuration bundles. Exclude runtime packages or show their recorded sizes separately. |
| Memory consumption comparison | Table 13, native child peaks for CPU runs | Separate parent/in-process, native child, and GPU device data. Do not stack nonconcurrent peaks or treat the CUDA snapshot as a CPU working set. |
| NLP candidate evaluation workflow | Section 4 and the [benchmark infrastructure](../../backend/api/research/allergen-nlp/README.md#adapter-boundary) | Draw original source selection, candidate enumeration, scoring, deterministic scope, original evidence validation, and masked evaluation. |
| Hybrid architecture diagram | Sections 12, 13, and 15 and the [fusion protocol](../../backend/api/research/allergen-nlp/model-selection-policy.md) | Distinguish the implemented production rules path from planned NLP review and experimental hybrid paths. |
| Representative semantic error analysis | Section 12 and [Stage 9.4 case analysis](../../backend/api/research/allergen-nlp/model-selection-report.md#e5-complementarity-with-production-rules-v2) | Use the whey and coconut-milk anchors to illustrate statement and semantic errors. The examples do not estimate their prevalence. |
