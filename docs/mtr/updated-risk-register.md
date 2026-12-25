# MTR Risk Register

Review date: 2026-12-25. Tracking issue: TAZA-41.

This review builds on the PA2 baseline in ../pa2/risk-register.md. Its probability, impact, cost and reserve figures are planning assumptions, not actual expenditure or measured outcomes. The student developer is the baseline owner. Scores below are retained from PA2, not re-estimated at MTR; risk closure and residual levels require evidence.

## Existing risks: MTR follow-up

| ID | PA2 risk | PA2 score | Next review or response |
| --- | --- | --- | --- |
| R-01 | Insufficient verified ingredient data | 20 / Critical | Continue source verification and annotation review; confirm coverage before lowering the rating. |
| R-02 | No improvement from hybrid detection | 16 / High | Retain the baseline and report comparative results objectively; improvement is not assumed. |
| R-03 | Dataset leakage or annotation inconsistency | 15 / High | Review grouped splits and annotations; preserve evidence of the review. |
| R-04 | Unsupported allergen findings | 15 / High | Validate evidence and keep claims within verified scope. |
| R-05 | NLP runtime incompatibility | 12 / High | Pin versions and record reproducible execution and limitations. |
| R-06 | Schedule delays | 16 / High | Prioritize critical work and review remaining deliverables against the current plan. Historical schedule variance is not established. |
| R-07 | Unexpected infrastructure costs | 6 / Medium | Monitor spending and favor local execution; PA2 cost is an assumption. |
| R-08 | External catalog data issues | 9 / Medium | Validate source and provenance; retain original evidence. |
| R-09 | Repository or dataset loss | 10 / High | Maintain version control and verify backups. |
| R-10 | API or interface integration defects | 12 / High | Continue incremental integration and regression checks; record results. |

The entries are follow-up actions, not claims that the mitigation has been completed or the risk eliminated.

## R-11: Historical task-tracking data quality

Status: issue observed; residual risk remains. Owner: student developer. Probability, impact, cost and score: not assessed. These are not zero.

On 25 December, marking the YouTrack Done state as resolved and recalculating the report caused automated resolved dates on previously Done tasks. The resulting 25 December burndown drop must not be represented as historical progress. Of 18 tasks then in Done, the Activity review found six recorded transitions to Done and 12 without a visible transition date. A recorded transition is not independent proof of actual completion; dates without evidence remain unknown.

Response: exclude the automatic resolved dates from retrospective completion counts; report the 25 December status snapshot separately; retain the verified Activity evidence and its limitations; use independent dated evidence only where it supports a specific claim; and record state changes prospectively. Do not fabricate missing dates, sprints or hours. The complete historical burndown and numerical schedule/cost variance cannot be reconstructed from these records alone.
