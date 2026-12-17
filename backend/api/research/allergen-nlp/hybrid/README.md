# TAZA-16 Stage 10.2 · Experimental hybrid engine foundation

The foundation invokes frozen rules-v2 and the experimental Stage 9.5 semantic detector on one immutable ingredient snapshot. It keeps their outputs independent and checks result identities at the orchestration boundary. Rule findings remain native and semantic output remains review-only. Every result declares `fusion: 'not_implemented'`. There is no hybrid findings list or scoring projection.

## Boundaries

| Module | Responsibility |
| --- | --- |
| `contracts.ts` | Input, detector ports, phase outcomes, integrity faults, coverage, diagnostics, and foundation/snapshot versions |
| `snapshot.ts` | Validate stored input, preserve its values, select sources, establish identity, and freeze owned data |
| `engine.ts` | Orchestrate injected detectors, associate results with their request, and handle failures and cancellation |
| `engine.test.ts` | Synthetic model-free tests and reproducible demonstrations |

The ports are compatible with `analyzeAllergensWithRules(input)` and `createExperimentalNlpEngine(...).analyzeIngredients({ input, signal })`. The caller owns detector setup and runtime lifecycle. The core uses the production source selector and the existing Stage 9.5 input schema and source budgets. The Stage 9.5 schema was exported without changing its validation. The research TypeScript project includes the new directory.

```mermaid
flowchart LR
    Input["Stored values and optional quality metadata"] --> Snapshot["Immutable snapshot"]
    Snapshot --> Rules["Injected frozen rules-v2"]
    Snapshot --> Semantic["Injected semantic detector and existing scheduler"]
    Rules --> Integrity["Independent identity checks"]
    Semantic --> Integrity
    Integrity --> Native["Native rule phase"]
    Integrity --> Raw["Review-only semantic phase"]
    Integrity --> Status["Foundation status, coverage and diagnostics"]
```

## Snapshot and identity

The constructor validates the shared input shape and existing research limits. It rejects overlong arrays before schema parsing and avoids copying large text strings. It preserves the original strings, stored language hint, source-provided Russian text, generated Russian translation, array indexes and blank entries, provenance, verification status, and timestamp. No normalization, trimming, or source repair is applied to the snapshot.

The source selector computes the existing native SHA-256 input revision. That revision describes the stored ingredient values and provenance and excludes product ID. The hybrid snapshot identity is lowercase SHA-256 over the UTF-8 encoding of this fixed JSON tuple:

```text
["hybrid-snapshot-v1", productId, inputRevision, ingredientCompleteness, warningCompleteness, sourceConflict]
```

Completeness is `complete`, `partial`, or `unknown`. Conflict is `none`, `unverified`, `confirmed`, or `unknown`. Omitted quality fields become `unknown`. These fields record supplied research metadata and do not override either detector’s source eligibility. Similar representations do not establish verified equivalence. Presence of ingredient text does not establish warning completeness.

Schema parsing allocates a bounded array and copies metadata. The constructor recursively freezes the owned input, array, quality and selection objects, including selected entries and source references. Caller-owned data is untouched. Both detector ports receive the same immutable input instance, even when the caller edits its own values after invocation.

## Execution, identity and coverage

Rules run immediately. The semantic port is then invoked independently of the presence of rule findings, rule status, or a rule exception. There is no additional queue, per-request model process, retry, or foundation deadline. The existing semantic engine decides input eligibility and retains ownership of queue and inference deadlines.

Phase results preserve original rule findings and grouped evidence and preserve semantic proposals, coverage, readiness, reasons, and diagnostics. A returned rule/semantic phase carries a locally bound snapshot ID. Native detector result identity is checked against the snapshot’s product ID, native input revision, and expected method/configuration. The rule phase checks rules mode and methodology, including finding attribution. The semantic phase checks engine and model configuration plus proposal version and review markers. The native ports do not echo the supplemental quality tuple, so its association comes from the invocation closure, not independent attestation by either detector. A mismatch quarantines that phase and keeps any independently valid result. Detector outputs are copied before exposure.

The foundation makes no new span or qualifier-linkage decisions. Exact original slices, scope alignment between engines, and occurrence-to-qualifier linkage across native groups belong to Stage 10.3. The existing detectors continue to run their own evidence checks. Generated translations remain outside their original-evidence fields.

| Outcome | Meaning |
| --- | --- |
| Returned | The detector returned a result with matching identity. Its native status still distinguishes findings, empty output, review, insufficient data, or abstention. |
| Unsupported | The semantic detector declined the input under its own policy. Early rejections can lack a native fingerprint. Record those as identity unavailable. |
| Skipped | The snapshot was invalid or caller cancellation prevented invocation. |
| Failed | Preserve the semantic operational code and raw failure when available. Unexpected port exceptions produce a generic code. |
| Invalid identity | Quarantine the result. A matching result from the other port remains available. |
| Cancelled | Forward the caller signal, stop awaiting the abandoned result, and discard late completions. A completed native result may remain as internal data on the cancelled response. |

`phases_returned` describes orchestration, including insufficient, unsupported, or abstained detector outcomes. It does not establish that both methods analyzed usable evidence. `native_fallback` means the valid native result was retained despite an operational semantic failure. A semantic integrity fault with valid rules remains `integrity_fault` and exposes native fallback availability in diagnostics. Invalid or failed rules are never silently replaced by semantic output. Runtime cancellation caused by the caller is separate from a semantic failure.

Coverage retains each detector’s original object when available, the semantic engine’s effective eligibility, and whether the two reported source fields differ. Field equality does not establish equal clauses, scope or coverage. The taxonomy has 14 registered categories and the current detectors are limited to five. The foundation does not add languages or categories. Its diagnostics record invocation, phase timings, total time, and native fallback. It emits no telemetry and does not log ingredient strings, exception messages, or runtime paths.

## Synthetic demonstrations

These cases exercise the real rule detector and either the Stage 9.5 engine with an injected fake runtime or a typed semantic stub. They report software behavior rather than measured E5 performance.

| Case in `engine.test.ts` | Verified outcome |
| --- | --- |
| `Milk. May contain egg.` | Both ports receive the same frozen input. Native grouped evidence and raw semantic proposals are retained. |
| `Sugar` | The native result is empty and semantic analysis still runs. Even a deliberately unsupported simulated milk proposal remains review-only. |
| Model abstention on `Milk` | The Stage 9.5 abstention reason remains visible and the native finding remains intact. |
| Semantic runtime failure | The native result is available as fallback, with a separate failure state and reason. |
| Semantic result reports the wrong revision | The semantic phase is quarantined. The rule phase remains eligible. |
| Original `Lait` with source-provided `Молоко` | Rules retain native Russian fallback and review status. NLP independently declines competing sources. |

## Verification and reproduction

From `backend/api`, using the existing installation:

```powershell
npx --no-install vitest run research/allergen-nlp/hybrid/engine.test.ts
npm run test:nlp-benchmark
npm run typecheck:nlp-benchmark
npm run typecheck
npm run lint:nlp-benchmark
npm run lint
npm test -- --maxWorkers=2
```

The first test run found an assertion that checked the semantic request envelope instead of the frozen input. The first research type check rejected an intentionally incompatible runtime configuration fixture at compile time. The tests now check the input itself and simulate a configuration mismatch at the port boundary. Neither correction changed detector behavior.

Final verification passed 23 foundation tests, 169 targeted research tests across 10 files, and 1,223 standard backend tests across 70 files with `--maxWorkers=2`. Both TypeScript checks, both lint commands, and tracked and untracked Git whitespace checks passed.

Historical compatibility was verified model-free through `loadHistory` on the existing four saved reports in the local `TazaScan-TAZA-15-e5-runtime` temporary directory. Lexical control and each of the three E5 configurations replayed all 45 rows, preserving 506 assessable cells and fixture SHA-256 `b5f3bf4177f6ab2771a3b1e37d2ff7ec27b22598e8eba0fcd8ff7e70f94a7b57`. The following replay uses the saved outputs. It does not start the native process:

```powershell
@'
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { fixtures } = require('./research/allergen-nlp/fixtures.ts');
const { loadHistory } = require('./research/allergen-nlp/model-selection-history.ts');
const { lexicalAdapter } = require('./research/allergen-nlp/adapters.ts');
const { createE5Adapter, e5Policies } = require('./research/allergen-nlp/e5.ts');
const dir = join(tmpdir(), 'TazaScan-TAZA-15-e5-runtime');
(async () => {
  const configs = [['lexical', lexicalAdapter], ...Object.keys(e5Policies).map(policy =>
    ['e5-' + policy, createE5Adapter(async () => { throw new Error('Model inference is disabled'); }, policy)])];
  for (const [name, adapter] of configs) {
    const replay = await loadHistory(join(dir, name + '.json'), fixtures, adapter);
    console.log(name, replay.rows.length);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
'@ | node --import tsx
```

From the repository root, the production freeze check returned an empty diff against `d78617b7e9e45db17858286bdcd063fa59e4c36e`:

```powershell
git diff --exit-code d78617b7e9e45db17858286bdcd063fa59e4c36e HEAD -- backend/api/src/allergens
git diff --check
foreach ($hybridFile in (git ls-files --others --exclude-standard -- backend/api/research/allergen-nlp/hybrid)) {
  git -c core.autocrlf=false diff --no-index --check -- /dev/null $hybridFile
}
git status --short --branch --untracked-files=all
```

The native method remains `rules-v2/eaeu-allergens-v1/demo-dictionary-v1`. No historical inference was rerun, no native smoke run was performed, and no private data was accessed.

## Review state

Stage 10.3 owns phase-aware context validation, original evidence reconciliation, occurrence clustering, conflict policy, semantic promotion criteria, and the experimental typed projection. Stage 10.2 measures orchestration behavior only.

Branch `feat/TAZA-16-hybrid-foundation` is based on `a63bfd5b228c53279b743ec3765085575f774415`. The unstaged diff includes seven files with 746 insertions and three deletions when untracked files are counted. Modified files are `engine/engine.ts` and `tsconfig.json`. New files are this directory’s `contracts.ts`, `snapshot.ts`, `engine.ts`, `engine.test.ts`, and `README.md`. The production application, historical fixtures and results, and dataset methodology are outside the diff.
