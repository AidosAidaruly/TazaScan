# MTR — Midterm Review: Prototype Demonstration

**Project:** Development of a Mobile Application for Potential Allergen Detection Based on Hybrid Food Ingredient Analysis (TazaScan)\
**Student:** Aidos Aidaruly, SE-2413, 241163\
**Assessment deadline:** 27 December 2026, 23:59 (Moodle, student-reported)\
**Evidence cutoff:** 25 December 2026. Actual submission time and final MTR tag are not yet established.

This package supports the Capstone Project midterm review. It documents the existing rules-v2 consumer prototype and separate experimental NLP/hybrid research, initial verification, progress tracking, risk management, and AI use. The package contains documentation only. It does not claim that the Flutter UI was freshly verified at MTR, that all latest tests passed, that the research dataset is complete, or that independent model evaluation has occurred.

## Documents

| Artefact | Purpose | Tracking |
| --- | --- | --- |
| [Progress report (Markdown)](progress-report.md) | MTR progress, evidence and open work; source for the separate Word report | TAZA-42, TAZA-43 |
| [Prototype demonstration](prototype-demonstration.md) | Core user scenario, available API evidence, and live UI checklist | TAZA-38 |
| [Automated test results](automated-test-results.md) | Prior/latest results, timeout, isolated retest, reproduction and validator evidence | TAZA-39 |
| [Progress metrics](progress-metrics.md) | Original 26-task baseline, later 33-task scope, partial throughput and variance limitations | TAZA-40 |
| [Updated risk register](updated-risk-register.md) | PA2 score baseline retained; observed tracking issue R-11 remains unassessed | TAZA-41 |
| [Risk-register audit](audit/TAZA-41-risk-audit.md) | Confirmed evidence, unknowns and follow-up for every risk | TAZA-41 |
| [Minimal technical checks](audit/TAZA-38-39-minimum-checks.md) | Local check plan and gates | TAZA-38, TAZA-39 |
| [Technical verification update](audit/MTR-technical-verification-update.md) | Student-reported local follow-up; no new UI verification | TAZA-38, TAZA-39 |
| [Revised project plan](revised-project-plan.md) | PA2 planned allocation and remaining work; no invented hours or dates | TAZA-40 |
| [AI Use Statement](ai-use-statement.md) | Tools, use and responsibilities; verify completeness before submission | TAZA-42 |
| [AI Log](ai-log.md) | Key MTR prompts and outputs | TAZA-42 |

## Evidence

- [Original 26-task snapshot](evidence/baseline-task-status.csv), [updated 33-task snapshot](evidence/updated-task-status.csv), [recorded transitions](evidence/recorded-done-transitions.csv), [weekly throughput](evidence/weekly-throughput.csv), [burndown baseline](evidence/burndown-baseline.csv), [scope addition](evidence/scope-addition.csv).
- [Task status](diagrams/task-status.svg), [scope comparison](diagrams/scope-comparison.svg), [weekly throughput](diagrams/weekly-throughput.svg), [burndown baseline](diagrams/burndown-baseline.svg).
- [Technical check-results CSV](audit/TAZA-38-39-check-results.csv), [sanitized latest command evidence summary](evidence/local-verification-summary.csv).

## Repository traceability

[Repository](https://github.com/AidosAidaruly/TazaScan) · [YouTrack](https://tazascan.youtrack.cloud/projects/TAZA) · [PA2 reference](https://github.com/AidosAidaruly/TazaScan/tree/pa2/docs/pa2)

Original PA2 commit: `b510c3ea39017a096269340e93ff47b2d6dcd67e`. At the read-only review, `mtr-documentation` was one documentation-only commit ahead with the updated risk register. The local test branch and remote branch are recorded separately; no fresh test run is attributed to an undocumented revision.

The final `mtr` tag must be created only after reviewing approved submission materials and verifying exact repository state. Keep the original PA1/PA2 tags unchanged. The separate Word report and live oral review are still to be prepared. Do not claim final submission until it has occurred.
