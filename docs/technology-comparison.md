# Technology Comparison and Justification

PA1 compares alternatives against existing-system compatibility, development effort, maintainability, extensibility, performance, reliability, integration, documentation, tooling, and reproducibility. The effort and compatibility ratings below are judgments for an individual 10-week capstone extending TazaScan. They do not rank the technologies universally. [Project charter](project-charter.md) · [Existing architecture](architecture.md)

## Mobile framework

| Criterion | Flutter | React Native | Native development |
| --- | --- | --- | --- |
| Language | Dart | JavaScript or TypeScript | Kotlin and Swift for separate platform apps |
| Cross-platform delivery | Shared framework and UI | Shared JavaScript framework with platform integration | Separate platform implementations |
| UI consistency | Shared widgets aid consistency | Platform behavior needs review | Platform-specific UI |
| Barcode and REST integration | Available | Available | Available through platform APIs and libraries |
| Effort and compatibility | Moderate effort, already integrated | Moderate for a new app, migration for TazaScan | Higher effort for two platforms and migration |

Retain Flutter [19] to reuse the barcode workflow, localization, asynchronous REST client, and existing Product Details UI. The capstone work can focus on the analysis and evidence presentation. [Flutter manifest](../apps/mobile/pubspec.yaml)

## Backend platform

| Criterion | Node.js + Express + TypeScript | Python + FastAPI | Java + Spring Boot |
| --- | --- | --- | --- |
| REST and language | JavaScript runtime and TypeScript application code | Python with type annotations | Java with static typing |
| NLP ecosystem | Adequate for the isolated ONNX benchmark runtime | Extensive tooling for research and training | Libraries and model integration are available |
| Relative effort | Existing handlers, services, contracts, and tests | Can support isolated research and would need integration for API use | Larger platform migration for this codebase |
| PA1 suitability | High for the existing API | Suitable for research when independently justified | Plausible alternative with a migration cost |

Retain Node.js [20], Express [21], and TypeScript [22]. The allergen endpoint reuses the existing repository and service boundaries. Python remains a research option, and the application has no requirement for a Python service. [Backend manifest](../backend/api/package.json) · [API contract](../backend/api/README.md#product-allergen-analysis)

## Data storage

| Criterion | PostgreSQL | MySQL | MongoDB |
| --- | --- | --- | --- |
| Data model | Relational | Relational | Document-oriented |
| Relationships and transactions | Relational constraints and transactions | Relational constraints and transactions | References or embedding, with transactions available |
| Semi-structured data | JSON and JSONB | JSON | Native document format |
| Schema approach | Strong relational schema | Strong relational schema | Configurable validation |
| Existing system fit | Current product store | Migration | Data-model redesign |

Retain PostgreSQL [23] for product identity, catalog relationships, and transactional moderation. Production analysis reads the stored disclosure at request time. The research JSONL data follows a separate, versioned workflow. [Prisma schema](../backend/api/prisma/schema.prisma) · [Research dataset](diploma/allergen-dataset/README.md)

## Database access

| Criterion | Prisma | TypeORM | Raw SQL |
| --- | --- | --- | --- |
| TypeScript and query typing | Generated client aligned to the schema | TypeScript-friendly entities and query builders | Query and result typing requires additional work |
| Schema changes | Migration tooling | Migration tooling | Manual or external migration tooling |
| Query flexibility | ORM queries plus raw SQL where needed | ORM queries plus raw SQL where needed | Direct SQL control |
| Complexity and fit | Existing client and migration workflow | New mappings and migration effort | Manual maintenance for more application queries |

Retain Prisma [24] for generated types and established migrations. This work adds no schema requirement. [Database and API setup](../backend/api/README.md)

## Administration interface

| Criterion | React | Angular | Vue.js |
| --- | --- | --- | --- |
| Components and TypeScript | Supported | Supported | Supported |
| Framework structure | Flexible library | More prescribed framework | Flexible framework |
| REST integration | Supported | Supported | Supported |
| Development effort and fit | Existing typed screens and clients | Migration with a different application structure | Migration with different component conventions |

Retain React [25] with TypeScript for catalog and submission workflows. Administration provides data curation for the capstone. [Admin manifest](../apps/admin/package.json)

## Detection methodology

| Criterion | Rule-based | NLP-based | Hybrid evidence fusion |
| --- | --- | --- | --- |
| Mechanism | Dictionaries, normalization, and deterministic rules | Contextual or semantic model predictions | Combines native rule results with experimentally evaluated semantic evidence |
| Explainability | A match can be traced to original text | Depends on model and evidence validation | Explicit original evidence and attribution checks |
| Context and unfamiliar wording | Bounded by implemented patterns and known terms | May recognize variation, with error and abstention risks | May extend coverage when evidence supports a proposal |
| Training and dependencies | No training requirement. Dictionary maintenance is manual. | Model and data dependent | Depends on NLP configuration and any deterministic supporting references |
| Computational cost | Relatively low | Model dependent | May increase inference and validation cost |
| Implementation complexity | Low to moderate | Adds model, runtime, and output validation concerns | Adds conflict, attribution, and comparative testing requirements |
| Accuracy | Requires evaluation | Requires evaluation | Requires evaluation |
| PA1 role | Frozen primary baseline and application detector | Standalone experimental comparison | Proposed experimental method |

The baseline can be reproduced, inspected, and compared on identical input. Offline trials investigated Multilingual E5 Small, mDeBERTa, MiniLM NLI, and Qwen3-1.7B. Experimental E5 and controlled fusion remain separate from the application route. The deterministic reference arm provides an attribution control. A final model and any production integration depend on approved evaluation, evidence quality, latency, and resource constraints. [Model-selection research](diploma/nlp-model-selection-research.md) · [Controlled fusion](../backend/api/research/allergen-nlp/hybrid/FUSION-V2.md) · [Evaluation plan](evaluation-plan.md)

## Selected stack

| Component | Technology and role |
| --- | --- |
| Mobile | Flutter and Dart for the consumer UI |
| REST API and JSON | Node.js, Express, and TypeScript for product retrieval and rules-v2 execution |
| Database and access | PostgreSQL with Prisma for catalog data and migrations |
| Admin | React and TypeScript for curation and moderation |
| Application analysis | Deterministic rules-v2 with original evidence |
| Research analysis | Offline NLP, deterministic references, and experimental fusion |
| Version control and tracking | Git, GitHub, and YouTrack |

See the [PA1 references [19]–[25]](literature-review.md#references) for the official technology documentation and the [root README](../README.md#tech-stack) for current package versions.
