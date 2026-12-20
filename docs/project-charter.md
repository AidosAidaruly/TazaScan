# TazaScan Project Charter

**Capstone Project PA1 · Astana IT University · Software Engineering · Academic year 2026–2027**

| Item | Charter |
| --- | --- |
| Project | TazaScan |
| Diploma topic | Development of a Mobile Application for Potential Allergen Detection Based on Hybrid Food Ingredient Analysis |
| Delivery | Individual diploma project over 10 weeks and 150 course hours |
| Ownership | One student leads and delivers the project. The academic supervisor reviews the scope and research decisions. The public academic credits appear in the root README. |
| Project records | GitHub for versioned work and review. YouTrack for engineering, research, testing, and diploma tasks. |

[Academic credits](../README.md#diploma-project) · [GitHub repository](https://github.com/AidosAidaruly/TazaScan) · [YouTrack task board](https://tazascan.youtrack.cloud/projects/TAZA)

## Problem and purpose

People who need to avoid a food ingredient can struggle to interpret unfamiliar terms, nested ingredient lists, and precautionary wording. TazaScan already provides access to packaged-food information. The capstone extends it with explainable potential allergen detection and investigates whether semantic NLP can add useful evidence to deterministic matching. The study compares methods under the same conditions and accepts a neutral or negative result when the evidence supports it. [Project proposal](project-proposal.md) · [Evaluation plan](evaluation-plan.md)

## Stakeholders and responsibilities

| Stakeholder | Role |
| --- | --- |
| Consumers with food allergies or dietary restrictions, parents and caregivers, and consumers interested in ingredients | Use the product workflow and need understandable evidence and limits. Preliminary interviews inform requirements. |
| Product catalog administrators | Curate product and source information used by the application. |
| Student | Owns requirements, design, backend and mobile work, research implementation, dataset preparation, annotation, testing, evaluation, documentation, and coordination. Task and repository evidence support the individual contribution. |
| Academic supervisor | Reviews the scope, annotation and source policies, dataset targets, final partitions, evaluation design, and any proposal for production NLP integration. |
| Instructor and assessment committee | Review the submission and assess the student's contribution and understanding through the report, repository evidence, and oral defence. |

## Prior work and MVP boundary

| Area | PA1 snapshot |
| --- | --- |
| Existing platform | Flutter product lookup, barcode scanning, product search, nutrition and ingredient display, and administration backed by the Express API and PostgreSQL. [Architecture](architecture.md) |
| Application MVP | The rules-v2 detector covers milk, egg, soy, peanut, and gluten-containing cereals. Product Details shows original evidence and separates direct, precautionary, ambiguous, and insufficient-data outcomes. [Allergen design](diploma/allergen-domain-design.md) |
| Research implementation | Offline semantic NLP, deterministic reference checks, and experimental hybrid fusion are available for comparative study. Existing measurements use exposed synthetic development fixtures. [Model-selection research](diploma/nlp-model-selection-research.md) · [Controlled fusion results](../backend/api/research/allergen-nlp/hybrid/FUSION-V2.md) |
| Research still open | Real pilot acquisition is ongoing. The planned pilot is 50 verified product families. The proposed extended target is 360 families. Independent evaluation and any production NLP decision are pending. [Dataset workflow](diploma/allergen-dataset/README.md) · [Pending decisions](evaluation-plan.md#decisions-pending-approval) |

The report's application MVP is the five-category scope. Formal confirmation of the final acceptance thresholds and research design belongs to the supervisor review. [Scope and measurable criteria](scope-and-success-criteria.md)

## Work priorities and evidence

| Work area | Owner | Evidence to maintain |
| --- | --- | --- |
| Requirements, related work, and scope | Student | PA1 documents, interview summaries, design decisions, and the task board. |
| Application baseline and integration | Student | Existing detector, API and Flutter tests, and a reproducible demonstration. |
| Dataset readiness and the pilot | Student | Versioned guidance, provenance and review policy, and approved aggregate progress for TAZA-13. |
| Comparative research | Student | Reproducible configuration and benchmark records for TAZA-15 and TAZA-16, followed by a report once independent evaluation is authorized and complete. |
| Submission and oral defence | Student | Word report, repository access, fixed submission tag when authorized, AI disclosure, and evidence the student can explain or reproduce. |

The 10-week time box applies to the course scope. Dataset availability, the effort of independent annotation, and local computing resources constrain the extended evaluation. [Scope constraints](scope-and-success-criteria.md#constraints-and-risks) · [Dataset work](https://tazascan.youtrack.cloud/issue/TAZA-13) · [NLP work](https://tazascan.youtrack.cloud/issue/TAZA-15) · [Hybrid work](https://tazascan.youtrack.cloud/issue/TAZA-16)

## PA1 assessment coverage

| Assignment requirement | Repository evidence |
| --- | --- |
| Week 1 charter and prior-work snapshot | This charter records the individual role, stakeholders, objectives, scope, and application MVP. |
| Proposal and evidence of relevance | The proposal records the aim, measurable objectives, and five exploratory user interviews, with a trace from findings to requirements. [Proposal](project-proposal.md) |
| Critical literature review | Thirteen scientific publications and one regulation inform design decisions. The review preserves the PA1 reference numbering. [Literature review](literature-review.md) |
| Existing systems and technology decisions | Four applications are compared on nine common criteria. Five stack decisions and the detection approaches compare three alternatives each. [System comparison](existing-system-comparison.md) · [Technology comparison](technology-comparison.md) |
| Scope, success criteria, and research design | The documents specify the five-category MVP, verifiable acceptance targets, hypotheses, baseline, and metrics. [Scope](scope-and-success-criteria.md) · [Evaluation plan](evaluation-plan.md) |
| Repository progress and AI disclosure | The README indexes the submission documents. Git and YouTrack provide work evidence. The AI statement describes tool use, and the log preserves available key prompts. [README](../README.md#academic-documentation--capstone-project) · [AI disclosure](ai-use-statement.md) · [AI prompt log](ai-log.md) |

The assignment is assessed through the report and oral defence. The student must confirm the Moodle deadline, reviewer access to the repository and task board, and the final Word submission with its AI statement. The assignment requires the repository link and the fixed `pa1` tag for the submitted version. The tag is a submission action after review and approval.
