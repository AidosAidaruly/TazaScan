# Proof of Concept

PoC and UX evidence · [TAZA-34](https://tazascan.youtrack.cloud/issue/TAZA-34) (Done for documentation).

The main technical risk is combining semantic proposals with deterministic allergen findings while keeping each accepted occurrence traceable to the original disclosure. The existing offline PoC demonstrates evidence-preserving combination, statement separation, and rejection of unsupported proposals. Production still serves the rules-v2 result. [Architecture](architecture-design.md)

## Implementation evidence

| Function | Implementation and test evidence |
| --- | --- |
| Source selection and offset mapping | [Source selection](../../backend/api/src/allergens/ingredient-source.ts) · [Preprocessor](../../backend/api/src/allergens/ingredient-preprocessing.ts) |
| Production baseline | [Rules-v2 detector](../../backend/api/src/allergens/rule-based-detector.ts) · [HTTP tests](../../backend/api/src/routes/product-allergen-analysis.routes.test.ts) |
| Semantic candidate analysis | [Offline engine](../../backend/api/research/allergen-nlp/engine/engine.ts) · [Engine tests](../../backend/api/research/allergen-nlp/engine/engine.test.ts) |
| Original evidence and statement scope | [Research validator](../../backend/api/research/allergen-nlp/validation/validator.ts) · [Grounding](../../backend/api/research/allergen-nlp/hybrid/grounding.ts) |
| Shared snapshot and experimental fusion | [Snapshot](../../backend/api/research/allergen-nlp/hybrid/snapshot.ts) · [Fusion](../../backend/api/research/allergen-nlp/hybrid/fusion.ts) · [Controlled policy](../../backend/api/research/allergen-nlp/hybrid/controlled.ts) · [Controlled policy tests](../../backend/api/research/allergen-nlp/hybrid/controlled.test.ts) |

## Verified audit record

Preserved PA2 evidence for revision `7f2514dc024182774c8895263f64d7d02c0a0b18`. The audit ran on Windows with Node.js 24.11.1 and Vitest 4.1.12. No application tests were rerun for the documentation commit.

| Suite | Files | Passed | Failed | Skipped | Runner time |
| --- | --- | --- | --- | --- | --- |
| Rules, preprocessing, API, selected import tests | 9 | 188 | 0 | 0 | 4.27 s |
| Offline NLP and hybrid research | 16 | 246 | 0 | 0 | 3.77 s |
| Dataset validation (Node test runner) | 1 | 35 | 0 | 0 | 0.55 s |
| Total | 26 | 469 | 0 | 0 | 8.59 s, sum of runner durations |

Durations are suite-level measurements. They do not measure request P95 latency. Tests with injected proposals establish behavior of the integration and validation policies. They do not establish model accuracy.

## Reproduction

From `backend/api` with existing backend dependencies installed:

~~~powershell
node node_modules/vitest/vitest.mjs run src/allergens src/routes/product-allergen-analysis.routes.test.ts src/importers/open-food-facts-ingredients.test.ts src/importers/ingredient-translation-ru.test.ts --maxWorkers=2 --no-cache
node node_modules/vitest/vitest.mjs run research/allergen-nlp --maxWorkers=2 --no-cache
npm run --silent benchmark:nlp -- --adapter lexical --summary
node --import tsx research/allergen-nlp/hybrid/comparative-cli.ts
~~~

From the repository root:

~~~powershell
node --test --test-reporter=spec docs/diploma/allergen-dataset/scripts/validate.test.mjs
~~~

The case named “distinguishes reference-backed retrieval from new typed recovery” in `controlled.test.ts` demonstrates a synthetic caseinate proposal attached to independently supported milk evidence. Another case preserves warning qualifiers across repeated soy mentions.

The audit's lexical runner operated on 45 synthetic fixtures. The comparative runner processed those same fixtures without native inference and reported `native-unavailable`. For fresh native inference, provision both paths using the [pinned E5 artifact and runtime instructions](../../backend/api/research/allergen-nlp/e5-feasibility.md). From `backend/api`, run the commands below with both variables pointing to the existing verified directories.

~~~powershell
node --import tsx research/allergen-nlp/engine/cli.ts --demo --artifact-dir $artifacts --runtime-dir $runtime
node --import tsx research/allergen-nlp/hybrid/comparative-cli.ts --artifact-dir $artifacts --runtime-dir $runtime
~~~

The comparative CLI should report `fresh-pinned-native` for a live run. The full controlled benchmark uses the separate [Stage 10.4.2d reproduction protocol](../../backend/api/research/allergen-nlp/hybrid/FUSION-V2.md). Use synthetic inputs only for the PA2 demo.

## Interpretation

| Configuration | Typed F1-score |
| --- | --- |
| Rules-v2 baseline | 82.8% |
| Deterministic reference extension | 84.7% |
| Controlled hybrid fusion | 84.7% |

These are previously tracked Stage 10.4.2d measurements on 45 exposed synthetic development fixtures, with 506 assessed cells and 34 positive typed cells. Controlled fusion recovered **zero uniquely correct typed cells beyond the deterministic reference extension**. The PoC demonstrates combination, attribution, original evidence, separate statement types, and safe handling of missing input. Independent detection performance, usable native latency, and suitability for production remain open. [Controlled fusion report](../../backend/api/research/allergen-nlp/hybrid/FUSION-V2.md) · [Independent evaluation plan](verification-and-evaluation-plan.md)
