# Project Plan and Effort Estimate

Verification plan, schedule, and risks · [TAZA-35](https://tazascan.youtrack.cloud/issue/TAZA-35) (Done for documentation).

The PA2 schedule allocates 150 course hours over ten weeks. These are forward planning estimates and do not measure previous TazaScan development. The student owns engineering, research, testing, and delivery. The supervisor reviews academic scope and research decisions. The [backlog](product-backlog.md) links requirements and repository evidence.

## Work packages and dependencies

| ID | Work Package | Hours | Dependencies |
| --- | --- | --- | --- |
| WP-01 | Project definition and literature review | 12 | — |
| WP-02 | Requirements and backlog | 10 | WP-01 |
| WP-03 | Architecture and ADRs | 12 | WP-02 |
| WP-04 | PoC verification | 10 | WP-03 |
| WP-05 | Dataset collection and annotation | 30 | WP-01 |
| WP-06 | Baseline verification | 8 | WP-04 |
| WP-07 | NLP configuration and refinement | 16 | WP-04, 05 |
| WP-08 | Hybrid fusion refinement | 14 | WP-06, 07 |
| WP-09 | API and interface verification | 10 | WP-08 |
| WP-10 | Comparative evaluation and testing | 12 | WP-05, 08 |
| WP-11 | Documentation and delivery | 10 | WP-09, 10 |
| WP-12 | Contingency reserve | 6 | — |
| Total |  | 150 |  |

The planned activity total is **144 hours**, with **6 hours of contingency**. WP-05 may start after project definition and continue across three sprints. WP-07 depends on the PoC and dataset work. WP-08 follows rules verification and NLP configuration. WP-09 and WP-10 feed final delivery. Keep those dependencies when arranging work within a sprint.

## Five two-week sprints

| Weeks | Planned Work Allocation | Hours | Milestone |
| --- | --- | --- | --- |
| 1–2 | WP-01 (12), WP-02 (4), WP-05 (14) | 30 | PA1 package |
| 3–4 | WP-02 (6), WP-03 (12), WP-04 (10), WP-05 (2) | 30 | PA2 package |
| 5–6 | WP-05 (14), WP-06 (8), WP-07 (8) | 30 | Verified dataset and method preparation |
| 7–8 | WP-07 (8), WP-08 (14), WP-09 (8) | 30 | Frozen evaluation configuration and initial integration verification |
| 9–10 | WP-09 (2), WP-10 (12), WP-11 (10), WP-12 (6) | 30 | Final evaluation and delivery |
| Total |  | 150 |  |

Each sprint allocates 30 hours. The allocations sum to 150 hours and reconcile to the hours of all twelve work packages. The PA2 package is the week-four milestone. Approve dataset readiness before independent execution, then freeze the methods and evaluation decisions before opening held-out data. If the dataset or runtime prevents a milestone, review scope and schedule with the supervisor. [Risk and contingency](risk-register.md) · [Evaluation gates](verification-and-evaluation-plan.md)
