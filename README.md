# TazaScan

TazaScan is a Kazakhstan-focused food information app with a Russian and Kazakh consumer interface. Barcode scanning, text search, and OCR-assisted photo search help users find products and view nutrition, ingredients, TazaScore, Nutri-Score when available, Halal Check, and potential allergen mentions. A separate web administration panel supports product curation, score previews, images, submission moderation, and halal certification evidence.

The application uses deterministic rules for allergen detection. The Software Engineering diploma project explores whether multilingual natural language processing (NLP) and evidence fusion can improve on those rules through a separate offline research workflow.

[Core features](#core-features) · [Allergen detection](#allergen-detection) · [Hybrid NLP research](#hybrid-nlp-research) · [Dataset pipeline](#research-dataset-pipeline) · [Local setup](#running-the-project-locally) · [Documentation](#documentation)

## Project Status

TazaScan is a functional MVP and beta candidate under active development. The repository currently contains:

- a Flutter consumer application with Russian and Kazakh localization;
- a React administration panel;
- a Node.js/Express REST API backed by PostgreSQL and Prisma;
- tested legacy, standards-based Nutri-Score, TazaScore, and Halal Check calculation paths;
- rule-based allergen analysis in the public API and Flutter Product Details;
- controlled Open Food Facts import and data-quality tooling;
- an offline NLP benchmark and a separate research dataset collection, annotation, and export workflow.

The core workflows run locally. Broader real-product and device validation, public hosting, durable object storage, monitoring, backup operations, and store signing remain open.

## Core Features

### Consumer Mobile App

- Barcode scanning with product lookup and an unknown-barcode fallback.
- Debounced product search by name, brand, or barcode.
- OCR-assisted photo search against products already stored in the TazaScan database.
- Product details with nutrition, ingredients, TazaScore, confidence, data coverage, safeguards, and separate Nutri-Score information when available.
- An Allergen Detection card below TazaScore and above Halal Check, with status, supported coverage, and expandable original evidence.
- Conservative Halal Check presentation that separates ingredient screening from verified certification evidence.
- Local favorites and scan history stored on the device.
- Unknown-product submission with front, ingredient, nutrition, and barcode images.
- OCR assistance for submitted nutrition and ingredient labels.
- Russian and Kazakh consumer UI.
- Responsive layouts for mobile and Windows development.

Photo search is an OCR-based convenience feature, not a general visual-recognition system. Favorites and history are currently local to each device rather than synchronized to a user account.

### Admin Panel

- Email/password login and protected routes.
- Role-protected product create, read, update, and delete operations.
- Product search and paginated listing.
- Nutrition, ingredient, provenance, and official Nutri-Score input editing.
- Read-only Official Nutri-Score and TazaScore previews from current form values.
- Partial-data TazaScore diagnostics, including confidence, coverage, missing critical fields, and applied safeguards.
- Product image upload and removal.
- Product-specific halal certification evidence management.
- Submission review, correction, rejection, and approval screens.

The panel supports controlled, owner-operated beta data work. Submission list and detail requests use the signed-in Admin token. Approval creates the product and updates the submission in one database transaction. Hosted end-to-end moderation verification remains pending.

## How TazaScan Works

```text
scan, barcode lookup, or search
              |
              v
        Express REST API
              |
              v
      PostgreSQL product record
              |
              +--> nutrition and ingredient presentation
              +--> TazaScore calculation
              +--> Nutri-Score calculation when complete inputs exist
              +--> confidence, coverage, and safeguard metadata
              +--> rules-v2 allergen analysis via a separate exact-product request
              +--> Halal Check ingredient screening and certification state
              |
              v
       Flutter product result
```

Consumer lookup uses the local TazaScan database; it does not query Open Food Facts at runtime. TazaScore is calculated deterministically from stored product data when enough evidence exists. If some values are missing, the engine preserves them as unknown, calculates from the supported subset only when the minimum evidence threshold is met, and reports lower confidence and missing-data safeguards. If evidence is insufficient, the score is unavailable rather than replaced with a false zero.

When a barcode is unknown, the mobile app can open the submission flow. Submitted photos and OCR suggestions remain subject to admin review; OCR output is not treated as verified product data automatically.

## TazaScore

TazaScore v1.1 is TazaScan's versioned, deterministic 0-100 food-profile score. It is a consumer presentation layer built from nutrition evidence and a conservative ingredient component. It must be interpreted together with its confidence and data-coverage metadata.

### Components

| Component             | Maximum | Current role                                                                                                                                                  |
| --------------------- | ------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nutritional quality   |      90 | Dominant component, based on the separate Nutri-Score V2-2023 implementation when complete data is available, or a weighted partial-data path when it is not. |
| Ingredients/additives |      10 | Conservative component. An E-number or unknown additive alone does not create a penalty.                                                                      |
| Data confidence       |       0 | Metadata only; it never adds score points.                                                                                                                    |

Official Nutri-Score A-E remains a separate indicator. The repository's `OfficialNutriScoreEngine` targets the revised 2023 methodology, but the implementation is not presented as officially certified. Legacy persisted score fields also remain in the data model for compatibility; they are not the same as TazaScore.

### Partial Data

- Unknown nutrition values remain `null`; they are never silently converted to zero.
- Explicit `0` and explicit `false` remain valid known values.
- Complete official inputs use a grade-aware nutrition mapping.
- Partial inputs are normalized only across supported known components after a minimum evidence check.
- `nutritionCoverage` reports how much weighted nutrition evidence was available.
- Confidence is reported as `high`, `medium`, or `low` and is not part of the numeric score.
- Coverage and missing-critical-nutrient caps reduce the risk of an incomplete product appearing unrealistically strong.
- The result records used fields, missing fields, pre-safeguard score, score cap, safeguards, reasons, and methodology version.

### Methodological Limits

TazaScore has been exercised against synthetic and real-product validation sets, but it has not undergone independent scientific or clinical validation. Processing level/NOVA is not scored in v1.1, additive assessment is intentionally neutral without structured evidence, and external product records may omit important nutrition or ingredient fields. The score must therefore remain informational and transparent about uncertainty.

See [TazaScore v1.1 methodology](docs/taza-score-methodology.md), [Nutri-Score methodology foundation](docs/nutri-score-methodology.md), and the [validation report](docs/taza-score-validation-report.md).

## Allergen Detection

The application uses `rules-v2/eaeu-allergens-v1/demo-dictionary-v1`, a deterministic Unicode token matcher with a versioned ingredient dictionary. TazaScan's registry uses TR CU 022/2011 as its EAEU labeling reference. It lists 14 categories and models the phenylalanine-source notice separately. Runtime detection covers **milk, soy, egg, gluten-containing cereals, and peanut** using limited English, Russian, and Kazakh terms and statement patterns. The nine other registered categories remain outside runtime coverage. [Methodology and regulatory scope](docs/diploma/allergen-domain-design.md) · [Ingredient dictionary](backend/api/src/allergens/allergen-dictionary.ts)

- **Input and provenance.** The detector prefers usable original label text, then source-provided Russian text, then the stored ingredient list. A separate Russian fallback scan can retain original findings alongside source-provided evidence with their provenance intact. Generated translations supply no independent evidence.
- **Statement scope.** Direct findings identify a supported ingredient in a composition statement. Precautionary findings require an original qualifier such as “may contain.” Ambiguous findings mark uncertain origin, alternatives, or unclear scope. Supported negation applies to its own statement. Independent positive or precautionary statements retain their evidence.
- **Evidence.** Each quotation retains its source field and array index where applicable, with zero-based UTF-16 offsets and an exclusive end. The offsets refer to the original text, even when matching uses normalized tokens. Mentions and qualifiers are preserved separately.
- **Coverage and uncertainty.** Results distinguish completed, needs review, and insufficient data. Coverage reports supported categories and limited language capabilities. Missing, unrecognized, or conflicting text can require review. Source provenance alone establishes neither label completeness nor a calibrated probability of allergen presence.
- **Presentation.** Product Details loads allergen analysis through a separate Flutter request. The card distinguishes review, empty findings, missing data, and request failure. It localizes labels and warnings while preserving verbatim evidence, including expandable precautionary qualifiers.

A completed result with no findings means the supported checks found no reportable mention in the available text. A result that needs review or has insufficient data leaves uncertainty even when its findings are empty. None of these outcomes establishes that the product is allergen-free or safe. Check the current package. [API contract](backend/api/README.md#product-allergen-analysis)

## Hybrid NLP Research

The offline harness runs the frozen rules-v2 detector and semantic NLP independently on an immutable ingredient snapshot. A deterministic reference-only arm adds exact, source-supported ingredient relationships without invoking NLP. The experimental paths test whether semantic proposals can add findings with a verifiable source slice and statement scope. The application API runs rules-v2 alone. [Benchmark harness](backend/api/research/allergen-nlp/README.md) · [Comparative protocol](backend/api/research/allergen-nlp/hybrid/COMPARATIVE.md)

The research assessed Multilingual E5 Small embeddings, MiniLM NLI and mDeBERTa natural-language inference, and Qwen3-1.7B generation. E5 remains under experimental study. Multilingual diagnostics examined abstentions and batch sensitivity, followed by localized category and confounder descriptions and context-aware ingredient representations. Results depend on the tested model artifacts, batch geometry, input policy, and scoring rules. A production NLP model has yet to be selected. [Model-selection research](docs/diploma/nlp-model-selection-research.md) · [Multilingual diagnostics](backend/api/research/allergen-nlp/diagnostics/MULTILINGUAL.md) · [Context study](backend/api/research/allergen-nlp/contexts/CONTEXT.md)

### Controlled Synthetic Comparison

Stage 10.4.2d compared 16 configurations on the same **45 exposed synthetic development fixtures, 506 assessable cells, and 34 positive typed cells**. The table scores direct and precautionary cells. Ambiguous findings have a separate endpoint. [Controlled fusion protocol and results](backend/api/research/allergen-nlp/hybrid/FUSION-V2.md)

| Experimental arm | TP | FP | FN | F1 |
| --- | ---: | ---: | ---: | ---: |
| Frozen rules-v2 | 24 | 0 | 10 | 82.8% |
| Rules-v2 + deterministic references | 25 | 0 | 9 | 84.7% |
| Best context-aware raw E5 (CD) | 21 | 0 | 13 | 76.4% |
| Best unrestricted rules + E5 union (CD, tied with BD and DD) | 29 | 0 | 5 | 92.1% |
| Historical evidence fusion | 24 | 0 | 10 | 82.8% |
| Controlled evidence fusion | 25 | 0 | 9 | 84.7% |

CD uses combined anchor and local ingredient context with fully localized prototypes. The unrestricted union is an exploratory ablation that accepts predictions without fusion's evidence gates. Controlled fusion preserves native evidence and the deterministic reference projection, attaching semantic provenance only to independently supported occurrences. It recovered no unique correct typed cells beyond the reference-only arm. These synthetic results characterize the tested configurations. Independent holdout evaluation, including the reliability of semantic additions, remains pending.

## Research Dataset Pipeline

1. **Acquire and screen.** Controlled Open Food Facts collection and approved manual captures retain original text, source identity, revision, rights, attribution, and separate ingredient and warning completeness. Candidate screening checks duplicate disclosures, declared families, and known development exposure. An operator confirms family assignments before batches are imported as unsigned drafts.
2. **Annotate and review.** A private local browser workspace records the 15 category-by-statement assessments and exact source evidence using the versioned JSONL schema and validator. The tool supports a signed first pass, blind follow-up review, and reconciliation or adjudication as needed. Viewing AI-assisted proposals records development exposure even when the reviewer rejects every proposal. Assisted labels are excluded from independent human gold data and agreement calculations. The affected family is excluded from independent testing.
3. **Export for comparison.** The deterministic development exporter verifies explicitly authorized input files by SHA-256 and records file hashes, eligibility, and cohort information in a manifest. It exports at most one eligible record per declared family and keeps families disjoint across shards. Frozen assessment masks exclude uncertain or unassessable cells from the Rule-based and Hybrid comparisons.

The research dataset is separate from the production catalog. Real pilot acquisition has begun. The 50-family reviewed pilot, final dataset, and independent evaluation are incomplete. [Dataset overview](docs/diploma/allergen-dataset/README.md) · [Evaluation methodology](docs/diploma/allergen-evaluation-methodology.md)

## Architecture

```text
Flutter mobile app --------------------+
                                       |
React/Vite admin app ------------------+--> Express REST API
                                                    |
                                             controllers / services
                                                    |
                                                    +--> scoring engines
                                                    +--> rules-v2 allergen detection
                                                    +--> OCR services
                                                    +--> upload services --> local storage
                                                    |
                                               repositories
                                                    |
                                                Prisma ORM
                                                    |
                                                PostgreSQL

Controlled Open Food Facts import scripts --> ProductService --> Prisma
```

The backend separates HTTP routing, validation, controllers, services, repositories, scoring engines, importers, storage adapters, and data-quality evaluators. The mobile application separates core configuration/localization from feature-specific presentation, domain, and data layers. The admin application organizes authentication, products, and submissions as independent features over a shared API client.

TazaScore is computed by the backend and returned in product DTOs without overwriting the legacy `calculatedScore` and `calculatedGrade` fields. Official Nutri-Score and Halal Check remain separate calculations. Rules-v2 analyzes the exact product's stored ingredients on request without persisting results.

### Offline Research Architecture

```text
Research source collection --> candidate screening and dataset validation
                                               |
                                               v
                              annotation workspace and human review
                                               |
                                               v
                                authorized benchmark export
                                               |
                                 shared records and masks
                                            |
                       +--------------------+-------------------+
                       v                    v                   v
                frozen rules-v2    deterministic references   raw NLP
                       |                    |                   |
                       +--------------------+-------------------+
                                            |
                         +------------------+------------------+
                         v                                     v
               evidence verification and fusion      native and raw results
                         |                                     |
                         +------------------+------------------+
                                            v
                                paired comparative evaluation
```

The evaluator compares native rules, reference-only, raw NLP, and fusion outputs side by side. The research runtime, verified model artifacts, and benchmark data are outside the application request path.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Mobile | Flutter, Dart (^3.12.2 SDK constraint), Material, `http`, `mobile_scanner`, `image_picker`, `shared_preferences` |
| Admin | React 19, TypeScript 6, Vite 8, React Router DOM 5, Oxlint |
| Backend | Node.js, TypeScript 6, Express 5, Zod 4, ESLint |
| Database | PostgreSQL, Prisma 7.10.1 |
| Authentication | `bcryptjs` password hashing, JWT access tokens, role middleware |
| Images and OCR | Multer uploads, Sharp decoding and normalization, local storage adapter, Tesseract.js 7 |
| Application testing | Vitest 4, Supertest, React Testing Library, Flutter Test |
| Dataset tooling | Node.js scripts and test runner, JSONL, local browser UI, Chrome regressions |
| Offline model runtimes | ONNX Runtime Node and Hugging Face Tokenizers for embedding and NLI benchmarks, llama.cpp and GGUF for Qwen3 feasibility |
| External product data | Official Open Food Facts API through controlled import and research collection scripts |

## Repository Structure

```text
apps/
  mobile/               Flutter consumer application
  admin/                React/Vite administration panel
backend/
  api/
    prisma/             PostgreSQL schema, migrations, and seed
    src/                API, services, repositories, scoring, OCR, importers, tests
      allergens/        Production rules-v2, ingredient preprocessing, evidence
    research/
      allergen-nlp/     Offline benchmarks, model adapters, diagnostics, fusion
docs/                   Methodology, validation, deployment, legal, and audit docs
  diploma/
    allergen-dataset/
      schema/           Versioned research record schema
      collection/       Bounded collection and candidate screening
      scripts/          Validation, aggregate inventory, and benchmark export
      tool/             Local annotation, review, and controlled import
README.md               Project overview and local setup
```

Generated clients, dependency directories, uploads, and build outputs are intentionally excluded from this overview.

## Database and Data Model

The main PostgreSQL model is `Product`, identified by a unique barcode. It contains product identity, source/provenance, data status, image URL, nullable nutrition values per 100 g or 100 ml, original and localized ingredient text, official Nutri-Score inputs, legacy score metadata, and verification timestamps.

Related models support:

- canonical product families for explicit duplicate/recipe grouping;
- product submissions and moderation state;
- product-specific halal certification evidence;
- users and roles for administration.

Nutrition values are nullable because labels and external sources are often incomplete. Unknown values are intentionally different from measured zero values. Canonical family links are created only through controlled review; similar names do not automatically prove identical recipes.

## Open Food Facts Integration

Open Food Facts is used as a controlled external data source for validation batches and repair scripts, not as a live consumer-search dependency.

The import flow:

1. fetches a requested barcode from the official Open Food Facts API;
2. maps only values present in the response;
3. preserves missing values as `null`;
4. marks imported records as community/external data with `source = "Open Food Facts"`;
5. derives an official scoring category only from compatible real category tags;
6. prefers suitable front-pack images and may reject an unsuitable community image;
7. skips an existing barcode instead of overwriting a verified/manual product;
8. runs normal TazaScan service/scoring behavior rather than importing an external score as TazaScore.

OFF nutrition, category, ingredient, translation, and image data are not automatically considered verified. Import and repair scripts are deliberately batch-oriented; there is no cron job or full-database synchronization.

## Data Quality and Safety

The project uses several explicit safeguards:

- Zod validation at API boundaries and typed DTOs between layers.
- Strict `null != 0` and unknown-boolean semantics.
- TazaScore minimum-evidence checks, coverage reporting, confidence metadata, and missing-critical-field caps.
- Separate provenance and verification status for manual, community, seed, and external records.
- Duplicate and canonical-family audit tooling rather than automatic recipe merging.
- Ingredient-language/source metadata and deterministic known-label mappings with original-text fallback.
- Allergen source, language, and scope checks with verbatim evidence and separate insufficient-data and review outcomes.
- Conservative Halal Check rules that do not equate clean ingredient screening with certified halal status.
- Image decoding, size limits, normalization, and primary-image suitability checks for external/community images.
- No automatic replacement of verified/manual images or product data by OFF imports.

These controls reduce silent data corruption, but they do not replace human moderation or verification against physical packaging.

## API

| Purpose | Routes |
| --- | --- |
| Service and database readiness | `GET /health`, `GET /health/ready` |
| Product search and details | `GET /products` (paginated, with search filters), `GET /products/barcode/:barcode`, `GET /products/:id` |
| Photo search and stored-product score preview | `POST /products/photo-search`, `GET /products/:id/score-preview` |
| Potential allergen findings | `GET /products/:id/allergen-analysis` |
| Public submissions and OCR | `POST /product-submissions`, `POST /product-submissions/ocr/nutrition`, `POST /product-submissions/ocr/ingredients` |
| Sign-in and authenticated identity | `POST /auth/login`, `GET /auth/me` |
| Admin product edits and score previews | `POST /products`, `PUT /products/:id`, `DELETE /products/:id`, `POST /products/nutri-score-preview`, `POST /products/taza-score-preview` |
| Admin product image and certification | `POST /products/:id/image`, `DELETE /products/:id/image`, `PUT /products/:id/halal-certification`, `DELETE /products/:id/halal-certification` |
| Admin moderation | `GET /product-submissions`, `GET /product-submissions/:id`, `GET /product-submissions/uploads/:filename`, `PUT /product-submissions/:id/status`, `POST /product-submissions/:id/approve` |

The public allergen route accepts a product UUID and no query parameters. It returns HTTP 200 for `completed`, `needs_review`, or `insufficient_data`, with findings, original evidence, runtime coverage, and a methodology version. A missing product returns 404. Database, detector, and input-limit failures return 500. The route uses a per-IP limit of 60 requests per minute and bounds stored ingredient input without truncating evidence. Listing, search, barcode lookup, and score preview do not invoke the detector. [Backend API documentation](backend/api/README.md#product-allergen-analysis)

There is currently no generated OpenAPI/Swagger specification.

## Authentication and Security

Admin passwords are hashed with bcrypt and login issues expiring JWT access tokens. Protected API routes use authentication and role authorization middleware. The API also uses Helmet, configured CORS, JSON size limits, upload validation, and dedicated rate limits for login, OCR, and public submissions.

Production startup rejects missing critical environment configuration. Further hardening is still required before public deployment, including HTTPS hosting, trusted-proxy configuration for the selected platform, durable secret management, token/session revocation strategy, monitoring, backups, and a full authorization-focused end-to-end review. Never commit `.env` files or real credentials.

## Testing

These checks were rerun against the source snapshot used for this README update.

| Area | Local verification |
| --- | --- |
| Backend | 1,300 tests passed across 76 files with `npm test -- --maxWorkers=2`. TypeScript checking, ESLint, and build passed. |
| Admin | 64 tests passed across 10 files with `npm test -- --maxWorkers=2`. Build passed. Oxlint reported two test warnings and exited successfully. |
| Flutter | 293 tests, static analysis, and a Flutter bundle build passed with Flutter 3.44.8 using a temporary Windows workspace with an ASCII path. |
| Offline NLP research | 246 model-free tests passed across 16 files. Research type checking and ESLint passed. These 246 tests are included in the backend total. |
| Dataset and annotation tooling | 118 tests passed in one serial run, including all seven Chrome tests with zero skips. The validator accepted eight illustrative records and returned ten expected diagnostics for the invalid fixture. |

Earlier parallel Chrome runs were unstable. The verified command below runs the synthetic dataset and browser tests serially. The separate strict ESLint pass over dataset scripts still reports four existing `preserve-caught-error` diagnostics. Native release builds, separate database integration suites, and deployed end-to-end workflows remain outside this verification. Offline tests used no model downloads or inference. Earlier verification remains documented in the linked audit and research reports.

## Running the Project Locally

### Prerequisites

- Git.
- Node.js and npm compatible with the lockfiles. The local verification used Node.js 24 and npm 11.
- PostgreSQL.
- Flutter SDK and platform tooling.
- Android Studio/emulator or a physical Android device for camera and barcode testing.

### 1. Backend

```powershell
cd backend/api
npm install
Copy-Item .env.example .env
```

The backend `.env.example` documents the supported configuration. Set a valid PostgreSQL connection and local credentials before running migrations, seeding, or starting the API:

```dotenv
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/tazascan?schema=public"
JWT_SECRET="<replace with a unique local secret>"
ADMIN_EMAIL="admin@example.com"
# Replace this placeholder with a unique password of at least 12 characters before seeding.
ADMIN_PASSWORD="change-this-admin-password"
```

`JWT_SECRET` is required in every environment except tests (which use a fixed test-only secret). Set it to a unique value of at least 32 characters before running the local API. For example, generate a value with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`.

Optional/local-storage settings such as `PORT`, `CORS_ORIGIN`, `STORAGE_DRIVER`, and `UPLOAD_ROOT` are also documented in that file. Do not reuse development values in production.

After configuring `.env`, initialize the local database and start the API:

```powershell
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
npm run dev
```

The API starts on `http://localhost:4000` by default. Use `/health` to check the service and `/health/ready` to check the database connection.

### 2. Admin Panel

In a second terminal:

```powershell
cd apps/admin
npm install
Copy-Item .env.example .env
npm run dev
```

`VITE_API_BASE_URL` defaults to `http://localhost:4000` in the example configuration. Open the URL printed by Vite, normally `http://localhost:5173`.

### 3. Flutter App

In a third terminal:

```powershell
cd apps/mobile
flutter pub get
flutter run -d windows --dart-define=API_BASE_URL=http://localhost:4000
```

For the Android emulator:

```powershell
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:4000
```

For a physical device, use the development machine's reachable LAN address and ensure the firewall allows the API port:

```powershell
flutter run --dart-define=API_BASE_URL=http://YOUR_LAN_IP:4000
```

Camera and barcode behavior should be tested on Android hardware or an emulator with camera support. Windows is useful for text search and file-based image workflows.

### Verification Commands

Backend:

```powershell
cd backend/api
npm test
npm run typecheck
npm run lint
npm run build
npx prisma migrate status
```

Admin:

```powershell
cd apps/admin
npm test
npm run lint
npm run build
```

Flutter:

```powershell
cd apps/mobile
flutter analyze
flutter test
flutter build apk --debug
```

Offline NLP tests and static checks from `backend/api`:

```powershell
npm run test:nlp-benchmark -- --maxWorkers=2
npm run typecheck:nlp-benchmark
npm run lint:nlp-benchmark
```

The dataset suite uses synthetic fixtures. From the repository root, with backend dependencies already installed, set `TAZASCAN_CHROME` to your installed Chrome executable and run the suite serially:

```powershell
node --import ./backend/api/node_modules/tsx/dist/loader.mjs --test --test-concurrency=1 --test-reporter=spec docs/diploma/allergen-dataset/scripts/*.test.mjs docs/diploma/allergen-dataset/collection/*.test.mjs docs/diploma/allergen-dataset/tool/*.test.mjs
```

## Demo Flow

For a stable university review, prefer the text-search path and keep barcode scanning as a device-dependent extension:

1. Start PostgreSQL and the backend; confirm `/health/ready`.
2. Start the Flutter app and search for an existing product by name or barcode.
3. Open Product Details. Show nutrition, ingredients, TazaScore confidence and coverage, Nutri-Score availability, the Allergen Detection card with original evidence or its data status, and the separate Halal Check.
4. Demonstrate favorites and history.
5. Open the Admin panel, sign in, locate the same product, and inspect its source and scoring inputs.
6. Change an unsaved nutrition input and use the Official Nutri-Score/TazaScore preview without persisting the preview result.
7. Optionally demonstrate a product image or certification edit using a safe test product.

For live fallback, use an existing seeded/local product and text search. Scanner, camera, OCR, and submission moderation depend on device support and should be smoke-tested on the exact demo hardware beforehand.

## Current Limitations

- The curated Kazakhstan-focused catalog is still small, and many community/OFF records are incomplete or low-confidence.
- TazaScore v1.1 is project-specific and not independently validated; it does not score processing level/NOVA.
- Official Nutri-Score may be unavailable when strict required fields are missing.
- Text search uses simple substring matching and needs stronger relevance/indexing at larger scale.
- Photo search uses OCR text extraction rather than general package-image recognition.
- Hosted submission moderation still needs full end-to-end verification, including failure recovery for image handling.
- Allergen detection covers five categories and limited vocabulary. Unfamiliar wording, unclear ingredient origin, incomplete warnings, and conflicting sources can restrict interpretation. Kazakh terminology requires further linguistic verification.
- NLP and fusion are experimental. No independently evaluated hybrid accuracy or reliability figures are available.
- File storage currently has a local provider; production object/blob storage is not implemented.
- Production hosting, monitoring, and backup/restore verification remain open. The repository has no checked-in GitHub Actions workflow.
- Android scanner, gallery, camera, OCR, and submission workflows still need final real-device testing; iOS has not been release-built in this environment.
- Android and iOS still use the placeholder native identifier `kz.project.project`; release signing and final store identifiers are not configured.
- Consumer RU/KK localization exists, but legal wording needs review and the Admin UI remains mostly English.
- Halal Check has limited real certification coverage and must not be interpreted as a religious ruling.

## Roadmap

| Area | Planned work |
| --- | --- |
| Research dataset | Acquire and review the 50-family pilot, validate Russian and Kazakh terminology, and expand the dataset under approved source rights and a family-disjoint evaluation protocol. |
| Hybrid research | Compare configurations on reviewed development data. Evaluate coverage, evidence reliability, abstentions, and latency. Freeze the comparison before independent evaluation and use those results to inform any production integration decision. |
| Catalog and images | Expand and verify the Kazakhstan catalog, improve search ranking and indexing, and plan a source-aware product image quality workflow. Continue Open Food Facts attribution and data-governance work. |
| Application quality | Complete physical-device QA for scanning, OCR, submissions, and allergen display. Expand API/database, authorization, and moderation end-to-end checks. Continue TazaScore review and real-user testing. |
| Deployment | Prepare HTTPS hosting, durable image storage, PostgreSQL backups, monitoring, release signing, store configuration, and language and legal review. |

## Diploma Project

**Project Title:** Development of a Mobile Application for Potential Allergen Detection Based on Hybrid Food Ingredient Analysis

- **Student:** Aidos Aidaruly
- **University:** Astana IT University
- **Program:** Software Engineering
- **Supervisor:** Arailym Orazova

### Diploma Scope

The diploma project extends TazaScan with explainable potential allergen detection from original food ingredient text. The planned evaluation will compare Rule-based and Hybrid methods on the same eligible records using Precision, Recall, and F1, with separate statement-type results and evidence checks.

### Current Progress

Pre-Defense 1 documented the existing MVP and the proposed allergen analysis requirements. Since that milestone, rules-v2 has been integrated into the backend and Flutter. The offline benchmark, annotation workspace, validator, and controlled development export are available. Synthetic model comparisons and fusion experiments are complete for the reported configurations. Real pilot acquisition is ongoing. Reviewed real-data evaluation, independent evaluation, and any production NLP integration decision are pending.

### Diploma Resources

- [Pre-Defense 1 Report](docs/diploma/pre-defense-1/TazaScan_PreDefense1_Report.docx)
- [YouTrack Project](https://tazascan.youtrack.cloud/projects/TAZA)
- [Pre-Defense 1 Documentation Task](https://tazascan.youtrack.cloud/issue/TAZA-12)

## Academic Documentation — Capstone Project

The PA1 repository documents cover problem definition, related work, and the proposed evaluation. They retain the current five-category rules-based MVP and record the decisions pending for independent research.

- [Project charter](docs/project-charter.md) and [project proposal with preliminary interviews](docs/project-proposal.md)
- [Literature review and IEEE references](docs/literature-review.md)
- [Existing system comparison](docs/existing-system-comparison.md) and [technology comparison](docs/technology-comparison.md)
- [Scope and success criteria](docs/scope-and-success-criteria.md) and [evaluation plan](docs/evaluation-plan.md)
- [AI Use Statement](docs/ai-use-statement.md) and [AI prompt log](docs/ai-log.md)

## PA2 Academic Documentation

- [PA2 package and submission evidence](docs/pa2/README.md)
- [Requirements](docs/pa2/software-requirements-specification.md), [backlog](docs/pa2/product-backlog.md), and [standards applicability](docs/pa2/standards-applicability.md)
- [Architecture and diagrams](docs/pa2/architecture-design.md) and [decision records](docs/pa2/architecture-decision-records.md)
- [Proof of concept](docs/pa2/proof-of-concept.md), [UX prototype](docs/pa2/ux-prototype.md), and [verification and evaluation](docs/pa2/verification-and-evaluation-plan.md)
- [Project plan](docs/pa2/project-plan-and-effort-estimate.md), [risk register](docs/pa2/risk-register.md), and [supervisor feedback](docs/pa2/supervisor-feedback.md)
- [PA2 AI Use Statement](docs/pa2/ai-use-statement.md) and [PA2 AI log](docs/pa2/ai-log.md)

## Disclaimer

TazaScore and product insights are informational. TazaScore is a project-specific score separate from official Nutri-Score and does not represent a percentage of how healthy a product is. Nutrition, ingredient, image, and certification information can be incomplete. Allergen results cannot establish product safety or replace medical advice. Verify the current package and seek professional guidance where appropriate.

## Documentation

### Application and Methodology

- [Backend API and local configuration](backend/api/README.md)
- [TazaScore v1.1 methodology](docs/taza-score-methodology.md)
- [TazaScore validation report](docs/taza-score-validation-report.md)
- [Nutri-Score methodology foundation](docs/nutri-score-methodology.md)
- [Halal Check v1.2 methodology](docs/halal-check-methodology.md)
- [Allergen domain design and Flutter integration](docs/diploma/allergen-domain-design.md)
- [Product data normalization](docs/product-data-normalization.md)
- [Unknown-barcode submission flow](docs/unknown-barcode-submission-flow.md)
- [Image storage](docs/image-storage.md)
- [Consumer localization policy](docs/consumer-localization-policy.md)
- [Production-readiness review](docs/production-readiness.md)
- [Backup and restore procedures](docs/backup-restore.md)
- [MVP gap audit](docs/mvp-gap-audit.md)
- [Privacy policy](docs/privacy-policy.md)
- [Terms of use](docs/terms-of-use.md)

### Research and Dataset

- [Consolidated NLP model-selection research](docs/diploma/nlp-model-selection-research.md)
- [Offline NLP benchmark and reproduction guide](backend/api/research/allergen-nlp/README.md)
- [Multilingual diagnostics](backend/api/research/allergen-nlp/diagnostics/MULTILINGUAL.md) and [multilingual representations](backend/api/research/allergen-nlp/representations/REPRESENTATIONS.md)
- [Context-aware ingredient representations](backend/api/research/allergen-nlp/contexts/CONTEXT.md)
- [Historical evidence fusion](backend/api/research/allergen-nlp/hybrid/FUSION.md), [controlled fusion](backend/api/research/allergen-nlp/hybrid/FUSION-V2.md), and [comparative evaluation](backend/api/research/allergen-nlp/hybrid/COMPARATIVE.md)
- [Dataset overview](docs/diploma/allergen-dataset/README.md), [collection and batch import](docs/diploma/allergen-dataset/COLLECTION-IMPORT.md), and [pilot inventory](docs/diploma/allergen-dataset/PILOT-INVENTORY.md)
- [Annotation workflow](docs/diploma/allergen-dataset/ANNOTATION-WORKFLOW.md) and [annotation guidelines](docs/diploma/allergen-dataset/annotation-guidelines.md)
- [Development benchmark export](docs/diploma/allergen-dataset/BENCHMARK-EXPORT.md) and [independent evaluation methodology](docs/diploma/allergen-evaluation-methodology.md)

## License

The backend package is currently marked `UNLICENSED`. No open-source license has been granted by this repository.
