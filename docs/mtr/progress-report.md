# MTR — Progress Report (Markdown source)

**Project:** TazaScan — Development of a Mobile Application for Potential Allergen Detection Based on Hybrid Food Ingredient Analysis\
**Student:** Aidos Aidaruly, SE-2413, 241163\
**Course:** Capstone Project, academic year 2026–2027\
**Reporting cutoff:** 25 December 2026\
**MTR deadline:** 27 December 2026, 23:59 (as reported from Moodle). Actual submission time: not established.

## 1. Project purpose and milestone

TazaScan is a Kazakhstan-focused food information platform. The diploma research investigates whether multilingual ingredient analysis and evidence-preserving hybrid methods can improve over a deterministic allergen detector. The planned research compares rule-based, NLP-only and controlled hybrid approaches, with a deterministic-reference control, on the same eligible independent records. The five runtime categories are milk, eggs, soy, peanuts, and gluten-containing cereals. A completed empty result does not establish that a product is safe.

PA2 established the architecture, requirements, proof of concept, evaluation protocol and work plan. The MTR demonstrates a working core scenario and progress towards the research objectives. The production application serves the rules-v2 detector; NLP and hybrid analysis remain offline research, not live app features.

## 2. Core implementation and technical reasoning

The existing architecture consists of Flutter client, Express/TypeScript API, PostgreSQL and Prisma, with a React administration interface. A known product can be looked up and its stored disclosure is used by the public allergen-analysis endpoint. Rules-v2 preserves original evidence and distinguishes statement scopes; uncertainty or insufficient evidence must remain visible. Keeping the production rule-based path separate from experimental NLP avoids presenting unvalidated semantic additions as consumer findings. The independent evaluation remains necessary to determine whether hybrid detection improves accuracy.

PA2 documented the existing Windows Flutter prototype. Latest MTR local evidence shows successful service readiness, catalog lookup and analysis requests. The fresh Flutter UI scenario and physical camera workflow have not been verified in the latest checks. See [prototype demonstration](prototype-demonstration.md) for the evidence and live-demo gate. A task completion ratio is not a reliable weighted percentage of product implementation; do not represent 69.23% or 54.55% as the exact implemented diploma fraction.

## 3. Verification results

Earlier backend verification recorded 1300/1300 tests passed in 76 files. The subsequent full run (`npm test -- --maxWorkers=2`) recorded 1299/1300 passed, one timed-out test (5000 ms), and 75/76 passing files. The isolated retest passed in 3738 ms; this does not convert the failing full suite into a successful run. Root cause and repeatability remain unverified.

Latest local logs show health and readiness HTTP 200, catalog responses and two successful analysis requests. The student reported milk/soy findings with `needs_review` for Dark Chocolate, and empty findings with `needs_review` for a French product. Neither is proof of absence of allergens or safety. The exact original evidence/scope and UI presentation are not newly verified.

Dataset validation recorded 35 passing automated tests. Eight illustrative synthetic records validated successfully; the intentionally invalid fixture produced ten expected validation issues and a nonzero exit. This validates software behavior, not real-product data readiness or detection accuracy. No real dataset was checked in the latest run.

The local execution branch was `docs/capstone-mtr`, HEAD reported as `b510c3e`; empty local pa2-to-HEAD diff does not prove equivalence to the published MTR branch. See [automated test results](automated-test-results.md) and [technical update](audit/MTR-technical-verification-update.md).

## 4. Progress against plan

Before seven newly created MTR tasks, the original cohort was 18 Done, 6 In Progress, and 2 Open out of 26 (69.23% by unweighted issue count). Later, at approximately 13:59 UTC on 25 December, the expanded aggregate scope was 18 Done, 8 In Progress, and 7 Open out of 33 (54.55%). These are separate scope snapshots. Seven new tasks explain the denominator change; the same aggregate Done count is not evidence of lost work.

A YouTrack state-configuration correction automatically assigned a 25 December resolution date to existing Done issues. It must not be interpreted as historical progress. Six last visible transitions into Done were recorded in Activity and twelve dates remain Unknown. Calendar-week counters are partial and not formal historical sprint velocity. A trustworthy full historical burndown cannot be reconstructed; the original eight remaining tasks and later fifteen remaining expanded tasks are separate prospective points, not a continuous line.

The PA2 plan allocates 150 hours including 144 planned work hours and 6 contingency hours. These are not actual effort records or proof of executed historical sprints. Schedule and cost variances remain N/A due to missing comparable baseline/actual evidence. Planned financial contingency and EMV are not incurred expenses. See [progress metrics](progress-metrics.md) and [revised plan](revised-project-plan.md).

## 5. Risk management

The MTR register retains ten PA2 score/level pairs with no re-estimation, and adds R-11 (historical tracking data quality) without assessed probability, impact, cost or score. The correction addresses configuration but does not restore all missing transition records. Other risks remain subject to independent data, model, runtime, integration and backup checks. The latest test timeout is part of the integration/testing evidence; it has not been diagnosed or fixed on the basis of the isolated pass.

See [updated register](updated-risk-register.md) and [risk audit](audit/TAZA-41-risk-audit.md). No risk or mitigation is declared complete solely by this report.

## 6. Individual contribution and next work

This is an individual capstone; the student is responsible for product implementation, research, testing, project management, evidence review and explanation during the oral defense. The existing repository, PA2 artifacts and YouTrack tasks document this work. AI tools supported documentation and supervised task-management operations; see [AI use statement](ai-use-statement.md) and [AI log](ai-log.md).

Immediate MTR work: complete a fresh search-to-evidence Flutter demonstration, preserve the full and isolated test results accurately, review the documentation package, and prepare the Word report and oral explanation. The final `mtr` tag and Moodle submission remain pending.

Research work after the MTR includes completing the verified pilot, agreeing on the held-out grouping and evaluation configuration, conducting the independent comparison/error analysis, and deciding on any production integration based on evidence. No conclusion about hybrid superiority or clinical safety is asserted.

## 7. Submission evidence

- [Repository](https://github.com/AidosAidaruly/TazaScan) and [YouTrack](https://tazascan.youtrack.cloud/projects/TAZA).
- [MTR documentation index](README.md) with original evidence, audit records, charts and limitations.
- Prior PA2 documentation links remain fixed at the PA2 tag. This Markdown source is not the required Word submission; the final Word file, live demonstration, oral review and exact MTR tag are still separate deliverables.
