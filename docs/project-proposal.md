# TazaScan Project Proposal

**Diploma topic** · Development of a Mobile Application for Potential Allergen Detection Based on Hybrid Food Ingredient Analysis

This individual Software Engineering capstone builds on the existing TazaScan application at Astana IT University. The [charter](project-charter.md) describes responsibilities, and the [academic credits](../README.md#diploma-project) identify the student and supervisor. The proposal fits a 10-week, 150-hour course by retaining the existing application stack and limiting the detector study to five categories.

## Problem, users, and aim

Packaged-food ingredient lists can contain unfamiliar synonyms, compound ingredients, technical terms, and precautionary statements. Reading them across languages takes time and requires knowledge that consumers may lack. Searching by barcode helps locate a disclosure, but a product record can contain incomplete or conflicting ingredient and warning information.

The aim is to develop, integrate, and evaluate explainable potential allergen detection using deterministic rules, semantic NLP, and experimental evidence fusion. The research asks whether hybrid analysis improves detection over a deterministic baseline while preserving traceability to the original wording. The application reports textual evidence and uncertainty. It cannot diagnose allergies, establish undeclared manufacturing risks, or guarantee safety.

| Target user | Need |
| --- | --- |
| Consumers with food allergies | Find potential allergen mentions and see the corresponding text. |
| Consumers with dietary restrictions | Interpret unfamiliar ingredient expressions and disclosure limits. |
| Parents and caregivers | Access ingredient and precautionary information while choosing products. |
| Consumers interested in food composition | Understand the basis of an ingredient finding. |
| Product catalog administrators | Maintain product data, provenance, and ingredient quality. |

## Objectives and expected outcomes

| Objective | Evidence of completion |
| --- | --- |
| O1. Analyze research, comparable applications, and detection methods. | A critical literature matrix and consistent product comparison. [Literature review](literature-review.md) · [System comparison](existing-system-comparison.md) |
| O2. Specify functional and non-functional requirements. | Trace user needs to preprocessing, evidence, coverage and insufficient-data behavior, and define reproducibility and performance measures. |
| O3. Design extensible rule-based, NLP-based, and hybrid paths. | Document interfaces and trade-offs against a stable application architecture. [Technology comparison](technology-comparison.md) |
| O4. Develop and refine the five-category rule detector. | Verify runtime coverage and scope behavior using functional tests. The integrated rules-v2 implementation provides the baseline. |
| O5. Implement experimental NLP and hybrid evidence fusion. | Versioned offline research implementations with controls and attribution. |
| O6. Prepare an annotated packaged-food evaluation dataset. | Review the planned 50-family pilot. Consider expansion toward the proposed 360 families after dataset, review, and approval gates. |
| O7. Integrate analysis and ingredient evidence into the product workflow. | Verify the REST endpoint and the Flutter presentation of rules-v2 evidence and uncertainty. |
| O8. Compare the methods. | Report precision, recall, F1, evidence correctness, and computational measurements on approved, identically scored inputs. |
| O9. Analyze errors and limitations. | Explain false positives, false negatives, unclear terminology, incomplete disclosures, and fusion errors. |
| O10. Make the work reproducible. | Document source and annotation policy, configurations, procedures, results, and implementation or deployment instructions as applicable. |

The expected outputs include the application integration, three comparable detection implementations, a reviewed dataset, reproducible comparative results, an error and limitations report, and documentation. The implementation already retrieves catalog products by barcode or search and shows rule evidence on Product Details. The offline benchmark investigates other detection methods. Progress and planned acceptance criteria are recorded separately. [Application status](../README.md#allergen-detection) · [Scope and success criteria](scope-and-success-criteria.md) · [Evaluation plan](evaluation-plan.md)

## Preliminary user interviews

PA1 reuses exploratory findings from the first pre-defence. Five people who regularly buy packaged food completed short semi-structured interviews with the same seven core questions. The questions covered checking ingredient lists, understanding unfamiliar terms, actively avoiding ingredients, experiences of uncertainty, interest in automated detection, preference for a triggering-ingredient explanation, and other information used when buying food.

Participants reported varying ingredient-checking habits. Small print, complex terminology, and unfamiliar names made some labels difficult to interpret. Some concerns involved sugar, additives, preservatives, or other dietary preferences. These concerns help explain the demand for clear ingredient information. They do not establish a demand for detecting those substances as allergens.

| Reported finding | Participants | Share of this sample |
| --- | ---: | ---: |
| Difficulty interpreting unfamiliar ingredients | 5 of 5 | 100% |
| Past uncertainty about an ingredient they wanted to avoid | 5 of 5 | 100% |
| Perceived usefulness of automated potential allergen detection | 5 of 5 | 100% |
| Preference for an explanation identifying the triggering ingredient | 5 of 5 | 100% |

| ID | User need | Requirement informed by the interviews |
| --- | --- | --- |
| UN-01 | Difficult ingredient terminology | Normalize and analyze ingredient text. |
| UN-02 | Uncertainty about unwanted ingredients | Identify potential mentions within the five supported categories. |
| UN-03 | Understand a finding | Display the original ingredient evidence. |
| UN-04 | Convenient access to product information | Integrate analysis with the existing product identification workflow. |
| UN-05 | Know when analysis is limited | Show insufficient-data and coverage limitations explicitly. |

The sample is small and exploratory. It does not represent the general population or people with medically diagnosed food allergies. The findings reflect reported needs, without measuring actual accuracy, safety, or clinical reliability. Interest in prices, expiration dates, nutrition, and ingredient quality does not expand the research scope. The proposed requirements remain design choices informed by this preliminary evidence. [Research scope](scope-and-success-criteria.md) · [Planned technical evaluation](evaluation-plan.md)
