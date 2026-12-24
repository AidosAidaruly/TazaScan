# Software Requirements Specification

SRS and backlog · [TAZA-32](https://tazascan.youtrack.cloud/issue/TAZA-32) (Done).

PA2 report §2 defines twenty functional requirements and twelve non-functional requirements. The criteria below retain the report's wording and acceptance identifiers. M means Must Have and S means Should Have. An acceptance ID identifies a scenario in the academic plan. The linked repository tests give current evidence where available, and can cover multiple IDs. The test record and the verification plan distinguish verified behavior from open acceptance work. [PA1 proposal](../project-proposal.md) · [PoC verification](proof-of-concept.md) · [Verification plan](verification-and-evaluation-plan.md)

## Functional requirements

| ID | Requirement | Priority | Acceptance Criterion | Test |
| --- | --- | --- | --- | --- |
| FR-01 | Barcode scanning | M | Valid catalog barcode returns the matching product. | FT-01 |
| FR-02 | Product search | M | Supported search queries return expected catalog matches. | FT-02 |
| FR-03 | Ingredient retrieval | M | Correct ingredient disclosure is retrieved for the selected product. | FT-03 |
| FR-04 | Preprocessing | M | Normalized text retains mapping to original evidence. | FT-04 |
| FR-05 | Rule-based detection | M | Positive and negative reference fixtures produce expected findings. | FT-05 |
| FR-06 | NLP detection | M | Valid inputs produce structured semantic proposals. | FT-06 |
| FR-07 | Hybrid fusion | M | Supported proposals are combined and unsupported promotions rejected. | FT-07 |
| FR-08 | Allergen coverage | M | Detection supports all five target allergen categories. | FT-08 |
| FR-09 | Evidence extraction | M | Reported positive findings contain traceable original evidence. | FT-09 |
| FR-10 | Statement classification | M | Declared and precautionary findings remain distinct. | FT-10 |
| FR-11 | Missing ingredients | M | Empty or unusable disclosure returns an explicit insufficient-data status. | FT-11 |
| FR-12 | Result presentation | M | Product interface displays detection results, evidence, and warnings. | FT-12 |
| FR-13 | Catalog administration | M | Authorized administrators can create and update ingredient records. | FT-13 |
| FR-14 | Dataset management | M | Valid records can be exported with annotations, grouping, and provenance. | FT-14 |
| FR-15 | Comparative evaluation | M | All methods process the same held-out records. | FT-15 |
| FR-16 | Evaluation metrics | M | Evaluation outputs Precision, Recall, F1, evidence correctness, and latency. | FT-16 |
| FR-17 | Multilingual processing | S | Russian and Kazakh reference fixtures are processed. | FT-17 |
| FR-18 | Error analysis | S | Incorrect findings can be grouped by error category. | FT-18 |
| FR-19 | Configuration management | M | Evaluation runs record identifiable method configurations. | FT-19 |
| FR-20 | Unknown product | S | Unknown barcode returns an informative fallback. | FT-20 |

## Non-functional requirements

| ID | Attribute | Acceptance Criterion | Priority | Test |
| --- | --- | --- | --- | --- |
| NFR-01 | Performance | Rule-based detection P95 latency ≤ 500 ms. | M | NFT-01 |
| NFR-02 | Performance | Hybrid detection P95 latency ≤ 2 seconds. | S | NFT-02 |
| NFR-03 | Reliability | All critical acceptance tests pass. | M | NFT-03 |
| NFR-04 | Fault tolerance | Malformed inputs cause no unhandled exceptions. | M | NFT-04 |
| NFR-05 | Security | Unauthorized administrative requests are rejected. | M | NFT-05 |
| NFR-06 | Data protection | Repository secret checks identify no committed credentials or API keys. | M | NFT-06 |
| NFR-07 | Usability | Reference UI scenarios display results, evidence, and warnings correctly. | M | NFT-07 |
| NFR-08 | Localization | New allergen interface labels support Russian and Kazakh. | S | NFT-08 |
| NFR-09 | Maintainability | Rules, NLP, and fusion components are independently testable. | M | NFT-09 |
| NFR-10 | Reproducibility | Identical controlled evaluation runs reproduce classification metrics. | M | NFT-10 |
| NFR-11 | Data integrity | No research group overlaps development and held-out partitions. | M | NFT-11 |
| NFR-12 | Explainability | All reported positive findings have valid original evidence. | M | NFT-12 |

The P95 thresholds are proposed targets. Neither aggregate test-suite duration nor a previously reported synthetic runtime establishes acceptance of these thresholds. FT-06 and FT-07 concern the offline prototype. FT-15 and the final FT-16 metrics depend on an approved independent protocol.

## Traceability

C1–C8 refer to the [architecture components](architecture-design.md#components-and-boundaries). PB-14 covers all mandatory requirements for delivery in addition to the primary mappings below. [Product backlog](product-backlog.md)

| Requirement | Acceptance | Backlog | Architecture | Evidence status | Repository or plan evidence |
| --- | --- | --- | --- | --- | --- |
| FR-01 | FT-01 | PB-01 | C1, C2, C4 | Implemented | [Flutter scanner tests](../../apps/mobile/test/features/scanner/presentation/scanner_screen_test.dart) |
| FR-02 | FT-02 | PB-01 | C1, C2, C4 | Implemented | [Search screen tests](../../apps/mobile/test/features/product_search/presentation/product_search_screen_test.dart) |
| FR-03 | FT-03 | PB-02 | C2, C4 | Implemented | [Exact-product HTTP tests](../../backend/api/src/routes/product-allergen-analysis.routes.test.ts) |
| FR-04 | FT-04 | PB-03 | C3 | Implemented | [Normalization tests](../../backend/api/src/allergens/ingredient-preprocessing.test.ts) |
| FR-05 | FT-05 | PB-04 | C3 | Implemented | [Detector tests](../../backend/api/src/allergens/rule-based-detector.test.ts) |
| FR-06 | FT-06 | PB-06 | C5 | Experimental | [Semantic engine tests](../../backend/api/research/allergen-nlp/engine/engine.test.ts) |
| FR-07 | FT-07 | PB-07 | C6 | Experimental | [Controlled fusion tests](../../backend/api/research/allergen-nlp/hybrid/controlled.test.ts) |
| FR-08 | FT-08 | PB-04 | C3 | Implemented | [Detector tests](../../backend/api/src/allergens/rule-based-detector.test.ts) |
| FR-09 | FT-09 | PB-08 | C3, C6 | Implemented in rules; research checks available | [Exact-product HTTP tests](../../backend/api/src/routes/product-allergen-analysis.routes.test.ts) |
| FR-10 | FT-10 | PB-08 | C3, C6 | Implemented in rules; research checks available | [Controlled fusion tests](../../backend/api/research/allergen-nlp/hybrid/controlled.test.ts) |
| FR-11 | FT-11 | PB-08 | C3, C5 | Implemented | [Exact-product HTTP tests](../../backend/api/src/routes/product-allergen-analysis.routes.test.ts) |
| FR-12 | FT-12 | PB-09 | C1, C2 | Implemented for rules-v2 | [Flutter allergen UI tests](../../apps/mobile/test/features/product/presentation/product_allergen_analysis_test.dart) |
| FR-13 | FT-13 | PB-02 | C1, C2, C4 | Implemented | [Admin product client tests](../../apps/admin/src/features/products/api/products-api.test.ts) |
| FR-14 | FT-14 | PB-05 | C7 | Implemented tooling; approved real-data workflow still in progress | [Export tests](../diploma/allergen-dataset/scripts/benchmark-export.test.mjs) |
| FR-15 | FT-15 | PB-12 | C7, C8 | Planned independent evaluation | [Grouped split specification](../diploma/allergen-dataset/splits/README.md) |
| FR-16 | FT-16 | PB-12 | C8 | Synthetic tooling available; independent results pending | [Comparison tests](../../backend/api/research/allergen-nlp/hybrid/comparative.test.ts) |
| FR-17 | FT-17 | PB-03 | C3, C5 | Partial; finite vocabulary and synthetic coverage | [Detector tests](../../backend/api/src/allergens/rule-based-detector.test.ts) |
| FR-18 | FT-18 | PB-13 | C8 | Experimental diagnostics; independent error analysis planned | [Diagnostics and failure attribution](../../backend/api/research/allergen-nlp/diagnostics/MULTILINGUAL.md) |
| FR-19 | FT-19 | PB-11 | C5, C6, C8 | Implemented research metadata; final freeze pending | [Benchmark runner](../../backend/api/research/allergen-nlp/hybrid/comparative-cli.ts) |
| FR-20 | FT-20 | PB-01 | C1, C2 | Implemented | [Flutter scanner tests](../../apps/mobile/test/features/scanner/presentation/scanner_screen_test.dart) |
| NFR-01 | NFT-01 | PB-10 | C3 | Threshold unverified | [Verification and evaluation plan](verification-and-evaluation-plan.md) |
| NFR-02 | NFT-02 | PB-10 | C5, C6 | Threshold unverified | [Verification and evaluation plan](verification-and-evaluation-plan.md) |
| NFR-03 | NFT-03 | PB-10 | C1–C8 | Partial verification; full acceptance pending | [PoC test record](proof-of-concept.md) |
| NFR-04 | NFT-04 | PB-10 | C2, C3, C5, C6 | Partial verification across HTTP and research | [Exact-product HTTP tests](../../backend/api/src/routes/product-allergen-analysis.routes.test.ts) · [Semantic engine tests](../../backend/api/research/allergen-nlp/engine/engine.test.ts) |
| NFR-05 | NFT-05 | PB-10 | C1, C2 | Implemented guard; final verification pending | [Protected product routes](../../backend/api/src/routes/product.routes.ts) · [Authentication middleware tests](../../backend/api/src/middleware/authentication.test.ts) |
| NFR-06 | NFT-06 | PB-10 | C7 | Repository-wide submission check pending | [Verification and evaluation plan](verification-and-evaluation-plan.md) |
| NFR-07 | NFT-07 | PB-09 | C1 | Implemented UI; manual acceptance pending | [Flutter allergen UI tests](../../apps/mobile/test/features/product/presentation/product_allergen_analysis_test.dart) |
| NFR-08 | NFT-08 | PB-09 | C1 | Implemented UI; terminology review pending | [Flutter allergen UI tests](../../apps/mobile/test/features/product/presentation/product_allergen_analysis_test.dart) |
| NFR-09 | NFT-09 | PB-07 | C3, C5, C6 | Independently testable | [PoC test record](proof-of-concept.md) |
| NFR-10 | NFT-10 | PB-11 | C8 | Synthetic checks available; confirm on frozen configuration | [Comparison tests](../../backend/api/research/allergen-nlp/hybrid/comparative.test.ts) |
| NFR-11 | NFT-11 | PB-05 | C7 | Validation capable; final split pending | [Grouped split specification](../diploma/allergen-dataset/splits/README.md) |
| NFR-12 | NFT-12 | PB-08 | C3, C6 | Implemented evidence checks; final evidence acceptance pending | [Exact-product HTTP tests](../../backend/api/src/routes/product-allergen-analysis.routes.test.ts) · [Controlled fusion tests](../../backend/api/research/allergen-nlp/hybrid/controlled.test.ts) |
