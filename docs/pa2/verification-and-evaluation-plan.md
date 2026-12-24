# Verification and Evaluation Plan

Verification plan, schedule, and risks · [TAZA-35](https://tazascan.youtrack.cloud/issue/TAZA-35) (Done for documentation). Independent experimental evaluation is tracked separately in [TAZA-17](https://tazascan.youtrack.cloud/issue/TAZA-17).

PA2 separates software acceptance, synthetic development experiments, and the final independent comparison. The [SRS](software-requirements-specification.md) is the register of FT and NFT acceptance IDs. The [PoC audit record](proof-of-concept.md) gives executed tests and reproducible commands. Acceptance criteria remain subject to project-end verification.

## Software verification

| Verification Area | Requirements | Method |
| --- | --- | --- |
| Product identification and catalog management | FR-01–03, 13, 20 | API and integration tests |
| Preprocessing and detection | FR-04–08, 11, 17 | Unit tests and annotated fixtures |
| Evidence and statement handling | FR-09, 10; NFR-12 | Evidence and scope validation tests |
| Interface and localization | FR-12; NFR-07, 08 | Manual UI and localization scenarios |
| Security and reliability | NFR-03–06, 09 | Access-control, regression, secret-scanning, and component tests |
| Research data and evaluation | FR-14–16, 18, 19; NFR-10, 11 | Schema validation, reproducibility, and comparative experiments |
| Performance | NFR-01, 02 | Controlled repeated latency measurements |

The PA2 criteria target warm detector P95 at **≤ 500 ms** for rules-v2 (NFT-01) and **≤ 2 s** for the experimental hybrid (NFT-02). They are proposed engineering targets. Predetermine workload and sample count, log hardware, runtime and model revisions, hold batch configuration fixed, and repeat comparable runs. Measure detector execution separately from API and database time and report cold initialization separately. Treat failures and abstentions explicitly. No pass is claimed for either target.

Finalize the mandatory acceptance checklist before delivery. Re-run protected and unauthenticated Admin scenarios (NFT-05), conduct a repository secret check (NFT-06), and complete the UI and locale checks (NFT-07 and NFT-08). The initial PoC tests are evidence toward NFT-03 and NFT-04. They do not constitute final acceptance.

## Dataset and split decisions

| Topic | PA2 proposal and current constraint |
| --- | --- |
| Coverage | Milk, eggs, soy, peanuts, and gluten-containing cereals. Prioritize Russian and Kazakh disclosures. Existing rule and synthetic research materials also include English and some mixed inputs. |
| Pilot | PA2 calls for 50 products, as summarized in the feedback record. PA1 proposed 50 verified product families. Confirm whether one eligible product per verified family is required and how review is counted. Both figures remain targets. |
| Extended target | Up to 360 product families, subject to data quality, feasibility, and supervisor approval. This is a proposal. |
| Split | PA2 proposes 70% development and 30% held out, with separation by research group. The current repository retains a provisional 60% development / 15% validation / 25% final test plan. Both remain pending and no final assignment is asserted. |
| Format and labels | Versioned JSONL, provenance, review and exposure records. The report summarizes declared, precautionary, not-declared, and uncertain labels. The repository schema further separates statement types and assessability. Exclude uncertain and unassessable cells from primary classification and report the excluded counts. |
| Leakage prevention | Keep related product families, near duplicates, and translations within the same research group. Exclude development-exposed families and AI-assisted labels from eligible independent testing, according to the existing policy. Keep holdout data out of model, dictionary, and threshold selection. |

Freeze the group definitions, rights and review policy, approved split, assessment masks, and final scoring definitions before independent evaluation. The repository's typed endpoint is an explicit choice compared with PA1's category-level wording. Record the supervisor's decision before opening the independent split. [PA1 protocol discrepancies](../evaluation-plan.md#protocol-discrepancies-and-decisions) · [Current grouped split](../diploma/allergen-dataset/splits/README.md) · [Existing methodology](../diploma/allergen-evaluation-methodology.md)

## Measurement and error analysis

| Arm | Method and role |
| --- | --- |
| Baseline | Frozen rules-v2, with unchanged ingredient rules and evidence. |
| NLP only | Standalone semantic comparison. Freeze the artifact and configuration before the approved run. |
| Controlled hybrid | Shared-input fusion experiment with evidence, scope, and attribution checks. |
| Deterministic reference extension | Additional rules-plus-reference control without NLP. It isolates deterministic coverage from semantic contribution. |

Use identical original inputs and reference masks for all arms. Score direct and precautionary cells as distinct typed outcomes and report ambiguity separately. The primary comparison is paired typed micro-F1. H0 is no improvement over rules-v2, and H1 is a positive improvement. Also quantify the difference from the deterministic reference control. Evaluate precision as TP/(TP+FP), recall as TP/(TP+FN), and F1 as the harmonic mean. Pool counts for micro-F1 and report macro-F1 and per-category metrics with denominators and undefined cases declared. Where support allows, estimate uncertainty by paired bootstrap over product families.

Report original-evidence validity and correctness against reference evidence separately. Check exact source span, statement scope, and original precautionary qualifier where required. The report's evidence validity target concerns emitted positive findings. Agree on denominator and matching against reviewed annotations before comparing. Report warm median and P95 latency and separate cold start. Record no-input, abstention and operational failure counts. In the existing end-to-end policy, failure returns no findings for scoring purposes. A rule-only fallback is counted separately from a successful hybrid run.

Analyze missed detections, unsupported additions or evidence, ambiguous language, source conflicts, and scope errors by language, category and statement type. Record dataset version, authorized split and input hashes, exposure exclusions, masks, rules version, pinned model, thresholds, runtime, fusion policy, environment, commands, and commit. Preserve approved evidence and results at the appropriate access level. Report negative or inconclusive findings. A production decision depends on independent evidence and approval. [Evaluation methodology](../diploma/allergen-evaluation-methodology.md) · [Development export](../diploma/allergen-dataset/BENCHMARK-EXPORT.md)
