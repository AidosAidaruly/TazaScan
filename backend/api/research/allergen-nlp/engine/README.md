# Stage 9.5 experimental NLP engine

## Module boundaries

The offline engine owns its request and proposal contracts, lifecycle, scheduling, and diagnostics. It accepts an ingredient input and never imports fixtures, labels, masks, comparison policies, or the benchmark runner. A thin local E5 runtime adapter owns explicit artifact configuration and the isolated worker. Existing source selection, preprocessing, candidate enumeration, deterministic scope, and E5 rank selection are reused. Evidence validation is shared with the historical runner. The production detector, application composition, and HTTP routes remain outside this module.

```mermaid
flowchart LR
    I[Ingredient input] --> S[Existing source selection and candidate scope]
    S --> Q[Bounded experimental scheduler]
    Q --> E[Explicit local E5 runtime and native child]
    E --> V[Response and original evidence validation]
    V --> R[Review-only proposals or explicit outcome]
```

## Contracts and pipeline

Use `createExperimentalNlpEngine(runtime, limits?)` with `createLocalE5Runtime({ artifactDir, runtimeDir })`. Call `initialize()` explicitly, inspect `readiness()`, call `analyzeIngredients({ input, signal? })`, and await `shutdown()` in `finally`. The runtime can be injected for offline model-free tests. None of these calls needs a database, server listener, or fixture identifier. `productId` is caller-supplied provenance. The existing source selector provides the exact input revision.

The engine validates input shape and source bounds before selection. It analyzes the eligible original, source-provided Russian field, or original array entries in the established priority order. It rejects competing representations and unsupported language hints. The `mul` hint retains existing research candidate behavior with an explicit limitation. This does not change rules-v2 coverage decisions. Generated translations cannot supply evidence. The existing bounds include 10,000 UTF-16 units per source, 32,000 units total, 300 array entries, and 512 enumerated candidates. The engine preserves array gaps and reports candidate and scope limitations. Negated, unclear, and invalid-evidence candidates are filtered before embedding. Ambiguous candidates retain ambiguous scope.

A semantic proposal carries `kind: semantic_proposal`, `reviewRequired: true`, an input-local candidate ID, a category, the original `anchor`, deterministic `scope` and any qualifier, model revision, configuration version, and the native cosine and category rank. The engine accepts only a complete set of in-range rankings per eligible candidate from the E5 adapter or an explicit empty or abstained response. Unknown IDs or categories, duplicate rankings, multiple selections, model-supplied scope, or scores inconsistent with the visible selection policy invalidate the response. The unchanged E5 adapter applies the actual category and confounder margin. Qualifiers must map inside the same eligible source entry. The shared evidence check verifies grapheme boundaries and exact original UTF-16 slices.

| Outcome | Interpretation |
| --- | --- |
| `proposals` | At least one review-only semantic proposal with original evidence. |
| `empty` | Successful model response with an empty prediction list. |
| `abstained` | No eligible candidate, explicit model abstention, or rankings without a selected category. |
| `insufficient_data` | No eligible ingredient source, with the existing source selector's missing, placeholder, unusable, or translation-only reason. |
| `unsupported_input` | Invalid or oversized input, competing representations, or unsupported language hint. |
| `failed` | Operational failure with an explicit reason and no returned proposals. The availability state carries the underlying terminal reason where applicable. |

Every response includes model and engine identity, source coverage, limitations, availability, rejection and abstention counts, queue wait, inference, and total duration. The engine emits no ingredient or configuration path logs. The CLI emits evidence only when explicitly invoked. Keep detailed output local. A zero-proposal result does not establish absence. The engine does not interpret cosine as a calibrated probability or clinical measure.

## Model identity and lifecycle

The runtime pins [intfloat multilingual E5 Small](../e5-feasibility.md#artifact-and-reproduction) at `614241f622f53c4eeff9890bdc4f31cfecc418b3`, and the Xenova INT8 ONNX artifact at `761b726dd34fb83930e26aab4e9ac3899aa1fa78`. The [existing manifest](../e5.ts) is the source for the three files, byte counts, SHA-256 values, tokenizer settings, and nine versioned descriptions. The parent verifies files and package versions before starting the child. The existing worker also verifies them before loading native libraries. The engine uses tokenizer `0.1.3`, ONNX Runtime `1.24.3`, CPU with four intra-op threads and one inter-op thread, a maximum of 512 tokens, and batches of up to 16. Prototype vectors and the inference session are prepared once per explicit engine instance.

`e5-initial-v1` uses the existing initial policy verbatim. A category must score at least 0.82, strictly beat the strongest rival, and lead it by at least 0.025. The rival is the best of the other categories and confounders. The model weights, descriptions, and thresholds remain unchanged. The ranked category cosine is exposed. Confounder scores are internal to the existing adapter and unavailable to proposal consumers.

Initialization has a default 60 s deadline that includes preflight and prototype preparation. Concurrent `initialize()` calls share one operation. A single request may use the child at a time. A FIFO admits eight waiting requests by default (configurable from zero to 64), with a separate 5 s queue limit. The default active inference deadline is 15 s. Each deadline uses an abort signal and a monotonic check to reject late results even when timer dispatch is delayed. Queue saturation, queue timeout, initialization timeout, inference timeout, unavailable model, worker crash, invalid response, cancellation, and shutdown have separate codes. Queued cancellation or queue timeout removes only the affected job. Active cancellation, active timeout, and invalid or failed model responses retire the session. Waiting requests then receive `model_unavailable`. Explicit shutdown settles active and queued calls with `shutdown`, terminates the child, and awaits closure. There is no implicit restart. Use a new engine instance for a new attempt.

The historical worker interface retains its default batch tracing. The experimental runtime disables accumulation of per-batch telemetry and suppresses native stderr because native errors can include local paths. It still reports sampled child peak RSS and sanitized failure reasons. Peak RSS reflects the worker’s process high-water mark at its latest reply. Startup checks do duplicate hashing to retain the original child’s artifact validation. Neither timeout values nor the smoke timings below imply a service latency target.

## Offline commands

Run from `backend/api` with the existing local research runtime and artifact paths. The CLI does not install the runtime or download weights.

```powershell
$e5RuntimeDir = Join-Path ([IO.Path]::GetTempPath()) 'TazaScan-TAZA-15-e5-runtime'
$e5ArtifactDir = Join-Path ([IO.Path]::GetTempPath()) 'TazaScan-TAZA-15-e5-761b726'
node --import tsx research/allergen-nlp/engine/cli.ts --demo --runtime-dir $e5RuntimeDir --artifact-dir $e5ArtifactDir
node --import tsx research/allergen-nlp/engine/cli.ts --smoke --runtime-dir $e5RuntimeDir --artifact-dir $e5ArtifactDir
node --import tsx research/allergen-nlp/engine/cli.ts --demo
```

Use `--input <path>` in place of `--demo` for a single JSON input of at most 128 KiB. A synthetic example follows.

```json
{"productId":"synthetic-warning","ingredients":[],"ingredientsTextOriginal":"May contain egg.","ingredientsTextOriginalLanguage":"en","ingredientsTextRu":null,"ingredientsTextTranslatedRu":null,"source":null,"dataStatus":"unverified","lastVerifiedAt":null}
```

## Native smoke observations

One local Windows CPU pass of the eight explicit demos and bounded scheduler probes used the already-installed pinned model. These small synthetic requests have different candidate counts and timing boundaries from the historical 45-fixture profiles. No inference against the historical fixtures was run.

| Input | Eligible candidates | Outcome | Inference ms | Total ms |
| --- | ---: | --- | ---: | ---: |
| `Milk.` | 1 | Direct milk proposal | 10.411 | 23.993 |
| `Whey protein.` | 3 | Direct milk on the shorter `Whey` anchor | 16.194 | 21.318 |
| `Water.` | 1 | Abstained below selection policy | 5.809 | 6.300 |
| `May contain egg.` | 1 | Precautionary egg with qualifier `May contain` at [0, 11) | 5.488 | 6.036 |
| Missing | 0 | `insufficient_data` | 0 | 0.254 |
| `Milk, соя.` with `mul` | 2 | Two direct research proposals with mixed-language limitation | 8.167 | 16.463 |
| `Milk.` with a competing Russian source | 0 | `unsupported_input` | 0 | 0.387 |
| `Coconut milk.` | 3 | Known false-positive milk proposal on `milk` | 10.291 | 10.735 |

Initialization including parent preflight, child startup, and prototype preparation took 2,499.915 ms. The worker high-water mark was 598,952 KiB (about 585 MiB). Two repeated `Milk` requests returned the identical proposal and cosine `0.8824748339576441`. Their total times were 6.794 ms and 11.452 ms. The queued request waited 6.106 ms. A third simultaneous request received `queue_saturated` with the smoke capacity set to one. No ordinary demo had an operational failure. The child PID was absent after awaited shutdown.

A second explicit worker with a 1 ms deadline returned `inference_timeout` after 5.668 ms of total wall time. A follow-up returned `model_unavailable`. The child PID was absent after cleanup. The separate demo without configured artifact paths returned `artifact_missing` at initialization and `model_unavailable` for an otherwise eligible request.

## Limitations and follow-on work

The coconut-milk result demonstrates that text and offsets can be correct while the inferred source is wrong. Derivative proposals can anchor to fragments, cue support remains language- and corpus-limited, and mixed-language proposals represent the research candidate policy only. Stage 9.6 can inspect the proposal's category, exact anchor, deterministic qualifier, and original source revision to assess source semantics and local context. These changes belong outside the ranker. A future experimental hybrid engine can compare those reviewed proposals with an independently computed rules-v2 result on the same input. Its conflict, acceptance, and fallback policy still needs explicit validation. Preserve the independent evaluation methodology and holdout boundary.

## Verification history

- `npm run test:nlp-benchmark` passed 129 tests across eight files, including the existing 99 benchmark tests and 30 new model-free engine tests. The suite exercises validation, provenance, evidence, response integrity, all outcome branches, explicit initialization, FIFO capacity and rejection, cancellation, timeouts, crash handling, and cleanup. It uses no native model or database. `npm test -- --maxWorkers=2` passed 1,183 tests across 68 files. Research and backend type checking and lint passed.
- The saved lexical report and all three E5 reports replayed successfully through the existing `loadHistory` check. The replay verified the case-level decisions, masks, and aggregate and language scores for 45 cases in each report. The frozen fixture hash is `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. The production allergens directory matches freeze commit `d78617b7e9e45db17858286bdcd063fa59e4c36e` and retains `rules-v2/eaeu-allergens-v1/demo-dictionary-v1`.
- The first test code lint found two line-broken `it.each` calls. Both passed after formatting. A first PowerShell smoke summarizer failed to parse a pipe after a `foreach` statement, before launching inference. Assigning the summary before piping fixed it. The first executed smoke exposed a late reply winning a 1 ms timeout race. The monotonic checks now reject a late reply or queue dispatch, and failed results reset accepted and abstention counts. The final bounded smoke verified timeout, cleanup, and repeatability.

`feat/TAZA-15-nlp-engine` is based on `457b8ed3f65bcf93f0366de5f8c8cc8ef2129db1`. The unstaged diff includes six modified and eight new research files, with 1,002 insertions and 41 deletions. Shared edits expose the source bounds and exact evidence check, extend the research type-check path, and provide worker cleanup and failure metadata with backwards-compatible defaults. Git whitespace validation passed for tracked and new files. Production code, the frozen fixtures, historical reports, and independent evaluation records are outside the diff.
