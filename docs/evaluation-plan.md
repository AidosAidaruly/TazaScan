# Allergen Detection Evaluation Plan

## Research question and hypotheses

**Primary question** · To what extent does combining rule-based and NLP-based ingredient analysis improve potential allergen detection over a deterministic rule-based baseline while preserving ingredient-level explainability?

1. How does NLP-only detection perform relative to the deterministic baseline?
2. Does fusion improve recognition coverage within an acceptable false-positive limit?
3. How accurately does each method identify the supporting ingredient text?
4. Which ingredient expressions and label patterns cause errors?
5. What implementation and computational costs does fusion introduce?

**H0** · Hybrid detection yields no improvement in F1 over the deterministic baseline on held-out evaluation data. In terms of paired change, the difference is zero or negative.

**H1** · Hybrid detection yields a positive F1 improvement on the same held-out data.

An observed difference requires interpretation with uncertainty estimates and the preapproved precision guardrails. Neutral and negative results remain valid academic outcomes. No independent estimate is currently available. [Detailed research methodology](diploma/allergen-evaluation-methodology.md)

## Comparison methods

| ID | Method | Evaluation role |
| --- | --- | --- |
| M-01 | Deterministic rules-v2 using the versioned dictionary, source selection, normalization, and statement scope | Primary PA1 baseline. The repository already identifies the frozen implementation. |
| M-02 | Contextual or semantic NLP | Separate experimental method. Freeze the selected configuration before final evaluation. |
| M-03 | Rules plus NLP with controlled evidence fusion | Experimental method under evaluation. Preserve native evidence, trace attribution, and measure verified additions separately. |
| Additional research control | Rules plus deterministic ingredient references without NLP | Report it separately to distinguish reference coverage from semantic contributions. Its inclusion in the independent protocol requires confirmation. |

All arms use identical inputs, category coverage, annotations, and frozen scoring masks. Pin the baseline to `rules-v2/eaeu-allergens-v1/demo-dictionary-v1` at `d78617b7e9e45db17858286bdcd063fa59e4c36e` for the repository's comparison. PA1 anticipates development-stage configuration. Any secondary revised rules baseline would need its own version and declared comparison before the holdout is opened. [Research baseline and methodology](diploma/allergen-evaluation-methodology.md)

The controlled development study used 45 exposed synthetic fixtures and 506 assessed cells, including 34 positive direct or precautionary cells. Rules-v2 achieved 82.8% typed F1. Deterministic references and controlled fusion each achieved 84.7%. Controlled fusion recovered no uniquely correct typed cells beyond the deterministic reference arm. These measurements describe the synthetic study. The final evaluation values remain pending. [Controlled fusion study](../backend/api/research/allergen-nlp/hybrid/FUSION-V2.md)

## Dataset, annotation, and leakage controls

| Stage | Target | Purpose and status |
| --- | ---: | --- |
| Reviewed pilot | 50 verified product families | Validate the annotation process, detector behavior, and evaluation feasibility. Real acquisition is ongoing. |
| Extended dataset | 360 product families | Proposed for a broader comparison. Size remains subject to data availability, annotation quality, and supervisor approval. |

Use packaged-food declarations from approved records, public product sources with assessed rights, and verified package labels. Seek positive and supported textual-negative cells for each category, precautionary statements, and difficult expressions. Document English, Russian, Kazakh, and mixed-language coverage as supported by the reviewed data. Record the actual language and completeness of ingredient and warning sections separately. A website disclosure may support pilot development. Any separate independent evaluation stratum for such disclosures requires approval. [Acquisition workflow](diploma/allergen-dataset/COLLECTION-IMPORT.md) · [Evaluation methodology](diploma/allergen-evaluation-methodology.md)

The PA1 annotation sketch records sample and family identifiers, product identity, original ingredient text, language, category, annotation status, evidence text, source, and verification status. The repository makes the state explicit for each category and statement type across a 15-cell matrix. It separates direct, precautionary, and ambiguous evidence, uses exact original spans and qualifiers, and masks uncertain or unassessable cells. A supported negative describes the text within a verified scope. It cannot establish physical allergen absence. [Schema and validator](diploma/allergen-dataset/README.md) · [Annotation guidelines](diploma/allergen-dataset/annotation-guidelines.md)

Keep related variants, duplicate disclosures, and translated representations together at the family level. Preserve source rights and development exposure, including AI-assisted examples and affected families. Exclude assisted labels from independent gold data and agreement estimates. Separate exposed families from the independent test set and keep it unavailable for dictionary changes, model or fusion selection, or threshold tuning. Use the authorized development export for development work. [Development export](diploma/allergen-dataset/BENCHMARK-EXPORT.md)

## Protocol discrepancies and decisions

| Decision | PA1 report | Existing repository plan | Status |
| --- | --- | --- | --- |
| Family partition | 70% development and 30% held out. Training and validation may be split within development if needed. | Provisional 60% development, 15% validation, and 25% final test. The stated targets are 216, 54, and 90 at 360 records, subject to whole-family grouping. | Pending supervisor approval. Neither proposal establishes an assignment. Confirm how records and product families are counted before applying ratios. |
| Primary unit | Product sample × category. The report separately calls for precautionary results. | Product sample × category × statement type for the paired typed micro-F1 primary endpoint. Direct and precautionary cells are pooled for the typed endpoint and reported separately. Ambiguity has a separate endpoint. | Pending confirmation of the final endpoint. Keep typed and category-only summaries distinct where both are reported. |
| Baseline configuration | Configure the baseline on development data, then freeze it. | The historical rules-v2 snapshot is already frozen. | Confirm the frozen comparison and any separately versioned secondary baseline before evaluation. |
| Evidence | Correctly supported detections divided by evaluated true positives. | Original-slice validity and recovery of annotated evidence can be reported separately. | Confirm the matching rule and denominator, including how grouped evidence, qualifiers, and multiple occurrences are treated. |

[Provisional grouped split](diploma/allergen-dataset/splits/README.md) · [Existing endpoint and failure policy](diploma/allergen-evaluation-methodology.md)

## Metrics and reporting

The unit definition controls the counts. A true positive is a predicted positive supported by the reference, a false positive is an unsupported predicted positive on an assessable unit, and a false negative is a missed assessable reference positive. A true negative refers only to a supported text-negative unit. A wrong statement type can yield a false positive and a false negative when both cells are assessable in the typed protocol.

| Measure | Definition or reporting rule |
| --- | --- |
| Precision | TP / (TP + FP). Higher values indicate fewer unsupported predictions relative to the number predicted. |
| Recall | TP / (TP + FN). Higher values indicate fewer missed supported mentions. |
| F1 | 2 × Precision × Recall / (Precision + Recall). Pool counts for micro-F1. Report category results and macro-F1 where supported. |
| Ingredient evidence correctness | Correctly supported detections / evaluated true positives, using a prespecified match against annotation. Report exact original-slice validity separately. |
| Error counts | Report FP and FN, eligible denominators, uncertain or unassessable cells, and source and language breakdowns. |
| Runtime | Compare detector execution on the same hardware and software. Record warm-up and batch settings. Report median and p95, separating runtime from HTTP and database delay. |
| Coverage and failures | Report attempted inputs, no-input outcomes, abstentions, missing outputs, and operational failures. For the repository's end-to-end comparison, count an operational failure as no returned findings and report the common successful subset separately. |

If support permits, use paired bootstrap confidence intervals with product families as resampling units. Report undefined metrics when their denominator is zero. A rules-only fallback does not count as successful hybrid execution. [Existing scoring policy](diploma/allergen-evaluation-methodology.md)

| Planned output | Rule-based | NLP-based | Hybrid |
| --- | --- | --- | --- |
| Micro precision, recall, and F1 | Pending | Pending | Pending |
| Category results and macro-F1 | Pending | Pending | Pending |
| Evidence correctness and qualifier checks | Pending | Pending | Pending |
| False positives and false negatives | Pending | Pending | Pending |
| Median and p95 detector execution time | Pending | Pending | Pending |

## Procedure and reproducibility

1. Approve sources and rights, collect and verify disclosures, and version the annotation guide.
2. Annotate and review the five categories and the original evidence. Resolve grouping and source conflicts, and record exclusions.
3. Approve and freeze family splits and scoring masks before access to the independent test data.
4. Use approved development inputs to check reproducibility, select NLP and fusion configurations, and freeze all comparison arms.
5. Run the methods on the same approved held-out inputs and calculate the declared metrics, including paired differences and confidence intervals when supported.
6. Analyze errors, execution cost, and uncertainty. Publish permitted aggregate findings and document restrictions on access or redistribution.

Record dataset and annotation versions, split and source manifests, effect and threshold decisions, dictionary version, model and artifact identity, fusion configuration, scripts, environment, and commit IDs. Store results and permitted reproducibility assets with versioned documentation. Use access-controlled or permitted references where the source material cannot be distributed.

## Error analysis and threats to validity

Audit missing dictionary entries, language and spelling variation, compound ingredients, ambiguous terminology, incorrect contextual interpretation, confused precautionary scope, incorrect evidence, incomplete sources, and fusion conflicts. Separate deterministic reference gains from semantic additions.

| Threat | Mitigation |
| --- | --- |
| Small sample and class imbalance | Report family and label counts and category-level metrics. Expand only within approved collection and review limits. |
| Annotation subjectivity and limited independent review | Use a versioned guide, distinct review when feasible, reconciliation or adjudication, and disclose review limits. |
| Family leakage and selection bias | Freeze assignments by family, screen exposure, select on development data, and record the locked holdout protocol. |
| Missing source information and language variation | Bookkeep ingredient and warning completeness, apply the same masks, and report language and source strata. |
| Runtime dependence | Record hardware, software, and inference settings and compare like-for-like timing. |

## Decisions pending approval

The supervisor should confirm dataset size and unit of sampling, the 70/30 versus 60/15/25 design, independent holdout custody, the scoring unit and evidence criteria, permissible source strata and redistribution, terminology and language coverage, review and AI-assistance eligibility, formal precision and improvement thresholds, and the NLP, fusion, and reference-control configurations to freeze. Production use is a separate decision after independent evidence is available. [Scope and acceptance criteria](scope-and-success-criteria.md)
