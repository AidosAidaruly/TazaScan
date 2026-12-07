# TazaScan allergen domain design

## Diploma objective and scope

*Development of a Mobile Application for Potential Allergen Detection Based on Hybrid Food Ingredient Analysis* extends TazaScan with explainable screening of the ingredient information available for a selected packaged product. The diploma evaluates whether adding NLP improves a rule-based baseline on the same labeled inputs. Consumers will see potential findings, exact source evidence, and the limits of the analysis in the existing product details flow. The scope is ingredient analysis and experimental evaluation. Personalized nutrition, meal planning, medical advice, and product safety certification are outside the diploma scope. [Pre-defense report](pre-defense-1/SE-2413_Aidaruly_ProbPeriod1.pdf)

## Architecture and implementation status

TAZA-20 establishes the independent backend domain in `backend/api/src/allergens/`. The versioned category registry, planned demonstration list, and TypeScript input, result, and error contracts are implemented and tested. The registry describes the planned scope of the diploma. The demonstration list is configuration for future work. [Taxonomy](../../backend/api/src/allergens/taxonomy.ts) · [Contracts](../../backend/api/src/allergens/types.ts)

The planned analysis service will read the exact selected product record, preprocess the available ingredient text with source locations, run the rule baseline or hybrid method, and assemble evidence-backed results. The planned `GET /products/:id/allergen-analysis` endpoint will serve the existing Flutter product details screen. The detector, preprocessing, NLP adapter, route, and Flutter integration are pending. The initial integration can use existing product fields without a Prisma migration. Allergen analysis has its own result contract and does not contribute to TazaScore, Nutri-Score, or Halal Check. [Component diagram](pre-defense-1/diagrams/component-diagram.mmd)

## Regulatory foundation

The Stage 2 design uses TR CU 022/2011 on food labeling, adopted under Decision No. 881, as its primary EAEU reference. Article 4, Part 4.4, points 13–17 address composition labeling, the 15 listed entries, and information about possible presence. Point 14 includes sulfur dioxide and sulfites when their total exceeds 10 mg/kg or 10 mg/L, expressed as sulfur dioxide. It includes lactose under milk and gives a narrow exception for fish gelatin used as a base in preparations containing vitamins and carotenoids. Point 17 addresses possible presence when a listed component was unused but its presence cannot be fully excluded. These are labeling provisions. The category IDs, source policy, and statuses below are TazaScan design decisions. [EEC regulation and amendment register](https://eec.eaeunion.org/comission/department/deptexreg/tr/PischevkaMarkirovka.php) · [Article 4.4 consolidated text](https://www.consultant.ru/document/cons_doc_LAW_124614/69bd4f53fec865778fcae57126f17dc853f4fa81/)

Regulatory item 2 covers aspartame and aspartame–acesulfame salt. Point 15 provides for a phenylalanine-source warning when they are used. TazaScan registers `phenylalanine_source` as a separate notice outside the 14 analysis categories and outside the planned allergen metrics. Consumer presentation of that notice remains pending. [Article 4.4, points 14–15](https://www.consultant.ru/document/cons_doc_LAW_124614/69bd4f53fec865778fcae57126f17dc853f4fa81/)

### Registered taxonomy and planned coverage

The taxonomy includes all 14 groups below under `eaeu-allergens-v1`. The first demonstration is planned for the five marked groups. The full diploma taxonomy retains all 14, with the other nine planned after the initial demonstration. Coverage claims will depend on implemented rules, reviewed terminology, and evaluation evidence.

| Category ID | English | Russian | Kazakh | Regulatory item | Planned milestone |
|---|---|---|---|---:|---|
| `peanut` | Peanut | Арахис | Жержаңғақ | 1 | Initial demonstration |
| `mustard` | Mustard | Горчица | Қыша | 3 | Full taxonomy |
| `sulphur_dioxide_sulphites` | Sulfur dioxide and sulfites | Диоксид серы и сульфиты | Күкірт диоксиді және сульфиттер | 4 | Full taxonomy |
| `gluten_cereals` | Cereals containing gluten | Злаки, содержащие глютен | Құрамында глютен бар дәнді дақылдар | 5 | Initial demonstration |
| `sesame` | Sesame | Кунжут | Күнжіт | 6 | Full taxonomy |
| `lupin` | Lupin | Люпин | Люпин | 7 | Full taxonomy |
| `molluscs` | Molluscs | Моллюски | Моллюскалар | 8 | Full taxonomy |
| `milk` | Milk | Молоко | Сүт | 9 | Initial demonstration |
| `nuts` | Nuts | Орехи | Жаңғақтар | 10 | Full taxonomy |
| `crustaceans` | Crustaceans | Ракообразные | Шаян тәрізділер | 11 | Full taxonomy |
| `fish` | Fish | Рыба | Балық | 12 | Full taxonomy |
| `celery` | Celery | Сельдерей | Балдыркөк | 13 | Full taxonomy |
| `soy` | Soy | Соя | Соя | 14 | Initial demonstration |
| `egg` | Egg | Яйца | Жұмыртқа | 15 | Initial demonstration |

The Russian and Kazakh strings are short application labels. Before finalizing the lexicon and consumer wording, verify the regulatory treatment of cereal and nut species, derivatives, explicit gluten-removal wording, and exceptions against the applicable EAEU texts. A Kazakh-speaking food-label reviewer still needs to validate the display labels, ingredient forms, and precautionary wording. [Kazakhstan food-label guidance](https://www.gov.kz/org/departament-kkbtu-akmolinsk/press/news/details/317127?lang=kk) · [Kazakh terminology reference](https://old.adilet.zan.kz/kaz/docs/V2500035778)

## Planned ingredient source selection

| Field or condition | Policy |
|---|---|
| `ingredientsTextOriginal` | Prefer usable original text for evidence. Keep the string intact and map any normalized matches back to it. |
| `ingredientsTextOriginalLanguage` | Use as a hint. Evaluate mixed or mislabeled text at clause level where possible. Retain material language uncertainty. |
| `ingredientsTextRu` | Use source-provided Russian when it supplies usable evidence, including when the original language is unsupported. Deduplicate equivalent passages and retain the actual source field used. |
| `ingredients` | Analyze stored array entries in order when they are the usable source. Keep actual element indexes. A precautionary clause can span entries. Mark affected mentions for review if its reach is unclear. |
| `ingredientsTextTranslatedRu` | Use as display assistance. When it is the sole usable representation, return `insufficient_data` with `generated_translation_only`. |
| `source`, `dataStatus`, `lastVerifiedAt` | Retain provenance and verification context. Assess the text itself for completeness and relevance. |
| Missing, placeholder, or unusable text | Consider the next eligible source. If no meaningful assessment is possible, report `insufficient_data` with the relevant reason. |
| Conflict or partial coverage | Retain defensible findings and review reasons when versions conflict, a qualifier was lost, or missing text affects interpretation. Preserve competing source spans when available. |
| Canonical product families | Analyze the selected barcode record’s own composition. Family identity can help group related labels for evaluation. |

## Analysis result and evidence contracts

The implemented `AllergenAnalysisResult` carries the product ID, an input revision identifier, the mode, the methodology version, a status, findings, and reason codes. Each finding carries a registered category ID, statement type, method (`rule`, `nlp`, or `both`), its methodology version, and one or more evidence records. The runtime service will compute the input fingerprint and verify the source slices. [TypeScript contracts](../../backend/api/src/allergens/types.ts)

| Finding | Meaning |
|---|---|
| `direct` | The available composition explicitly names the ingredient or supports a reviewed derivative mapping. |
| `precautionary` | The text indicates possible presence. The result carries the mention and its governing qualifier, which may be in separate array entries. |
| `ambiguous` | The text suggests a category while leaving its presence or context unresolved. An ambiguous finding belongs in a result requiring review. |

| Status | Meaning |
|---|---|
| `completed` | The supplied text could be examined within the stated coverage. Findings may be empty. The UI will describe an empty result as no supported allergen identified in the available text. |
| `needs_review` | One or more reason codes explain incomplete or uncertain interpretation. Supported and ambiguous findings can accompany the reasons. |
| `insufficient_data` | The available source material does not support meaningful analysis. At least one reason is required and findings are empty. |

Each evidence record identifies `ingredientsTextOriginal`, `ingredientsTextRu`, or a zero-based `ingredients` index. Its `start` and `end` offsets use zero-based UTF-16 code units with an inclusive start and exclusive end. Offsets refer to the unchanged source string or the individual array entry. `source.slice(start, end)` must reproduce `quote` exactly. A mention is the first evidence item. A precautionary finding then includes the qualifier, with optional context or further evidence after it. The contract uses categorical status and reason codes in place of uncalibrated numeric confidence.

### Versioning and failures

The registry has a taxonomy version today. A future methodology version will identify a reproducible configuration with taxonomy, active categories and languages, preprocessing and rule versions, and the NLP artifact version where applicable. The result and each finding carry methodology version fields. The planned input fingerprint will identify the analyzed ingredient revision separately from the method.

`AllergenAnalysisResponse` distinguishes analysis data from a typed error carrying `code`, `message`, and `retryable`. Planned HTTP behavior is a 200 analysis result for an existing record with insufficient text, a 404 `PRODUCT_NOT_FOUND` for an absent record, and a retriable operational error such as 503 `NLP_UNAVAILABLE` when required NLP cannot run. The client should keep ordinary product details available and distinguish retryable failures from a completed empty result. The evaluator will record a failed hybrid run as a failure. A rule-only fallback cannot count as a successful hybrid prediction.

## Planned evaluation

The `rules` mode will apply a reviewed multilingual lexicon, phrase boundaries, and scoped precautionary wording. The `hybrid` mode will combine that baseline with NLP candidates that reference actual source text. The final NLP model is pending. Both modes will run on the same versioned held-out ingredient inputs with the same taxonomy, preprocessing, and scoring procedure. Product families, duplicate recipes, and translations of the same label will stay in the same split. Expected reporting includes Precision, Recall, and F1 by category and statement type, plus evidence correctness, coverage, and failure counts. TAZA-20 contains no labeled benchmark or experimental results. [Pre-defense evaluation plan](pre-defense-1/SE-2413_Aidaruly_ProbPeriod1.pdf)

## Known limitations

- The Stage 2 development snapshot had 29 products. Seven lacked ingredients and 16 of the 22 products with composition depended on array evidence. Array splitting can remove the punctuation needed to interpret precautionary wording.
- Stored ingredients can omit warnings printed elsewhere on the package. Source text can also be incomplete, include OCR contamination, or carry an incorrect language hint. The local snapshot does not establish RU, KK, or EN detection quality.
- A sulfite mention alone supplies no concentration. A generic ingredient name may supply no species or source. A completed result with no findings describes the analyzed text within the stated coverage and carries no assurance about the product.
- Selection rules, span validation, multilingual matching, and the hybrid comparison remain to be implemented and verified. Regulatory and Kazakh terminology reviews remain open as described above.
