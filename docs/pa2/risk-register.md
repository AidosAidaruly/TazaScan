# Risk Register

Verification plan, schedule, and risks · [TAZA-35](https://tazascan.youtrack.cloud/issue/TAZA-35) (Done for documentation).

The student developer owns every risk in the PA2 register. The supervisor reviews methodological and scope-related responses. Review risks at the end of each sprint. Probability and impact scores, direct costs, and contingency figures are planning assumptions.

## Qualitative and quantitative assessment

Probability levels 1–5 correspond to 10%, 25%, 50%, 75%, and 90%. Impact ranges from negligible (1) to critical (5). The score is probability level × impact level. Low is 1–4, Medium 5–9, High 10–16, and Critical 17–25.

| ID | Risk | P | I | Score / Level | Estimated Direct Cost (KZT) | Response | Owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R-01 | Insufficient verified ingredient data | 4 | 5 | 20 / Critical | 10,000 | Pilot annotation and source verification | Student developer |
| R-02 | No improvement from hybrid detection | 4 | 4 | 16 / High | 0 | Retain baseline; report results objectively | Student developer |
| R-03 | Dataset leakage or annotation inconsistency | 3 | 5 | 15 / High | 0 | Group-based partitioning and review | Student developer |
| R-04 | Unsupported allergen findings | 3 | 5 | 15 / High | 0 | Validate evidence and statement scope | Student developer |
| R-05 | NLP runtime incompatibility | 3 | 4 | 12 / High | 15,000 | Pin model and runtime versions | Student developer |
| R-06 | Schedule delays | 4 | 4 | 16 / High | 0 | Prioritize critical work and review progress | Student developer |
| R-07 | Unexpected infrastructure costs | 2 | 3 | 6 / Medium | 20,000 | Local execution and spending limits | Student developer |
| R-08 | External catalog data issues | 3 | 3 | 9 / Medium | 0 | Source validation and provenance | Student developer |
| R-09 | Repository or dataset loss | 2 | 5 | 10 / High | 5,000 | Version control and backups | Student developer |
| R-10 | API or interface integration defects | 3 | 4 | 12 / High | 0 | Incremental integration and regression testing | Student developer |

The score calculation yields **one Critical, seven High, and two Medium** risks. Zero direct cost means no additional cash outlay is currently assumed. The time, quality, and scope impacts still matter.

[Rendered risk assessment matrix](diagrams/risk-assessment-matrix.svg) · [Editable Mermaid source](diagrams/risk-assessment-matrix.mmd)

## Financial exposure and contingency

EMV equals estimated probability × estimated direct cost. The financial column includes only risks with nonzero direct cost.

| Risk | Probability | Potential Cost (KZT) | EMV (KZT) |
| --- | --- | --- | --- |
| R-01 | 75% | 10,000 | 7,500 |
| R-05 | 50% | 15,000 | 7,500 |
| R-07 | 25% | 20,000 | 5,000 |
| R-09 | 25% | 5,000 | 1,250 |
| Total |  | 50,000 | 21,250 |

**Verified calculation** · 7,500 + 7,500 + 5,000 + 1,250 = **21,250 KZT**. The proposed **25,000 KZT** contingency is **3,750 KZT** above the estimated exposure. The **six-hour** time reserve is already included in WP-12 and the 150-hour total. Neither reserve represents money spent or hours worked. Escalate material data, runtime, or schedule changes to the supervisor. [Work-package schedule](project-plan-and-effort-estimate.md)
