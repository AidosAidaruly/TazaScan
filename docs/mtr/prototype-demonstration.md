# MTR — Prototype Demonstration (TAZA-38)

## Demonstration scope

The existing Flutter app uses the production rules-v2 analysis, backed by REST API and PostgreSQL. NLP/hybrid tests are offline experimental research. The recommended live scenario is manual product search (Windows development client) followed by display of the selected product's original ingredient text, analysis status, findings and evidence. Live camera testing requires a suitable Android device; it was not newly verified.

Prior [PA2 UX prototype](https://github.com/AidosAidaruly/TazaScan/blob/pa2/docs/pa2/ux-prototype.md) and the student's prior screenshots establish documented prior UI evidence. They are not newly captured MTR screenshots. The latest checks were on the API; fresh UI and real dataset checks are pending.

## Latest reported local observations (25 December 2026)

Sanitized server log supplied by the student shows PostgreSQL service running, API startup on port 4000, HTTP 200 for health/ready, catalog listing and barcode lookup, and successful product-specific analysis queries. One analysis request returned 404 for a differing requested product identifier, followed by a successful request using another identifier. This is preserved as an observed response; the reason was not independently diagnosed.

| Case | Reported result | Interpretation |
| --- | --- | --- |
| Health and readiness | HTTP 200 each | Service and readiness checks responded successfully |
| Catalog lookup | HTTP 200 for listing, barcode and name queries | API lookup supported; not fresh physical barcode scanning or Flutter UI evidence |
| Dark Chocolate | Milk and soy findings; needs_review | Analysis returned findings requiring review. Exact original evidence quotation/statement scope not newly verified |
| French product (name search Pain de mie appears in server log; exact inspected product identity not independently verified) | Empty findings; needs_review | Uncertain result; must not imply allergen absence or safety |
| Flutter UI/real dataset | Not checked in latest run | Preserve limitation |

The log also shows a requested icon returning 404, which is not the core analysis flow; no claim about a defect resolution is made. See [sanitized verification summary](evidence/local-verification-summary.csv).

## Minimum live scenario

1. Start the already configured local database and backend (do not reseed or modify existing product data). Check service readiness.
2. Launch the existing Flutter application. Search a known catalog product with usable ingredient disclosure and a supported allergen mention.
3. Open the correct product details and compare the displayed ingredient disclosure with the product's stored original text.
4. Demonstrate the rules-v2 analysis status and expand an original evidence quotation. Distinguish direct and precautionary statements if available, and explain limited coverage/review warnings.
5. If a suitable existing record is available, demonstrate a missing-data or uncertain result. Do not infer product safety, change the catalog solely to fabricate an example, or claim a skipped scenario passed.

Record actual product, evidence, observed interface behavior and environment. App search and statement presentation correspond to the prior PA2 functional trace (FT-01–03 and FT-09–12); complete acceptance and device coverage are not implied.

## Reproduction (existing configured Windows environment)

```powershell
# Terminal 1, repository root
cd backend/api
npm run dev

# Terminal 2, repository root
cd apps/mobile
flutter run -d windows --dart-define=API_BASE_URL=http://localhost:4000
```

Use the already configured local settings; do not expose credentials or overwrite configuration. Adapt the URL if the local service differs. The user must carry out or verify the live interface scenario and answer the oral questions independently.

Reference: [minimal check plan](audit/TAZA-38-39-minimum-checks.md), [check-results CSV](audit/TAZA-38-39-check-results.csv).
