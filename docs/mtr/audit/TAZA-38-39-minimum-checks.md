# TAZA-38 / TAZA-39 — Minimal MTR Verification Checklist

**Status:** Local review checklist updated with student-reported 25 December execution results; not an independently executed verification record.\
**Date prepared:** 25 December 2026.\
**Scope:** Production rules-v2 live prototype; preserve already executed backend and dataset test evidence. No Word report or repository/branch change.

## 1. TAZA-38 — Verify Core Prototype Functionality

Prior evidence: [PA2 Windows prototype and UX scenarios](https://github.com/AidosAidaruly/TazaScan/blob/pa2/docs/pa2/ux-prototype.md) and the student's report of previous successful manual checks/screenshots. The live demonstration at MTR must still be prepared. Do not duplicate screenshots if existing PA2 evidence is suitable, but label them as prior evidence, not newly captured MTR results.

### Read-only preflight (on the student's Windows computer)

From the current project root, **do not switch branches** or reset/merge/tag anything:

```powershell
git status --short --branch
git rev-parse HEAD
git log -1 --oneline
git diff --name-status pa2 HEAD
```

Record the actual revision, working-tree state and diff. If the intended test revision or working tree is unclear, record that limitation rather than claiming that the remote review commit was executed. The reviewed remote branch differs from pa2 by the risk-register documentation only; a local working tree might differ.

If backend and the local configured PostgreSQL are already running and the default port is in use:

```powershell
Invoke-RestMethod http://localhost:4000/health
Invoke-RestMethod http://localhost:4000/health/ready
```

If they are not running, use the existing configured development environment. Do not overwrite .env, reseed, migrate, or modify catalog/production data just to demonstrate. With dependencies and database already configured, the repository README documents:

```powershell
# Terminal 1 (from repository root)
cd backend/api
npm run dev

# Terminal 2 (from repository root)
cd apps/mobile
flutter run -d windows --dart-define=API_BASE_URL=http://localhost:4000
```

Adapt the base URL only if the existing local configuration differs. A backend health response alone does not prove frontend integration.

### Minimal manual checks

| Check | Action | Expected evidence / pass condition | Current status |
| --- | --- | --- | --- |
| M38-01 | Check API health and DB readiness on configured dev server | Both checks succeed; exact returned results recorded. | Reported pass — API health and ready OK |
| M38-02 | Select a known existing catalog product via actual text search. Choose one with a nonempty original disclosure and a supported allergen mention. | Correct product is selected and its own stored ingredient disclosure is shown; no hard-coded result. Record product ID/name and disclosed text for the run. | Prior scenario reported working; fresh UI lookup and ingredient display still pending |
| M38-03 | Open the selected product's allergen analysis and expand original evidence. | Rules-v2 result, category/statement status, original matching quote, source and relevant qualifier correspond to the selected product; where available, direct and precautionary findings remain distinct. Capture the result or reference the earlier PA2 screenshot separately. | Partial API observation only — Dark Chocolate milk/soy, needs_review; exact source quote/scope and UI unverified |
| M38-04 | Verify a documented limitation case (e.g. existing no usable ingredient record; or known empty completed result); do not create or alter catalog data solely for this test. | Missing data is explicitly indicated; an empty completed result is not safety/absence proof. The interface communicates limitations and current-package reminder. If no appropriate existing record is available, mark Not Run and state the reason. | Partial API observation — French product empty findings, needs_review; UI wording and cause unverified |
| M38-05 (optional) | Verify a supported barcode using Android device/emulator with camera access, if you will claim camera functionality was demonstrated. | Actual lookup of the scanned barcode and matching product; record the device and outcome. If using Windows text search only, do not claim camera was tested. | Not run; optional for the chosen text-search demonstration |

For one core end-to-end demonstration, M38-01 to M38-03 form the minimum practical sequence; M38-04 is the recommended negative/limitation check. M38-05 is optional and only needed if a physical scan is to be claimed. The PA2 acceptance IDs for the flow are FT-01–03, FT-09–12; FT-20/locale/device checks are separate scenarios.

A read-only API cross-check, if the selected catalog product's actual UUID is known:

```powershell
$productId = '<actual product UUID from the selected existing catalog record>'
Invoke-RestMethod "http://localhost:4000/products/$productId/allergen-analysis" |
    ConvertTo-Json -Depth 15
```

Replace the placeholder with a real UUID before executing. The [API contract](https://github.com/AidosAidaruly/TazaScan/blob/pa2/backend/api/README.md#product-allergen-analysis) documents a public endpoint with no query mode, response mode `rules`, methodology version, status, coverage and evidence. Verify productId, original evidence, and scope; do not equate a completed response with product safety. Hybrid/NLP remains a separate offline research workflow; do not claim live hybrid integration.

### What to retain

Date/time as actually displayed; current commit/status; environment/device; product ID/name and evidence; observed status and whether it matched expectation; prior screenshot references (labelled prior) or fresh observations. Use the CSV template. Avoid publishing personal data, credentials, or restricted dataset evidence.

## 2. TAZA-39 — Execute and Document Automated Tests

### Already supplied evidence (do not double-count)

| Suite | Command | Reported result | Runner time |
| --- | --- | --- | --- |
| Backend and offline NLP/hybrid | `npm test` from backend/api | 76/76 files, 1300/1300 tests passed (Vitest 4.1.12) | 31.67 s |
| Dataset validator | `node --test --test-reporter=spec docs/diploma/allergen-dataset/scripts/validate.test.mjs` from root | 35 passed, 0 failed, 0 skipped | 314.4508 ms |
| Combined count | Separate runners | 1335 passed, 0 failed (reported) | Not a comparable single-suite duration |

The 157 allergen-module tests, 20 allergen API route tests, and 246 offline research tests are already included in the 1300 backend total. The 35 separately run dataset validator tests are not an annotated-product count. Passing automated software tests does not establish independent detection accuracy or real-device validation.

The older PA2 PoC audit contains a separate 469-test subset with durations. Do not sum those with the 1335 MTR count.

The student previously supplied a console log showing a clean PA2-based local main, a new local MTR branch and the test command. A full execution-time Git SHA and Node version were not captured in the supplied summary, so do not label those results as a fresh run of the inspected remote `mtr-documentation` commit. The read-only remote comparison of pa2 with 86606d9cb69d51edd5aacda52ab66daa7d8161be shows only one added Markdown file. Local changes are still to be checked.

### Minimum provenance check

From the current repository root, without modifying the branch:

```powershell
git status --short --branch
git rev-parse HEAD
git diff --name-status pa2 HEAD
node --version
npm --version
```

Record actual output. If the current local source/test/lockfile/runtime configuration has changed, or the evidence cannot be associated with the intended code revision, rerun the affected suite(s) (full run preferred for final test evidence). If the change is solely documentation, and the prior evidence remains traceable, retain the prior results with the limitation; a redundant full run is not required solely because Markdown was added.

### Conditional rerun (only if required or if the student wants a fresh traceable record)

From the root, with existing project dependencies:

```powershell
# Optional fresh full backend run, from repository root
Push-Location backend/api
npm test
$backendExit = $LASTEXITCODE
Pop-Location
"Backend exit: $backendExit"

# Dataset validator (root)
node --test --test-reporter=spec docs/diploma/allergen-dataset/scripts/validate.test.mjs
"Dataset exit: $LASTEXITCODE"
```

Alternatively, for a fast targeted check of rules-v2 and endpoint behavior (not a replacement for the full suite result):

```powershell
Push-Location backend/api
node node_modules/vitest/vitest.mjs run src/allergens src/routes/product-allergen-analysis.routes.test.ts --maxWorkers=2 --no-cache
"Targeted exit: $LASTEXITCODE"
Pop-Location
```

Record only actually observed counts, exit codes and runner durations. Do not mark a rerun as passed until its actual output is available. Keep the evidence in a separate local location for review; sanitize any captured output that contains secrets or personal information. No .env, database credentials, tokens, private research records or unrestricted raw logs belong in the repository.

### Latest student-reported run — 25 December 2026

- Local branch `docs/capstone-mtr`, clean; HEAD `b510c3e`. Local main and origin/main reportedly match. The reported tag object output `4327129` and empty local diff do not establish remote MTR branch equivalence.
- Node 24.11.1; npm 11.6.2.
- Backend `npm test -- --maxWorkers=2`: **1299/1300 passed**, 75/76 files passed, one file failed; the remaining test timed out at 5000 ms. Separate retest: **passed in 3738 ms**. This does not convert the earlier failing full run into an all-pass run or establish root cause.
- Dataset validator: **35 passed**; eight synthetic records passed validation and a negative fixture returned ten expected issues. These are synthetic/schema checks, not verification of a real dataset.
- Health/ready: OK. Two API observations were reported: Dark Chocolate returned milk/soy and needs_review; a French product returned no findings and needs_review. Neither proves absence of allergens or product safety. Exact raw responses and original evidence were not supplied.
- Flutter UI and real dataset were not checked. Do not mark either as passed.

A fresh full suite may be needed to establish an all-pass result; record its actual output and do not change timeout settings, disable tests or alter source code solely to obtain a pass without separate authorization and investigation. If an all-pass result cannot be obtained, disclose the timeout, isolated retest and unresolved limitation accurately in MTR.

### Acceptance gate for the two tasks

- **TAZA-38:** prior screenshots/manual evidence plus one confirmed ready-to-show live flow; record exact product and outcome, and limitations/Not Run cases. API status checks are reported separately; no fresh complete Flutter prototype result is claimed.
- **TAZA-39:** earlier fully passing test evidence remains available, but the latest full backend run has one timeout. Preserve both runs, isolated successful retest and dataset results separately. Do not present the latest full backend run as all passed or mark unresolved validation as passed.

These checks support the MTR demonstration and test-evidence requirements. They do not independently establish the percentage of the whole diploma implemented, rule-based detection accuracy, hybrid superiority or completion of any remaining research risk.
