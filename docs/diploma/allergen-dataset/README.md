# Allergen dataset research workspace

TAZA-13 prepares the annotation infrastructure for the diploma *Development of a Mobile Application for Potential Allergen Detection Based on Hybrid Food Ingredient Analysis*. The provisional design targets about 50 pilot records and 300–500 final records, with 360 preferred. The initial categories are milk, soy, egg, gluten-containing cereals, and peanut. Seek original English, Russian, and Kazakh labels where obtainable. The design awaits supervisor feedback and pilot feasibility.

| Location | Contents |
| --- | --- |
| `schema/record.v1.schema.json` | JSON Schema Draft 7 for one JSONL record, with `source` and `exposure` definitions for the sidecar manifests |
| `sources/manifest.jsonl` | Empty source-manifest template. Every nonblank line in a populated copy is one object conforming to `definitions.source`. |
| `sources/exposure-register.jsonl` | Previously exposed live products and fixture suites, plus candidates to investigate |
| `fixtures/` | Synthetic validator inputs and a worked source-manifest template. Every fixture is ineligible for experiments. |
| `curated/`, `splits/`, `results/` | Guidelines for future reviewed releases, grouped splits, and run records |
| `scripts/` | Offline JSONL validation and tests |
| [Local annotation tool](tool/README.md) | Browser-based source entry, exact evidence selection, private drafts, blind review, validation, and JSONL export |
| [Safe pilot inventory and workspace readiness](PILOT-INVENTORY.md) | Aggregate counts for separately authorized development data and the private workspace restart procedure |
| [Development collection and batch import](COLLECTION-IMPORT.md) | Bounded source acquisition, family screening, approved preparation, and synthetic import demonstration |
| [Development annotation workflow](ANNOTATION-WORKFLOW.md) | Batch navigation, exact evidence, individual proposal review, and assistance exposure |
| [Safe development benchmark export](BENCHMARK-EXPORT.md) | Authorized annotation data, separate assistance cohorts, exact evidence, and validated benchmark shards |
| [Annotation guidelines](annotation-guidelines.md) | Label decisions, evidence conventions, and human workflow |
| [Evaluation methodology](../allergen-evaluation-methodology.md) | The provisional experiment and reporting protocol |

## Source manifest

Use one row per captured representation and revision. `source_id` is an opaque stable ID. `locator` identifies the upstream record or captured package. `url` can be null for a physical label or private source. Supply `captured_on`, the exact `representation`, the `origin`, `original_language`, and separate completeness assessments for the ingredient and warning panels. Record `market`, `package_variant`, `barcode`, and `source_revision` where known. A missing panel can be recorded with `representation: "no_ingredient_text"` and `origin: "unavailable"`. For supported source kinds and a complete example shape, see the schema and the [illustrative source manifest](fixtures/source-manifest.jsonl).

Use one of `open_food_facts`, `manufacturer`, `physical_label`, `tazascan`, or `other_approved` for research captures. For TazaScan records, recover the upstream source when possible. Retain the provenance of Russian source text and of legacy arrays. Mark machine-derived translations in separately controlled provenance notes. The record schema accepts only original and source-provided evidence fields.

Set rights to `pending`, `restricted`, or `redistributable` with the applicable license, permission, or review decision in `basis`. For redistribution, record the actual attribution. Public access does not grant redistribution permission. Open Food Facts distinguishes the ODbL database, Database Contents License for individual contents, and CC BY-SA images. Check any additional packaging rights and the share-alike implications of the planned release. [Open Food Facts licensing guide](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/)

Keep original photos, restricted transcriptions, nonpublic URLs, private source manifests, and detailed annotation work outside the repository in a supervisor-approved access-controlled location. Use pseudonymous IDs such as `ann-01`. A branch or a Git ignore pattern is insufficient for restricted material. Publish cleared derivatives and aggregate summaries only under the approved policy.

## Validate locally

Run from the repository root with Node.js 24 and the existing backend development dependencies available. The validator uses the Draft 7 Ajv version already locked by backend ESLint. It reads files locally and requires no service or database access.

```powershell
node --test docs/diploma/allergen-dataset/scripts/validate.test.mjs
node docs/diploma/allergen-dataset/scripts/validate.mjs --mode illustrative --manifest docs/diploma/allergen-dataset/fixtures/source-manifest.jsonl docs/diploma/allergen-dataset/fixtures/valid.jsonl
node docs/diploma/allergen-dataset/scripts/validate.mjs --mode illustrative --manifest docs/diploma/allergen-dataset/fixtures/source-manifest.jsonl docs/diploma/allergen-dataset/fixtures/invalid.jsonl
```

The last command deliberately exits 1 and reports malformed spans, a missing qualifier, contradictory states, duplicate IDs, and group leakage. The validator accepts one or more record files in a single invocation so it can validate cross-file grouping. Modes are `working` for private annotation work, `illustrative` for examples, and `release` for reviewed records with assigned splits and a redistribution-cleared manifest. Supply a release-specific manifest containing only cleared entries with attribution. The checked-in exposure register is always loaded. Pass `--exposure <path>` to include an additional private register. Release validation checks declared rights and known links. It does not independently clear rights, identify every near-duplicate, or adjudicate labels.

## Record and register new exposure

Before using a real label for demonstrations, rule work, or tuning, add its known GTINs, product IDs, source IDs, or group IDs to the exposure register. Record the experiment, issue, or repository path that identifies the use. Use `verified` for observed exposure and `candidate` for unresolved matches. Candidates that match a record remain excluded from the holdout until investigated. Keep canonical family IDs empty when unknown. The register can include permitted fixture text for exact matching. Keep restricted text out of that public file and use an approved private register or opaque group linkage. Entire referenced fixture suites are exposed, including cases without inline text in the register.

## Start the pilot only after approval

Select one cleared or privately accessible package with a legible ingredient panel and warning area. Assign temporary research IDs and create the source entry before transcription. Validate the saved draft in `working` mode using the private manifest. Apply the [human annotation workflow](annotation-guidelines.md#human-annotation-workflow) before marking the record reviewed. Keep pilot records in development or outside the eventual release. No real samples have been collected or annotated in this workspace.

Practice with synthetic fixtures before starting the pilot. From the repository root, run `node docs/diploma/allergen-dataset/tool/server.mjs --demo` and open `http://127.0.0.1:4313`. For approved pilot work, create a separate access-controlled directory outside Git and pass it to `--workspace`. The tool records assessments and review history locally, validates working JSONL, and keeps pilot splits unassigned. [Setup and annotation workflow](tool/README.md)
