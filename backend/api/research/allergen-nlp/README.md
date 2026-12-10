# TAZA-15 offline NLP benchmark foundation

This runner uses only the bundled fictional, AI-assisted fixtures. Its output describes engineering feasibility and software behavior. It supplies no independent detection accuracy, safety conclusion, or final model selection. The frozen production baseline remains `rules-v2/eaeu-allergens-v1/demo-dictionary-v1` at `d78617b7e9e45db17858286bdcd063fa59e4c36e`. The benchmark imports the source selector and offset mapper. Its entry point never invokes the production rule detector or reads a catalog, a private workspace, or a holdout.

## Run locally

Use the existing backend toolchain from `backend/api`. Node.js 24.11.1 was used to verify this stage.

```powershell
npm run test:nlp-benchmark
npm run typecheck:nlp-benchmark
npm run lint:nlp-benchmark
npm run --silent benchmark:nlp -- --adapter lexical --summary
npm run --silent benchmark:nlp -- --adapter stub --summary
npm run --silent benchmark:nlp -- --adapter lexical --profile --timeout-ms 5000 --summary
```

`npm test` also runs the benchmark suite. No package installation, network, or model artifact is needed for those commands. Omit `--summary` for per-case diagnostics, raw proposals, and evidence. Omit `--profile` for deterministic output on the same configuration and inputs. Each report includes the fixture hash and adapter revision.

## Adapter boundary

| Part | Contract |
| --- | --- |
| Request | A bounded list of candidate IDs, exact original mention and clause spans, normalized text for scoring, a language hint, and a separately determined statement scope. An `AbortSignal` signals a deadline. |
| Response | Return `ok` with category proposals or rankings keyed by candidate ID, `abstained`, or `failed` with a reason. A statement prediction is optional for adapters that declare that capability. |
| Scores | Keep scores in the adapter's declared scale. The runner preserves lexical-match, cosine, NLI, or model-specific scores for inspection. Raw rankings need explicit selection to become proposals for scoring. No cross-model probability is inferred. |
| Metadata | Record adapter ID, exact revision, configuration, ranking or classification capability, score kind, and artifact bytes when known. Pin the tokenizer, prompts or category descriptions, and runtime through versioned configuration when a real adapter is added. |
| Grounding | Adapters select candidate IDs only. The runner rejects unsupported categories, unexpected fields, fabricated locations, invalid scores, unknown IDs, and statement predictions incompatible with the known scope. Emitted evidence is reconstructed and checked against the original source. |

`candidates.ts` uses the existing source priority and Unicode offset map. It enumerates ingredient phrases, nested fragments, and windows of up to four words with local clause context. Parent spans containing nested terms are retained for coverage diagnostics. Individual fragments supply independently scoped evidence. `scope.ts` recognizes a small set of EN/RU/KK warning and negation cues independently of category scoring. It permits a shared warning qualifier within one clause and does not infer one across separate array entries. It does not bridge competing representations. Mixed language is reported separately. Language hints are treated as hints, and Kazakh results are measured rather than used as a model exclusion rule.

The runner enforces the input, context, span-count and nesting bounds. It reports when those limits prevent complete enumeration. After a timeout, it stops sending work to that adapter instance for the run. Real native runtimes also need process or worker isolation for hard cancellation if a call does not cooperate with the abort signal. The in-process deadline cannot interrupt synchronous native work that blocks the event loop.

## Fixtures and measurements

The suite covers 14 English, 14 Russian, 14 Kazakh, and 3 mixed-language cases. It includes plain and nested declarations, derivatives, hard negatives, negated and precautionary statements, direct and precautionary coexistence, ambiguous origins, controlled OCR corruptions, missing warnings, competing sources, untranslated and generated text, indexed arrays, Unicode, and missing inputs. The unresolved generic-origin example masks the direct and ambiguous cells. Plain oats are left unresolved where they would change a cell. Controlled OCR examples describe the authors' intended artificial substitution. They do not establish a policy for spelling recovery on real labels.

Independent terminology references for the synthetic labels are [TR CU 022/2011, Article 4.4](https://eec.eaeunion.org/upload/medialibrary/9db/TrTsPishevkaMarkirovka.pdf#page=11), [CFIA derivative examples](https://inspection.canada.ca/en/food-safety-industry/preventive-control-plans/food-allergens-gluten-and-added-sulphites), [Kazakh cereal and allergen terminology](https://old.adilet.zan.kz/kaz/docs/V2500035778), and [Kazakh dairy terminology](https://adilet.zan.kz/kaz/docs/H23EK000170). The Russian and Kazakh glossary choices still need qualified human review before final evaluation. The benchmark term list is a small independent control with exact normalized-span matching.

- The synthetic primary-shaped metric deduplicates `(case, category, statement)` for direct and precautionary outcomes and scores only assessable cells. Ambiguous findings are scored separately. A failure or abstention still misses any expected positive on an assessable cell. Category presence can be assessed where a positive exists or where every statement for the category is assessable.
- Candidate mention coverage compares exact original spans. Qualifier coverage checks that an exact candidate mention has its expected mapped qualifier. Exact finding recall also requires the correct category and statement. Evidence validity reports exact original slice integrity for emitted evidence. These checks are separate from classification correctness.
- Profiling times the first adapter call as cold and subsequent calls as warm, including rejected or failed attempts that reached the adapter. Adapter initialization is included only if it happens inside the first call. Peak RSS is a process-wide lifetime measurement in KiB. Run each real configuration in a fresh process and report any additional child-process memory separately.
- Keep the [existing primary experimental endpoint](../../../../docs/diploma/allergen-evaluation-methodology.md) frozen. The independent experiment requires approved source snapshots, identical reviewed masks, family-disjoint data, and a rules-versus-hybrid comparison. The synthetic runner cannot supply that comparison. Neither its fixture-level scores nor stub timing are experimental measurements.

## Next real-model comparison after approval

| Candidate | Artifact and runtime to investigate |
| --- | --- |
| E5 | [intfloat/multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small) with a pinned tokenizer and [the Xenova int8 ONNX export](https://huggingface.co/Xenova/multilingual-e5-small/tree/main/onnx), checked against its reference weights. |
| mDeBERTa | [mDeBERTa-v3-base-mnli-xnli](https://huggingface.co/MoritzLaurer/mDeBERTa-v3-base-mnli-xnli). Verify tokenizer, class-index mapping and ONNX export parity for this checkpoint. |
| MiniLM | [multilingual-MiniLMv2-L6-mnli-xnli](https://huggingface.co/MoritzLaurer/multilingual-MiniLMv2-L6-mnli-xnli). Check the same NLI template and class mapping as mDeBERTa before comparing. |
| Qwen | [Qwen3-1.7B](https://huggingface.co/Qwen/Qwen3-1.7B), with the [Q4_K_M conversion at `daeb8e2`](https://huggingface.co/ggml-org/Qwen3-1.7B-GGUF/blob/daeb8e2d528a760970442092f6bf1e55c3b659eb/Qwen3-1.7B-Q4_K_M.gguf) as an option. Pin a [llama.cpp Windows CPU build](https://github.com/ggml-org/llama.cpp/releases), verify the license and chat template, and limit output to candidate IDs. |

Start the CPU compatibility check on Node 24 with [Transformers.js 4.0.0](https://github.com/huggingface/transformers.js/releases/tag/4.0.0) or investigate a direct [ONNX Runtime 1.32.0](https://github.com/microsoft/onnxruntime/releases/tag/v1.32.0) adapter. These are research candidates. Verify the Node binding, ABI, tokenizer, and actual dependency versions before pinning an environment. Do not assume the two versions form a compatible dependency pair. Check checksums and terms before acquiring model artifacts. Pin runtime versions and keep ordinary CI model-free.

Proposed command shape **after real adapters and local artifact registration are implemented**. The current CLI accepts only `lexical` and `stub`.

```powershell
npm run --silent benchmark:nlp -- --adapter e5-small --profile --summary
npm run --silent benchmark:nlp -- --adapter mdeberta-nli --profile --summary
npm run --silent benchmark:nlp -- --adapter minilm-nli --profile --summary
npm run --silent benchmark:nlp -- --adapter qwen3-1.7b --profile --summary
```

Compare candidate recovery, new false positives, qualifier scope, and abstention by language on approved development data before choosing a model. All four artifacts remain untested in this stage. Keep scores on their native scales and compare the final decisions and their verified evidence.
