# MTR — Automated Test Results (TAZA-39)

**Evidence cutoff:** 25 December 2026. Test results are student-supplied local output and summaries; no new assistant-executed tests are represented.

## Execution provenance

Local test branch `docs/capstone-mtr`, clean, reported HEAD `b510c3e`; local main/origin/main reportedly matched. Local `git rev-parse pa2` returned abbreviated `4327129`; local diff pa2-to-HEAD was empty. This is not an execution-time comparison with the published MTR branch. Node 24.11.1; npm 11.6.2.

## Backend execution evidence

| Run | Test result | File result | Timing / interpretation |
| --- | --- | --- | --- |
| Earlier full `npm test` (Vitest 4.1.12) | 1300 passed / 1300 | 76/76 passed | 31.67 s; prior evidence, not latest run |
| Latest full `npm test -- --maxWorkers=2` | 1299 passed / 1300 | 75 passed, 1 failed | One 5000 ms timeout; not fully successful |
| Isolated timeout retest | Passed | Isolated result | 3738 ms; not a replacement for the full suite |

Latest pass fraction: 99.92%. Root cause of timeout and repeatability in the full suite are not established. The prior suite includes 157 allergen-module tests, 20 analysis route tests, and 246 offline NLP/hybrid tests; these counts are subsets, not additions to the backend total. The prior 469-test PA2 focused audit is a separate historical subset, not an additional MTR total.

## Dataset validation (latest supplied console log)

| Command / fixture | Result | Exit code |
| --- | --- | --- |
| `node --test docs/diploma/allergen-dataset/scripts/validate.test.mjs` | 35/35 passed; 0 fail/cancel/skip/todo; 866.4574 ms runner duration | 0 |
| Illustrative validation, `valid.jsonl` | 8 synthetic records validated | 0 |
| Illustrative validation, `invalid.jsonl` | 10 expected issues; rejection by validator | 1 (expected) |

The negative fixture's expected issue codes include quotation mismatch, invalid UTF-16 span, missing qualifier, contradictory assessment, duplicate sample ID, group leakage, invalid array index, unsafe negative default and inconsistent insufficient data (invalid array index occurs twice). Expected fixture rejection is not an unexpected software-test failure. The 8 illustrative records are not verified real-product data. The prior separately reported validator run of 35 tests in 314.4508 ms is historical evidence and is not added to the new run.

Latest backend and validator unit-suite counts together are 1299 + 35 = 1334 passing tests of 1335 across separate runners, with one timeout in the backend suite. This is not a single all-pass run. Do not sum the fixture record count or issue count into unit-test totals.

## Reproduction

From the repository root with existing dependencies:

```powershell
Push-Location backend/api
npm test -- --maxWorkers=2
Pop-Location
node --test docs/diploma/allergen-dataset/scripts/validate.test.mjs
node docs/diploma/allergen-dataset/scripts/validate.mjs --mode illustrative --manifest docs/diploma/allergen-dataset/fixtures/source-manifest.jsonl docs/diploma/allergen-dataset/fixtures/valid.jsonl
node docs/diploma/allergen-dataset/scripts/validate.mjs --mode illustrative --manifest docs/diploma/allergen-dataset/fixtures/source-manifest.jsonl docs/diploma/allergen-dataset/fixtures/invalid.jsonl
```

Capture actual exit/status results and revision if rerunning. Do not alter timeout settings, skip tests or change source solely to report a pass. A fresh successful full run would be new evidence rather than a retroactive correction.

## Limits

No fresh UI, real dataset or independent accuracy evaluation is claimed. The software test results and synthetic validator checks do not establish clinical safety, detection accuracy, independent model superiority or completion of the research dataset. Consult [technical verification update](audit/MTR-technical-verification-update.md), [minimum checks](audit/TAZA-38-39-minimum-checks.md) and [sanitized evidence summary](evidence/local-verification-summary.csv). Raw personal paths or configuration secrets are not included.
