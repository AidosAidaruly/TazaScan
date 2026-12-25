# MTR — Local Technical Verification Update

**Verification date:** 25 December 2026\
**Evidence:** Student-reported local execution summary; independent raw response/testing execution by the assistant was not performed for this update.\
**Tracking:** TAZA-38 and TAZA-39; related TAZA-41 risk audit. No task status or Git state changed.

## 1. Revision and environment

| Item | Reported result |
| --- | --- |
| Local branch | docs/capstone-mtr |
| Local HEAD (abbreviated) | b510c3e |
| Working tree | Clean |
| Local main and origin/main | Match local HEAD according to student |
| git rev-parse pa2 (reported output) | 4327129 |
| Local pa2-to-HEAD diff | Empty; local comparison only |
| Node.js | 24.11.1 |
| npm | 11.6.2 |

The local diff does not establish equivalence to the published `mtr-documentation` branch reviewed separately. No actual peeled local PA2 commit hash or comparison with a newly fetched remote revision is asserted. Exact execution timestamps and raw latest reports have not been supplied.

## 2. Backend tests (TAZA-39)

| Run | Observed/reported result | Interpretation |
| --- | --- | --- |
| Earlier full backend run | 1300/1300 tests, 76/76 files passed | Prior evidence; not the latest run |
| Latest full run, `npm test -- --maxWorkers=2` | 1299/1300 tests passed; 75 files passed, 1 failed; one test timed out at 5000 ms | **Not fully successful** |
| Isolated retest of timed-out test | Passed in 3738 ms | Separate passing retest; does not change the overall result of the full run |

The latest full suite's test-pass proportion is 1299 / 1300 = 99.92%. The time-bound failure occurred in the reported full-suite execution and should be disclosed even though the individual rerun succeeded. The exact cause is unverified; a resource/timing issue is a possibility, not a confirmed diagnosis. No assertion that the test is fixed, flaky, or generally passing under full-suite load is made. A complete all-pass full run at the intended revision would be new evidence, not a retroactive correction of this result. Do not change a timeout or skip tests solely to achieve a pass.

The exact failed-test output and retest command were not supplied in this summary; the prior message identified the auth.service.test.ts timeout. Retain the actual local logs if available, sanitize before sharing, and associate each with its own revision and timestamp.

## 3. API smoke checks (TAZA-38)

| Check | Reported observation | Interpretation / limitation |
| --- | --- | --- |
| Health | OK | Service responded; no precise status code/body supplied |
| Ready | OK | Readiness reported successful; no precise status code/body supplied |
| Dark Chocolate | Milk and soy findings; status needs_review | A result was returned with review required; cannot establish complete or verified detection. Product ID, source text, exact finding scopes and quotes not supplied. |
| French product | Findings empty; status needs_review | This is an uncertain/limited result, not evidence of absence of allergens or safety. Exact product ID, reasons and original input not supplied. |
| Flutter UI | Not checked in this run | No new full end-to-end application demonstration, ingredient display, search or expanded-evidence rendering claimed. |
| Physical barcode/camera | Not reported checked | Do not claim device/camera verification. |

The observations support API smoke evidence only. To complete the fresh TAZA-38 core scenario, open an existing known product in the Flutter app, search/select it, compare its displayed disclosure with the actual original ingredient data, expand the evidence and check status/limitations. Record what is actually visible. If a needs_review result is shown, it must remain clear that absence of findings does not guarantee absence of an allergen.

## 4. Dataset validation

| Check | Reported observation |
| --- | --- |
| Automated validator tests | 35 passed |
| Positive synthetic fixture | 8 synthetic records passed validation |
| Negative fixture | 10 expected validation issues |
| Real product dataset | Not checked |

These results verify validator/fixture behavior in the reported local run. Eight synthetic records are not eight verified real products, and ten expected negative-fixture issues are not unexpected test failures. This does not prove dataset collection, independent annotation, holdout integrity, pilot size or model accuracy.

## 5. Implications and outstanding work

- TAZA-38: partial evidence (API checks reported); fresh UI end-to-end verification still pending.
- TAZA-39: document prior 1300/1300 result, latest 1299/1300 result and isolated passing retest separately. Full-suite all-pass evidence at the intended revision is still outstanding for the latest run. Dataset validator result may be recorded as reported pass.
- TAZA-41: this follow-up adds evidence to R-01/R-03/R-04/R-05/R-08/R-10 but does not close any risk or change a probability, impact, cost, level or baseline estimate.
- No new historical task dates are claimed; metrics v2 and schedule/cost limitations remain unchanged.
- No actual MTR submission date is inferred.

The user instructed that unchecked tasks not be closed. The packet records observations and pending checks only, with no YouTrack, branch, PR, tag or GitHub changes. Word creation remains deferred until a separate explicit instruction.
