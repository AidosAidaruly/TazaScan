# TazaScan allergen domain design

## Diploma objective and scope

*Development of a Mobile Application for Potential Allergen Detection Based on Hybrid Food Ingredient Analysis* extends TazaScan with explainable screening of the ingredient information available for a selected packaged product. The diploma evaluates whether adding NLP improves a rule-based baseline on the same labeled inputs. Consumers will see potential findings, exact source evidence, and the limits of the analysis in the existing product details flow. The scope is ingredient analysis and experimental evaluation. Personalized nutrition, meal planning, medical advice, and product safety certification are outside the diploma scope. [Pre-defense report](pre-defense-1/SE-2413_Aidaruly_ProbPeriod1.pdf)

## Architecture and implementation status

TAZA-20 establishes the independent backend domain in `backend/api/src/allergens/`. The versioned category registry, planned demonstration list, and TypeScript input, result, and error contracts are implemented and tested. The registry describes the planned scope of the diploma. The demonstration list is configuration for future work. [Taxonomy](../../backend/api/src/allergens/taxonomy.ts) · [Contracts](../../backend/api/src/allergens/types.ts)

TAZA-21 adds pure backend utilities for source selection, preprocessing, evidence reconstruction, and input revision. TAZA-14 builds the deterministic rule baseline on those utilities. TAZA-22 exposes the rule result through `GET /products/:id/allergen-analysis` using the existing product table and Prisma schema. TAZA-23 displays that independent result on Flutter Product Details. Allergen analysis has its own result contract and does not contribute to TazaScore, Nutri-Score, or Halal Check. The NLP adapter and hybrid execution are pending. [Component diagram](pre-defense-1/diagrams/component-diagram.mmd)

## Regulatory foundation

The Stage 2 design uses TR CU 022/2011 on food labeling, adopted under Decision No. 881, as its primary EAEU reference. Article 4, Part 4.4, points 13–17 address composition labeling, the 15 listed entries, and information about possible presence. Point 14 includes sulfur dioxide and sulfites when their total exceeds 10 mg/kg or 10 mg/L, expressed as sulfur dioxide. It includes lactose under milk and gives a narrow exception for fish gelatin used as a base in preparations containing vitamins and carotenoids. Point 17 addresses possible presence when a listed component was unused but its presence cannot be fully excluded. These are labeling provisions. The category IDs, source policy, and statuses below are TazaScan design decisions. [EEC regulation and amendment register](https://eec.eaeunion.org/comission/department/deptexreg/tr/PischevkaMarkirovka.php) · [Article 4.4 consolidated text](https://www.consultant.ru/document/cons_doc_LAW_124614/69bd4f53fec865778fcae57126f17dc853f4fa81/)

Regulatory item 2 covers aspartame and aspartame–acesulfame salt. Point 15 provides for a phenylalanine-source warning when they are used. TazaScan registers `phenylalanine_source` as a separate notice outside the 14 analysis categories and outside the planned allergen metrics. Consumer presentation of that notice remains pending. [Article 4.4, points 14–15](https://www.consultant.ru/document/cons_doc_LAW_124614/69bd4f53fec865778fcae57126f17dc853f4fa81/)

### Registered taxonomy and planned coverage

The taxonomy includes all 14 groups below under `eaeu-allergens-v1`. The rule baseline implements the five marked groups for the initial demonstration. The remaining nine have taxonomy entries and await rules and evaluation.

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

## Ingredient source selection

The selector takes the selected record's stored fields. The first usable representation is primary in this order: original label text, source-provided Russian text, then the stored array. Distinct usable alternatives are returned alongside the primary so that a future detector can review a conflict or choose a source it can analyze. Generated Russian text is excluded from eligible evidence. Each returned source is the unchanged field value or array element. [Source selector](../../backend/api/src/allergens/ingredient-source.ts)

| Field or condition | Policy |
|---|---|
| `ingredientsTextOriginal` | Prefer usable original text for evidence. Keep the string intact and map any normalized matches back to it. |
| `ingredientsTextOriginalLanguage` | Carry the stored language hint on the original source. It can be absent, incorrect, or describe only part of the label. |
| `ingredientsTextRu` | Use it as primary when the original is missing or unusable. A distinct Russian source remains available when the original is usable but may be in a language the future detector cannot analyze. |
| `ingredients` | Keep usable entries in order with their original indexes. Gaps from omitted entries set the array representation's `incomplete` flag. Each entry has its own offset map. Future analysis must resolve whether a precautionary qualifier governs later entries. |
| `ingredientsTextTranslatedRu` | Retain its influence on input revision. If the generated text is usable and no eligible source exists, return `unavailable` with `generated_translation_only`. |
| `source`, `dataStatus`, `lastVerifiedAt` | Return these fields as provenance. Their values do not override source precedence or establish that the ingredient list is complete. The future product adapter supplies the verification timestamp as ISO 8601 text. |
| Missing, placeholder, or unusable text | Skip null, empty, and whitespace-only values, recognized whole-value placeholders, and text with no Unicode letters. If every eligible representation is rejected, the selector returns `unavailable`. Its reason prioritizes generated-only, then unusable data, then placeholder-only, then missing data. The future analysis service maps this outcome to `insufficient_data`. |
| Conflict or partial coverage | Compare complete candidates with the primary using NFC, lowercase, horizontal spacing, and preserved punctuation. Array entries are joined with commas for this comparison alone. Equivalent candidates are omitted. Distinct candidates remain separate. An original and Russian field pair without a Russian original-language hint has `unverified_equivalence`. Other differences are `possible_conflict` for later review. Both values are comparisons of stored text and do not establish semantic disagreement. |
| Canonical product families | Analyze the selected barcode record’s own composition. Family identity can help group related labels for evaluation. |

## Preprocessing and evidence reconstruction

Each source receives a separate normalized view. The preprocessor applies Unicode NFC and locale-independent lowercase to each grapheme, folds full-width ASCII and selected typographic quotes and hyphens, trims outer whitespace, and collapses inner whitespace runs. A run containing a line break becomes one newline. The text retains sentence punctuation and ingredient separators, nested parentheses, decimal punctuation, percentages, negation, alternatives, and precautionary wording. The preprocessor supplies text boundaries for later analysis. It does not infer how much of the text a precautionary phrase governs. [Preprocessor and span mapper](../../backend/api/src/allergens/ingredient-preprocessing.ts)

Each processed source retains the original `IngredientSource`, including the field, original array index when applicable, and language hint. It also reports observed Latin, Cyrillic, or other letter scripts. A Cyrillic script observation cannot distinguish Russian from Kazakh, and Latin text cannot be assumed to be English. The rule detector reports observations and hints separately from its implemented vocabulary and leaves unknown-language text available for review.

The mapper records original UTF-16 offsets at normalized boundaries between complete graphemes and collapsed whitespace runs. A valid nonempty normalized span maps through both boundary offsets. Its quote comes from slicing the unchanged source. A span across collapsed whitespace includes the full original run. For example, the normalized span `[0, 12)` in `сухое молоко` maps to `[0, 14)` when the original has three whitespace code units between `СУХОЕ` and `МОЛОКО`. A decomposed `E` plus combining acute also maps back to both original code units after composition into `é`. Offsets inside an expanded grapheme or surrogate pair, empty spans, and out-of-bounds spans return `null`. Array spans are limited to their own entry. The mapper cannot restore punctuation or ingredients already lost during ingestion.

## Analysis result and evidence contracts

The implemented `AllergenAnalysisResult` carries the product ID, input revision, mode, methodology version, coverage, status, findings, and reason codes. Each finding carries a registered category ID, statement type, method (`rule`, `nlp`, or `both`), its methodology version, and one or more evidence records. The baseline populates these contracts through the source selector, input fingerprint, and evidence mapper. [TypeScript contracts](../../backend/api/src/allergens/types.ts)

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

## Rule-based demonstration baseline

The detector uses the fixed method version `rules-v2/eaeu-allergens-v1/demo-dictionary-v1`. The dictionary has stable category-language rule IDs, a language association, and literal ingredient phrases. It includes explicit common forms such as `whey powder`, `лецитин соевый`, `egg white powder`, `пшеничная мука`, and `groundnut`. Kazakh coverage draws on attested terms such as `құрғақ сүт`, `соя лецитині`, `жұмыртқа`, `бидай ұны`, and `жержаңғақ`. The terminology sources support the included vocabulary. They do not establish an exhaustive allergen list or change the EAEU regulatory basis. [Dictionary](../../backend/api/src/allergens/allergen-dictionary.ts) · [Kazakhstan label guidance](https://www.gov.kz/org/departament-kkbtu-akmolinsk/press/news/details/1090078?lang=kk) · [Kazakh cereal terms and precautionary usage](https://old.adilet.zan.kz/kaz/docs/V2500035778) · [Kazakh ingredient examples](https://satypalu.gov.kz/kz/egzcontract/cpublic/akts/21559969/ras)

The scanner reads normalized Unicode word tokens and punctuation. It checks specific multiword terms before shorter terms at the same position, consumes the matched tokens once, and keeps repeated mentions at different locations. It uses explicit forms for common inflections such as `молока`, `сои`, `яиц`, and `арахиса`. Substring matches inside longer words are excluded. A category and statement pair produces one finding with distinct evidence locations. Direct and precautionary mentions of the same category remain separate. [Statement scanner](../../backend/api/src/allergens/ingredient-statements.ts) · [Rule detector](../../backend/api/src/allergens/rule-based-detector.ts)

| Statement or situation | Baseline behavior |
|---|---|
| Direct composition | A supported ingredient term in a normal ingredient clause or after an explicit composition cue produces a direct finding. Named plant-milk phrases are scoped exclusions, with soy milk eligible for its own soy rule. |
| Precautionary wording | English and Russian prefix cues govern linked mentions in the same clause. The Kazakh postfix forms cover a local `құрамында … болуы мүмкін` or `… іздері болуы мүмкін` construction with a clear start. Unresolved wording weakens an inherited qualifier. Subsequent mentions linked to it are ambiguous and require review. Earlier established findings keep their evidence. A new explicit cue or a clear sentence boundary can establish a fresh scope. Closing a nested group can restore an independent outer scope. A dot between adjacent numeric tokens remains part of the numeric value. |
| List entries | A qualifier can carry to an adjacent entry when a qualifier-only entry, trailing comma, or conjunction supplies explicit continuation. Bare following entries, missing indexes and unresolved negation produce review when they affect a match. Each mention or qualifier quote stays entirely inside its own entry. |
| Negation | Explicit prefixes such as `free of`, `does not contain`, `без`, and `не содержит`, plus supported `-free` and `non-` forms, suppress affected mentions. A sequence of complete ingredient terms with clear coordination keeps the same negation through its final linked term. Bare comma-separated continuations remain uncertain. A sentence boundary or new statement cue resets scope for an independent positive or precautionary statement. `Lactose-free milk` retains the milk mention. |
| Alternatives or uncertain origin | A nearby alternative, substitute, named flavour, or selected derivative such as `wheat starch` can yield ambiguous evidence. Generic `lecithin`, `albumin`, or `vegetable oil` can require review without a category inferred from the term alone. |
| Conflicting sources | The primary stays preferred. When the original is unrecognized or has an unsupported language hint, the detector can scan source-provided Russian separately and retain recognized primary evidence in the same review result. Findings are grouped within each representation, with their original source fields, mentions, and qualifiers. An unsupported original hint leaves that source's findings ambiguous. Possible same-language source conflicts and conflicting direct, precautionary, or explicit absence cues can downgrade affected findings. Cross-language equivalence remains unverified even when findings agree. Generated translations never supply evidence. |
| Unmappable evidence | Omit a mention if its span cannot be mapped at valid original grapheme boundaries. An unmappable qualifier cannot authorize a precautionary finding. The result records `evidence_unmappable` for review. |

Every result reports the five implemented category IDs and `limited` vocabulary capabilities for EN, RU and KK. It also reports the selected field, stored hints, and observed scripts. Input coverage distinguishes unavailable data, recognized vocabulary, partially recognized or uncertain input, and unrecognized text. The language capability entries describe the implemented terms and cue patterns. They do not certify comprehensive support. Unsupported hints or unfamiliar wording can require review, even if the detector recognizes some fragments. An empty completed result describes only the supported terms examined in the available text.

When Russian fallback is used, `coverage.sourceField` identifies the selected Russian representation. Evidence can also come from the original representation, identifiable by each evidence record's field. `unsupported_clause_language` records an explicit unsupported language hint. `unrecognized_clause_content` records unfamiliar content or unavailable lexical interpretation. Terms for the nine deferred categories can still appear as unrecognized content. There is no separate out-of-scope term diagnostic in this version.

The baseline can miss unfamiliar inflections, compounds, synonyms, qualifier patterns, and evidence lost during ingestion. It can overflag a textual difference between equivalent translations or paraphrases. Adjacent unfamiliar wording and the origin of flavour or derivative terms can limit interpretation. Pending work includes broader Kazakh morphology and clause verification, detailed derivative and regulatory review, and tests with independently labeled examples.

Regression fixtures cover preservation of original warnings during Russian fallback, matching and conflicting evidence between representations, explicit absence claims, coordinated negative lists, unclear mixed-language qualifiers, and fresh cues after ambiguous clauses. The adversarial probes also check source provenance, UTF-16 evidence, and repeatability. These synthetic inputs verify software behavior. The independent experimental dataset and evaluation remain separate.

### Versioning and failures

The rule methodology version ties the algorithm and its input policy to a taxonomy and dictionary revision. Update the method prefix when preprocessing or rule behavior changes and update the dictionary version when its terms change. The result and each finding carry the same method version. A future hybrid methodology also needs an identifiable NLP artifact and configuration.

The implemented input revision is the hexadecimal SHA-256 digest of a UTF-8 JSON array with fields in fixed order. It includes `ingredientsTextOriginal`, `ingredientsTextOriginalLanguage`, `ingredientsTextRu`, `ingredientsTextTranslatedRu`, `ingredients` in stored order with gaps retained as their raw values, `source`, `dataStatus`, and `lastVerifiedAt`. It includes exact input text, including punctuation and whitespace. The result carries product ID separately. Product identity, nutrition, scores, images, and methodology are outside the digest. There is no persistence or caching in this stage.

`AllergenAnalysisResponse` distinguishes analysis data from a typed error carrying `code`, `message`, and `retryable`. The current endpoint returns HTTP 200 for completed, needs-review, and insufficient-data results. Missing products return 404 with `PRODUCT_NOT_FOUND`. Database, input-size, and detector failures return 500 with `ANALYSIS_FAILED`. Only database failures are marked retryable. Request validation and rate limiting use the API's existing error envelope. A future hybrid runtime can introduce operational handling for `NLP_UNAVAILABLE` when required NLP cannot run. The evaluator will record a failed hybrid run as a failure. A rule-only fallback cannot count as a successful hybrid prediction. [API contract and examples](../../backend/api/README.md#product-allergen-analysis)

## REST integration

The product router validates the UUID and an empty query before calling the analysis service. The endpoint uses the same public catalog visibility as `GET /products/:id`. Product `dataStatus` describes verification, and pending submissions are stored separately. The repository reads only the exact row by ID with a Prisma `select`. It selects the stored ingredient array, original and Russian label representations, language hint, generated translation, source, data status, and verification timestamp. The service maps the row ID to `productId` and converts the verification timestamp to ISO 8601 before calling the rule detector. Evidence and coverage come from that detector. Product list, search, barcode, and score routes do not invoke it.

The route has its own per-IP rate limit and applies the product write limits to stored ingredient input before analysis. The service rejects oversized legacy rows as operational failures and preserves original evidence without truncation. Analysis runs synchronously against bounded input. Rate counters are per process, and analysis has no cache or persistence. [Analysis service](../../backend/api/src/services/product-allergen-analysis.service.ts)

## Flutter Product Details

Barcode, text search, photo search, favorites, and history share the same Product Details screen. Its state requests `GET /products/:id/allergen-analysis` independently through the configured API client and a dedicated repository. The request uses the selected product ID and has no query parameters. The same-ID refresh used for cached details does not trigger another analysis request. Selection changes clear the previous result, and late responses are ignored after a newer request or screen disposal. The screen stores its result only in memory. [Product details lifecycle](../../apps/mobile/lib/src/features/product/presentation/screens/product_details_screen.dart)

The response decoder validates the result, including product identity at the repository boundary, status, runtime coverage, required evidence, and UTF-16 quote lengths. It preserves the input revision, mode, methodology versions, statement and detection methods, source fields and array indexes, language hints, and observed scripts. Unknown category IDs and reason codes remain in the model and receive localized fallback labels. Invalid data and HTTP failures have independent error handling. An unreachable service, timeout, or retryable server failure offers a manual retry. Permanent failures and rate limiting do not. [Response model](../../apps/mobile/lib/src/features/product/data/models/allergen_analysis_model.dart)

The section distinguishes completed results with and without findings, review with and without findings, insufficient data, loading, connection unavailability, and operational errors. Individual findings expand to show every original quotation with its mention, qualifier, or context label and source representation. The app localizes status, reasons, finding and coverage labels, and the packaging reminder in Russian and Kazakh. Quotations stay verbatim across locale changes. The category list and limited language capabilities come from the API. Script observations describe the input and are not used to infer language support. An empty completed result applies only to the detector's reported coverage. [Allergen section](../../apps/mobile/lib/src/features/product/presentation/widgets/allergen_analysis_section.dart)

TAZA-25 moves the card below the score summary and above Halal Check. It shows a compact result summary, separate rows for each finding and statement type, and a single follow-up warning when a result has findings and needs review. The count of categories with mentions uses distinct finding category IDs. The separately labeled coverage count uses the runtime category IDs returned by the API, with no fixed denominator.

Each finding expands to show every quotation with its original role and source. An ingredient mention and its precautionary qualifier retain separate quotations. Analysis details expand to show supported categories, limited language capabilities, input limitations, and every review reason. The packaging reminder stays visible when details are collapsed. A completed empty result still allows for allergen presence, and results with insufficient data or unresolved uncertainty have separate summaries. Kazakh wording has not received independent linguistic validation.

The normal Flutter suite covers parsing, exact-product requests, failure and retry handling, request races, navigation disposal, localized evidence, and a narrow layout with scaled text. Offline details can still show a saved product summary while the analysis section shows a connection error. The app has no separate dark theme, and the allergen section uses the active Material color scheme.

Stage 7 verification added 45 tests to the standard Flutter suite. A separate Flutter rendering smoke test used six real API responses from a local backend with read-only PostgreSQL. Barni showed four direct findings. Bon Appetit mayonnaise showed an egg finding. Pain De Mie Bio showed direct, ambiguous, and precautionary findings. Nestle PureLife Water showed a completed result within limited coverage. Halley Ulker showed insufficient data. MMMAX Oreo showed a review result with no findings. The smoke test compared all 12 displayed quotations with the API, including the bread's precautionary qualifier. The Windows debug build compiled and the local Flutter renderer captured the section. Manual Android or iOS verification remains pending. These checks verify the client integration and display behavior.

## Planned evaluation

The `rules` mode is the implemented comparison baseline. The planned `hybrid` mode will combine that baseline with NLP candidates linked to actual source text. The final NLP model is pending. Both modes will run on the same versioned held-out ingredient inputs with the same taxonomy, preprocessing, and scoring procedure. Product families, duplicate recipes, and translations of the same label will stay in the same split. Expected reporting includes Precision, Recall, and F1 by category and statement type, plus evidence correctness, coverage, and failure counts. The synthetic test fixtures verify software behavior. The independent corpus and experimental results remain pending. [Pre-defense evaluation plan](pre-defense-1/SE-2413_Aidaruly_ProbPeriod1.pdf)

## Known limitations

- The Stage 2 development snapshot had 29 products. Seven lacked ingredients and 16 of the 22 products with composition depended on array evidence. Array splitting can remove the punctuation needed to interpret precautionary wording.
- Stored ingredients can omit warnings printed elsewhere on the package. Source text can also be incomplete, include OCR contamination, or carry an incorrect language hint. The local snapshot does not establish RU, KK, or EN detection quality.
- A sulfite mention alone supplies no concentration. A generic ingredient name may supply no species or source. A completed result with no findings describes the analyzed text within the stated coverage and carries no assurance about the product.
- Source comparison is textual. It cannot establish equivalence across translations, determine completeness of a stored label, or reliably detect all OCR contamination. Script observations are input metadata. They do not establish language-specific detector coverage.
- The baseline recognizes specific scope patterns and reports review for uncertain cases. The hybrid comparison remains pending. Regulatory and Kazakh terminology reviews remain open as described above.
