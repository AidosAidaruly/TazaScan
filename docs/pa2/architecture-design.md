# Architecture Design

Architecture and ADRs · [TAZA-33](https://tazascan.youtrack.cloud/issue/TAZA-33) (Done).

PA2 retains TazaScan's modular client-server architecture. The application runs rules-v2 for the exact product requested. Semantic NLP and hybrid fusion run offline. The current allergen API rejects a hybrid mode query. A future production hybrid request path requires independent evidence, scope approval, and an architecture decision. [Existing architecture](../architecture.md) · [API contract](../../backend/api/README.md#product-allergen-analysis) · [Decision records](architecture-decision-records.md)

## Components and boundaries

| ID | Component | Responsibility and current state |
| --- | --- | --- |
| C1 | Flutter consumer UI and React Admin | Product search, barcode lookup, and Product Details on Flutter. Admin handles catalog management and submission moderation. The Flutter card requests analysis independently and shows original evidence, warnings, and data limits. [Flutter screen](../../apps/mobile/lib/src/features/product/presentation/screens/product_details_screen.dart) · [Admin API client](../../apps/admin/src/features/products/api/products-api.ts) |
| C2 | Express REST API and services | Validates requests and resolves the exact product by UUID for analysis. Protected administration routes authenticate and authorize catalog changes. HTTP 200 covers analyzable and insufficient-data responses. A missing product returns 404, an operational failure returns 500, and request validation and rate limiting have their own error responses. [Product routes](../../backend/api/src/routes/product.routes.ts) · [Allergen service](../../backend/api/src/services/product-allergen-analysis.service.ts) |
| C3 | Ingredient processing and rules-v2 | Chooses source text, normalizes while retaining UTF-16 mappings, then detects five categories and distinguishes direct, precautionary, and ambiguous findings. [Detector](../../backend/api/src/allergens/rule-based-detector.ts) · [Source and evidence contract](../diploma/allergen-domain-design.md) |
| C4 | Prisma repository and PostgreSQL | Operational catalog, family grouping, submissions, accounts, and certification records. Product fields and arrays store ingredient disclosures. Analysis runs on demand. [Prisma schema](../../backend/api/prisma/schema.prisma) · [Exact-product query](../../backend/api/src/repositories/product.repository.ts) |
| C5 | Semantic NLP engine | Offline Multilingual E5 Small runtime with candidate scoring, abstention, and review-only proposals. [Engine](../../backend/api/research/allergen-nlp/engine/engine.ts) |
| C6 | Evidence validation and fusion | Experimental shared-input orchestration, original-span and scope checks, independent reference grounding, and controlled projection. [Hybrid implementation](../../backend/api/research/allergen-nlp/hybrid/controlled.ts) |
| C7 | Local annotation, data validation, and development export | Offline tooling and versioned JSONL. Source provenance, exposure, annotations, and family grouping are maintained separately from the catalog. [Dataset workflow](../diploma/allergen-dataset/README.md) |
| C8 | Comparative evaluation | Offline scoring on common inputs and assessment masks. Existing runs use synthetic development fixtures. The independent run remains planned. [Comparative benchmark](../../backend/api/research/allergen-nlp/hybrid/COMPARATIVE.md) |

The mobile and Admin clients exchange JSON with the API. Hosted deployments require HTTPS and local development supports configured local HTTP. Open Food Facts is used by controlled catalog imports and a separate research acquisition workflow. The product details analysis request reads the local catalog. [Backend deployment](../deployment-backend.md) · [Research collection](../diploma/allergen-dataset/COLLECTION-IMPORT.md)

## Views and their purpose

| View | Purpose and interpretation | Requirement trace | Artifacts |
| --- | --- | --- | --- |
| System context | Shows consumer, administrator, researcher, and external catalog boundaries. This view omits internal service calls. The research link to the platform represents local reuse of the rules code. | FR-01–03, FR-12–16 | [Source](diagrams/system-context.mmd) · [SVG](diagrams/system-context.svg) |
| UML use cases | Shows actor goals and application versus offline research scope. Actor associations express participation. The holdout use case is explicitly planned. | FR-01–20 | [Source](diagrams/use-case.mmd) · [SVG](diagrams/use-case.svg) |
| UML components | Shows the clients, REST service, rules, and data access on the application side and isolated offline research tooling. Dashed reuse is an in-process research code dependency. See ADR-001 for the microservices alternative. | FR-03–07, FR-12–16, NFR-09 | [Source](diagrams/component.mmd) · [SVG](diagrams/component.svg) |
| UML sequence | Traces the actual Product Details analysis request and outcome. Product lookup has its own request lifecycle. This sequence focuses on detector response and excludes middleware branches for malformed or rate-limited requests. | FR-03–05, FR-09–12, NFR-04, NFR-12 | [Source](diagrams/sequence.mmd) · [SVG](diagrams/sequence.svg) |
| Entity-relationship | Shows the verified catalog tables most relevant to ingredient analysis. An ER view distinguishes real foreign keys from file-based research references. | FR-03, FR-13, FR-14 | [Source](diagrams/entity-relationship.mmd) · [SVG](diagrams/entity-relationship.svg) |
| Risk assessment matrix | Maps all ten PA2 risks to their probability and impact and complements the owned register and financial estimates. | Risk planning | [Source](diagrams/risk-assessment-matrix.mmd) · [SVG](diagrams/risk-assessment-matrix.svg) · [Register](risk-register.md) |

The ER view uses the actual table names. Each family has one canonical source product, and a product can be the source for several families. Separately, a product can belong to zero or one family, and a family can have any number of members. A submission can reference zero or one created product, and multiple submissions can reference the same product at the schema level. The reviewer and certification relations are outside the focused ER view. Findings and research records are outside the PostgreSQL schema. [Family migration](../../backend/api/prisma/migrations/20260820143000_add_canonical_product_families/migration.sql) · [Submission migration](../../backend/api/prisma/migrations/20260801170000_add_product_submissions/migration.sql)

## Diagram exports

The six editable Mermaid files have matching SVG exports. The use case and component views follow UML conventions using Mermaid flowchart notation. The interaction and data views use Mermaid sequence and ER syntax. The risk view uses a block chart. For regeneration, run Mermaid CLI 11.12.0 with a local Chromium executable configured in Puppeteer's JSON when needed.

~~~powershell
mmdc -i docs/pa2/diagrams/system-context.mmd -o docs/pa2/diagrams/system-context.svg -b white
~~~
