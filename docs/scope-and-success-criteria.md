# Scope and Success Criteria

PA1 scopes a five-category allergen detector and a controlled comparison of detection methods within the existing TazaScan platform. Barcode lookup, product search, nutrition, and catalog administration provide the application context. The capstone uses a 10-week, 150-hour course allowance. [Project charter](project-charter.md)

## In scope

| ID | Component | Repository or research status |
| --- | --- | --- |
| IS-01 | Product identification by barcode or search | Implemented in the application. |
| IS-02 | Ingredient selection, normalization, and preprocessing | Implemented in the application detector. Original source representations remain available for evidence. |
| IS-03 | Rule-based detection with dictionaries and scope rules | Implemented as rules-v2. |
| IS-04 | Contextual or semantic NLP detection | Experimental offline implementation. Configuration selection remains open. |
| IS-05 | Hybrid combination through evidence fusion | Experimental offline implementation. Production integration depends on evidence and approval. |
| IS-06 | Ingredient-level evidence | The application reports original text and UTF-16 spans. The experimental path applies independent evidence checks. |
| IS-07 | Direct and precautionary statements | Implemented, with separate handling of ambiguous wording. |
| IS-08 | Missing or incomplete ingredient information | The application reports insufficient data or needs review as applicable. |
| IS-09 | Flutter Product Details integration | The product workflow requests and displays the rules-v2 result. |
| IS-10 | Dataset acquisition, human annotation, and verification | Schema, validator, annotation interface, and development export are available. Real pilot acquisition is ongoing. |
| IS-11 | Comparative evaluation | Synthetic development comparisons are documented. Reviewed-real-data and independent evaluation are pending. |
| IS-12 | Implementation, testing, and reproducibility documentation | Existing technical and research documentation provides the traceable baseline. Final experimental and demonstration material remains a project deliverable. |

[Allergen design and integration](diploma/allergen-domain-design.md) · [Offline NLP benchmark](../backend/api/research/allergen-nlp/README.md) · [Dataset workflow](diploma/allergen-dataset/README.md)

## MVP categories

| PA1 ID | Category | Runtime ID | Illustrative PA1 terminology |
| --- | --- | --- | --- |
| A-01 | Milk | `milk` | Milk powder, whey, casein |
| A-02 | Egg | `egg` | Egg powder, egg white, ovalbumin |
| A-03 | Soy | `soy` | Soy protein, soybean flour, soy lecithin |
| A-04 | Peanut | `peanut` | Peanuts, peanut flour, peanut butter |
| A-05 | Gluten-containing cereals | `gluten_cereals` | Wheat, barley, rye |

The examples illustrate the scope of the PA1 report. The versioned dictionary and scope rules determine actual behavior. The wider regulatory reference registry has 14 categories and a separate phenylalanine-source notice. Runtime matching covers the five categories with limited English, Russian, and Kazakh vocabulary and statement patterns. [Detector documentation](diploma/allergen-domain-design.md) · [Rule dictionary](../backend/api/src/allergens/allergen-dictionary.ts)

## Out of scope

| ID | Exclusion | Reason |
| --- | --- | --- |
| OS-01 | Medical diagnosis | Requires clinical expertise and validation. |
| OS-02 | Guaranteed product safety classification | Ingredient information alone cannot establish safety. |
| OS-03 | Laboratory allergen testing | Requires physical samples and specialized equipment. |
| OS-04 | Prediction of undeclared manufacturing cross-contact | Ingredient text does not supply that evidence. |
| OS-05 | Full regulatory allergen coverage | Exceeds the five-category MVP and study design. |
| OS-06 | OCR-based ingredient recognition as a research endpoint | The comparison begins with available ingredient text. Existing OCR-assisted workflows remain part of the application. |
| OS-07 | Personalized medical or dietary recommendations and comprehensive medical profiles | Outside the informational workflow and comparison task. |
| OS-08 | Redesign of nutritional scoring | Existing scoring is a separate application function. |
| OS-09 | Monetization and subscriptions | Outside the objectives of PA1. |
| OS-10 | Large-scale international catalog expansion | Exceeds the time and research resources available. |

## Constraints and risks

One student is responsible for engineering, data preparation, evaluation, and documentation. Product data may be missing, outdated, or incomplete. Dataset rights, family deduplication, annotation consistency, and independent review constrain usable sample size. Terminology coverage and performance may differ across languages. NLP runtime requirements must fit available hardware. The comparison measures ingredient-text findings and has no clinical endpoint. [Data and validity plan](evaluation-plan.md) · [Application limitations](../README.md#current-limitations)

## Success criteria

Criteria are targets for course-end verification. Repository evidence of an implementation or automated check does not by itself establish completion of an academic acceptance criterion.

| ID | Criterion | PA1 target | Verification |
| --- | --- | --- | --- |
| SC-01 | Allergen coverage | Five selected categories | Functional tests of the documented categories. |
| SC-02 | Detection approaches | Rule-based, NLP-based, and hybrid implementations | Implementation review covering the integrated baseline and offline research paths. |
| SC-03 | Mobile integration | Results accessible through the existing product workflow | End-to-end workflow test. |
| SC-04 | Ingredient evidence | Supporting ingredient evidence for every reported detection | Functional and evidence-correctness checks. |
| SC-05 | Precautionary information | Separate direct evidence and possible traces | Scenario tests with verified scope and qualifiers. |
| SC-06 | Missing ingredient information | Explicit insufficient-data status | Tests of missing or unusable input. |
| SC-07 | Pilot dataset | 50 verified product families | Dataset review, including declared family identity, provenance, and human review. Target pending. |
| SC-08 | Extended evaluation dataset | Proposed 360 product families, subject to approval | Verify dataset eligibility and grouping. Target pending. |
| SC-09 | Experimental metrics | Precision, recall, F1, and ingredient evidence correctness reported | Comparative evaluation on approved data. Independent results pending. |
| SC-10 | Critical functional tests | 100% of predefined critical cases pass | Review results against a frozen list of cases. This target is not a code-coverage percentage. |
| SC-11 | Reproducibility | Documented dataset version, configuration, and procedure | Review the reproducibility record and instructions. |
| SC-12 | Technical documentation | Architecture, implementation, testing, and limitations documented | Documentation review. |

Completion requires implemented, tested, and documented work within the agreed scope, plus an evaluation report that discloses open issues. Expected deliverables also include the final diploma report and demonstration. A reproducible neutral or negative result can satisfy the research objective. The supervisor must confirm the final study targets and detailed acceptance thresholds. Clinical validation and commercial readiness are outside these criteria. [Evaluation plan](evaluation-plan.md)
