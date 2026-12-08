# TazaScan API

Backend API for TazaScan.

## Environment

Copy `.env.example` to `.env` and set real local values:

```text
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/tazascan?schema=public"
JWT_SECRET="use-a-long-random-secret"
JWT_ACCESS_TOKEN_TTL="15m"
ADMIN_EMAIL="admin@example.com"
# Placeholder rejected by the seed: replace with a unique 12+ character secret before deployment.
ADMIN_PASSWORD="change-this-admin-password"
```

The seed refuses missing, blank, short or documented placeholder `ADMIN_PASSWORD` values (including `change-this-admin-password`), so replace the placeholder above with a unique 12+ character secret.

In production, startup fails if `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DATABASE_URL` or `CORS_ORIGIN` is missing, and when local upload storage is used without `ALLOW_LOCAL_PRODUCTION_STORAGE=true`. See `docs/deployment-backend.md` for the full production configuration (proxy hops, body size, persistent uploads, working directory).

## Database

Generate Prisma client:

```bash
npm run prisma:generate
```

Run migrations:

```bash
npm run prisma:migrate
```

Seed the database:

```bash
npm run prisma:seed
```

The seed script creates the admin account from `ADMIN_EMAIL` and `ADMIN_PASSWORD` only if no account with that email exists. Re-running it never changes an existing account: its password, role and active status stay as they are, so changing `ADMIN_PASSWORD` later does not reset the password.

## Authentication

Login:

```bash
curl -X POST http://localhost:4000/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"admin@example.com\",\"password\":\"$ADMIN_PASSWORD\"}"
```

Current user:

```bash
curl http://localhost:4000/auth/me \
  -H "Authorization: Bearer ACCESS_TOKEN"
```

Use the returned `accessToken` for protected admin requests.

## Protected Product Mutations

Public:

```text
GET /products
GET /products/:id
GET /products/barcode/:barcode
GET /products/:id/allergen-analysis
```

Admin only:

```text
POST /products
PUT /products/:id
DELETE /products/:id
```

Create product:

```bash
curl -X POST http://localhost:4000/products \
  -H "Authorization: Bearer ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"barcode\":\"5449000000996\",\"name\":\"Coca-Cola Original Taste\",\"category\":\"Soft Drinks\",\"ingredients\":[\"Carbonated water\",\"Sugar\"],\"nutritionFacts\":{\"servingType\":\"per100ml\",\"energyKcal\":42,\"protein\":0,\"carbohydrates\":10.6,\"sugars\":10.6,\"fat\":0,\"saturatedFat\":0,\"fiber\":0,\"salt\":0}}"
```

Update product:

```bash
curl -X PUT http://localhost:4000/products/PRODUCT_ID \
  -H "Authorization: Bearer ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Updated product name\"}"
```

Delete product:

```bash
curl -X DELETE http://localhost:4000/products/PRODUCT_ID \
  -H "Authorization: Bearer ACCESS_TOKEN"
```

## Product allergen analysis

`GET /products/:id/allergen-analysis` is a public read, like product detail by ID. It takes a product UUID and an empty query. A `mode` parameter, including `mode=hybrid`, is rejected. Catalog rows are accessible regardless of verification status. A pending submission is a separate record and has no analysis route here.

```bash
curl http://localhost:4000/products/11111111-1111-4111-8111-111111111111/allergen-analysis
```

The service reads the requested record's stored ingredient fields in one Prisma query and invokes `rules-v2/eaeu-allergens-v1/demo-dictionary-v1`. The result includes the product ID, input revision, mode, methodology, status, reasons, coverage and findings. Coverage lists the five implemented categories and limited English, Russian, and Kazakh capabilities. Each evidence quote uses zero-based half-open UTF-16 offsets into its unchanged source field, or into the original array entry identified by `index`. Precautionary evidence includes its qualifier. An empty `completed` result describes the available text within the reported coverage. `insufficient_data` means the input lacked usable ingredient evidence.

Example response for the fixture above with original text `Milk. May contain soy.`:

```json
{
  "data": {
    "productId": "11111111-1111-4111-8111-111111111111",
    "inputRevision": "c276b056245829cb52167b471df1c906a46b13df456add7f58da045ae1a5b4dc",
    "mode": "rules",
    "methodologyVersion": "rules-v2/eaeu-allergens-v1/demo-dictionary-v1",
    "status": "completed",
    "reasons": [],
    "coverage": {
      "categoryIds": ["milk", "soy", "egg", "gluten_cereals", "peanut"],
      "languageCapabilities": [
        { "language": "en", "coverage": "limited" },
        { "language": "ru", "coverage": "limited" },
        { "language": "kk", "coverage": "limited" }
      ],
      "input": "recognized_vocabulary",
      "sourceField": "ingredientsTextOriginal",
      "languageHints": ["en"],
      "observedScripts": ["latin"]
    },
    "findings": [
      {
        "categoryId": "milk", "statement": "direct", "method": "rule",
        "methodologyVersion": "rules-v2/eaeu-allergens-v1/demo-dictionary-v1",
        "evidence": [
          { "field": "ingredientsTextOriginal", "start": 0, "end": 4, "quote": "Milk", "role": "mention" }
        ]
      },
      {
        "categoryId": "soy", "statement": "precautionary", "method": "rule",
        "methodologyVersion": "rules-v2/eaeu-allergens-v1/demo-dictionary-v1",
        "evidence": [
          { "field": "ingredientsTextOriginal", "start": 18, "end": 21, "quote": "soy", "role": "mention" },
          { "field": "ingredientsTextOriginal", "start": 6, "end": 17, "quote": "May contain", "role": "qualifier" }
        ]
      }
    ]
  }
}
```

| HTTP status | Response |
|---|---|
| 200 | `{ "data": ... }` with `completed`, `needs_review`, or `insufficient_data`. |
| 400 | Standard validation error with `message` and `details` when the UUID or query is invalid. |
| 404 | `{ "error": { "code": "PRODUCT_NOT_FOUND", "message": "Product not found", "retryable": false } }`. |
| 429 | Standard rate-limit error envelope. This route allows 60 requests per IP per minute in each server process. |
| 500 | Typed `ANALYSIS_FAILED` error for database failures, detector failures, or stored input above the analysis limits. Only database failures are marked retryable. The error contains no findings or internal exception details. |

The service checks the stored label fields against 10,000 UTF-16 code units per field, with up to 300 array entries and 500 code units per entry. Oversized legacy input is rejected before synchronous analysis. The endpoint runs on demand, without persistence or caching. [Methodology and source policy](../../docs/diploma/allergen-domain-design.md)

## Admin Panel Notes

The existing Admin in `apps/admin` stores its access token in memory and `sessionStorage` and sends it with protected requests, including submission lists/details:

```text
Authorization: Bearer ACCESS_TOKEN
```

Do not place tokens in URLs. Do not log tokens. Refresh tokens are intentionally not implemented yet.

## Nutrition Scoring

Scoring lives under `src/scoring`:

```text
contracts/  ScoreEngine interface
engines/    NutriScoreEngine, OfficialNutriScoreEngine and TazaScoreEngine
rules/      point tables and grade helpers
utils/      validation and consistency checks
types/      ScoreInput and ScoreResult DTO types
```

`ProductService` uses the injected `NutriScoreEngine` to persist legacy compatibility fields on writes. Consumer DTOs and score previews separately calculate TazaScore v1.1 through `TazaScoreEngine` and `OfficialNutriScoreEngine`. TazaScore is already wired into the mobile product view; see `docs/taza-score-methodology.md`.

The legacy engine is marked `nutri-score-foundation-2025-01`. The current schema also models official category, fruit/vegetable/legume percentage and sweetener status for the official engine; individual products may still lack these inputs. Do not confuse legacy persisted scores with the consumer TazaScore.

Every calculation stores:

```text
calculatedScore
calculatedGrade
scoreStatus
scoreAlgorithm
scoreVersion
scoreCalculatedAt
scoreDetails
```

Manual override fields are kept separately and never delete calculated values:

```text
manualScoreOverride
manualOverrideReason
manualOverrideAt
```

Known limitations:

- Missing nutrition stays `null`; it is never converted to fake zero.
- If required nutrition is missing, `scoreStatus` becomes `insufficient_data`.
- Contradictions such as negative values, sugars greater than carbohydrates, saturated fat greater than fat, or sugar ingredients with 0 g sugars produce `requires_review`.
- This score is informational only and is not medical advice.

## Product Submissions

Users can submit products for moderation without registration:

```text
POST /product-submissions
```

The endpoint accepts `multipart/form-data` with optional product fields and package photos:

```text
frontImage
ingredientsImage
nutritionImage
barcodeImage
```

At least one identifying signal is required: barcode, product name, or front package image.

Admin-only moderation endpoints:

```text
GET /product-submissions
GET /product-submissions/:id
PUT /product-submissions/:id/status
POST /product-submissions/:id/approve
```

Lifecycle:

```text
pending -> approved
pending -> rejected
pending -> needs_correction
```

Approval creates a real `Product`, calculates nutrition score, links `createdProductId`, and marks the submission approved inside one database transaction. If product creation fails, the submission is not partially approved.

Local MVP image storage:

- files are saved under `uploads/submissions`
- filenames are generated UUIDs
- original filenames are never trusted
- only `jpeg`, `png`, and `webp` images are accepted
- executable files are rejected by MIME/type validation
- submission image URLs are served through admin-authenticated `/product-submissions/uploads/...` routes
- approved public product images should use `/uploads/products/...` or object storage URLs

Production should move uploads to object storage such as S3, Cloudflare R2, or Supabase Storage. At that point, keep the database fields as public object URLs or signed object references and add image metadata stripping/resizing in the upload pipeline.

Moderation security:

- public submissions are rate-limited
- user data is unverified until admin approval
- admins must validate product data before approval
- duplicate barcode approval returns `409`
- no user name, email, or phone is collected for this MVP
