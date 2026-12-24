# Supervisor Feedback and Project Response

Supervisor feedback confirmation · [TAZA-36](https://tazascan.youtrack.cloud/issue/TAZA-36) (In Progress).

The recommendations and responses below are attributed to PA2 report §12, Table 14. This is the report's summary. The documents linked below show how the project records the response. Consultation dates, signatures, and separate approval records are unconfirmed.

| Recommendation | Project Response | Current response evidence |
| --- | --- | --- |
| Retain the proposed architecture and hybrid approach. | Preserve the modular architecture and validate hybrid detection experimentally. | [ADR-001 and ADR-002](architecture-decision-records.md) |
| Begin with a pilot dataset of 50 products. | Prioritize pilot annotation before gradual expansion. | [Pilot target and protocol](verification-and-evaluation-plan.md#dataset-and-split-decisions) |
| Ensure annotation quality and Russian/Kazakh representation. | Include provenance, language coverage, and annotation review in the dataset workflow. | [Annotation workflow](../diploma/allergen-dataset/ANNOTATION-WORKFLOW.md) |
| Use identical test data and consistent metrics. | Apply a shared held-out dataset and Precision, Recall, and F1-score. | [Shared-input evaluation plan](verification-and-evaluation-plan.md#measurement-and-error-analysis) |
| Analyze incorrect predictions. | Include method-specific error analysis. | [Error analysis plan](verification-and-evaluation-plan.md#measurement-and-error-analysis) |
| Justify final method selection experimentally. | Base production integration on independent evaluation results. | [PoC conclusions and limits](proof-of-concept.md#interpretation) |

Before submission, the student should confirm that this summary accurately reflects the consultations and provide whatever separate feedback evidence the instructor requires. Dataset expansion, partition proportions, final scoring definitions, and production adoption remain separate approval decisions. [Pending decisions](verification-and-evaluation-plan.md#dataset-and-split-decisions)
