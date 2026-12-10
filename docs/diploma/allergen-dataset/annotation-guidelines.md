# Allergen label annotation guidelines v1.0.0

## Scope and references

Annotate what the supplied label text establishes for `milk`, `soy`, `egg`, `gluten_cereals`, and `peanut` under taxonomy `eaeu-allergens-v1`. Preserve the exact text used for each decision. Separate declarations about ingredients, precautionary warnings, explicit absence claims, and uncertainty. The annotation records textual evidence. It cannot establish clinical safety, allergen concentration, or absence from the product.

The current reference edition for the pilot is TR CU 022/2011, adopted by Commission Decision No. 881 of 9 December 2011, using Article 4.4, points 13–17 and the official register of amendments, including Council Decision No. 35 of 22 April 2024. Record the edition and jurisdiction on source-specific decisions. EEC Board Order No. 163 of 27 October 2026 approved submission of a draft amendment. Verify the adopted text before release. [Original Article 4.4](https://eec.eaeunion.org/upload/medialibrary/9db/TrTsPishevkaMarkirovka.pdf#page=11) · [Official register](https://eec.eaeunion.org/comission/department/deptexreg/tr/PischevkaMarkirovka.php) · [Order No. 163](https://docs.eaeunion.org/upload/iblock/002/t13r7jbh6h0foswmr8stfofregftqcg5/Rasporyazhenie-Kollegii-_-163-ot-27-oktyabrya-2026-g.pdf#page=1)

## Statements and category assessments

| Case | Decision |
| --- | --- |
| Explicit ingredient | Record `direct` when the ingredient list or an explicit composition declaration names the category. Select the exact ingredient phrase. |
| Synonym or derivative | Use a reviewed category mapping with a decision reference. Explicitly named soybean lecithin supports soy. Generic lecithin leaves the source unresolved. Retain the wording, reference, jurisdiction, and reviewer decision for mappings. |
| Compound | Inspect nested ingredient lists. Mark the attributable subingredient and use separate context if a parent phrase affects interpretation. Keep distinct occurrences even if they share a category. |
| Precautionary warning | For wording such as “may contain”, mark the category mention and original qualifier separately. Limit the qualifier to the clause or array continuation it demonstrably governs. A direct and a precautionary event can coexist for the same category. |
| Ambiguity | If the text names or supports a candidate category but leaves its source or statement unclear, mark an `ambiguous` event. Use `uncertain` for the affected direct or precautionary assessment. If no category is supported, record an uncategorized uncertainty. An independently clear event can still support a positive cell. |
| Negation or free-from claim | Record the claim with the category mention and the negation phrase separately in `absence_claims`. A claim supplies neither a positive event nor clinical absence. Preserve an independent warning or conflicting positive separately. “Lactose-free milk” still explicitly names milk. |
| Partial text or missing warning panel | Mark ingredient and warning completeness separately. Preserve supported positive evidence even when another section is unavailable. A cropped text field or an array that may have lost punctuation can leave warning cells unassessable. |
| Missing data | Use `insufficient_data` for unavailable or unusable ingredient information and no meaningful assessment. Use `not_assessable` for every cell. |
| Conflicting representations | Keep both source fields verbatim. Record source-specific observations as `representation_only` where their applicability to the input is disputed. Use `accepted` only for a supported record-level event. Mark disputed cells uncertain, and document differences in barcode, market, revision, or translation before resolving them. |
| Multilingual label | Review each representation and, when needed, each relevant clause with a language-competent reader. Record human-reviewed language separately from stored hints. Use `mul` or `und` when appropriate. Keep translations or parallel versions with the same group. Generated translations are never independent evidence. |

Use `present` only with a matching accepted event for the same category and statement. A present ambiguous cell describes an ambiguous event. Use `absent_in_text` when the relevant scope is fully assessable and no event of that type is disclosed. Use `uncertain` when the relevant text is readable but its interpretation or applicability remains unresolved. Use `not_assessable` when the required section or usable evidence is unavailable. Set the default to `not_assessable` on partial inputs. Record supported positives, justified negatives, and uncertainties explicitly. The validator requires a separate `present` assessment for each accepted category and statement pair, even when multiple occurrence spans belong to it.

For unusual derivatives, cereal species, gluten-removal claims, Kazakh food terms and precautionary wording, log the exact phrase, language, reference, and question for the supervisor. Regulatory exceptions may depend on context, such as the specific fish-gelatin exception or the concentration threshold for sulfites. Those categories are outside the pilot. Treat uncertain exceptions as unresolved. Keep the phenylalanine notice separate. Avoid importing the detector's vocabulary or output as the annotation standard.

## Source conflict and section completeness

Set `quality.source_conflict` in relation to the source and variant the record is intended to represent.

- `none` means no concrete material doubt about the source's applicability and no competing applicable evidence remains after review. A verified single-source manufacturer disclosure can meet this condition for a record about that disclosure.
- `unverified` means there is a concrete unresolved question about applicability or the relationship between representations, such as an uncertain variant match or a parallel declaration whose equivalence is unverified.
- `confirmed` means a relevant conflict has been established. Record the conflicting evidence and its effect on interpretation.

Record missing physical-package verification or unverified equivalence to a package in provenance or quality notes. Assess completeness against the captured disclosure. A complete website ingredient section does not establish coverage of physical-package warnings. If the relevant warning section is unavailable or its coverage is unknown, preserve that limitation and keep the record partially assessable as appropriate.

Every explicit `absent_in_text` assessment requires `source_conflict: none`. A direct negative requires complete ingredient coverage. A precautionary negative requires complete warning coverage. An ambiguous negative applies across both sections and requires both to be complete. A negative applies only to the captured text in scope.

## Evidence spans

Store the smallest complete phrase needed to support the annotation. Keep distinct mention, qualifier, and supporting context spans. The field is `ingredientsTextOriginal`, `ingredientsTextRu`, or `ingredients`. Use `index` only for `ingredients` and count original entries from zero, keeping blank entries in position. A warning can refer to a later array entry when the wording supports that scope. Each span stays inside its own source string. Never merge an original phrase and Russian wording into the same event.

Use zero-based, half-open UTF-16 offsets. JavaScript `source.slice(start, end)` must exactly equal the quotation, including case, whitespace, and Unicode characters. Do not split graphemes or surrogate pairs. Token offsets and normalized strings are unsuitable for storage as evidence.

## Human annotation workflow

1. Acquire one original package label or a verified source snapshot. Capture the ingredients, warnings, product identifier and version, where available.
2. Record source provenance, date, market, representation, and rights. Store restricted originals outside version control.
3. Check the transcription against the capture. Mark ingredient and warning completeness separately. Preserve punctuation, parentheses, line breaks, and array positions.
4. Assign a stable sample ID and provisional family group ID. Use a new sample ID for a materially changed label revision and retain the family link.
5. Hide detector predictions, previous model output, computed allergen tags, and first-pass labels during a blind second pass where practical. Printed declarations and qualifiers remain part of the label.
6. Annotate the original input independently using this guide.
7. Record separate direct, precautionary, and ambiguous events and category-by-statement assessments. Attach exact evidence. Document open questions and unassessable regions.
8. As a single student, wait before a shuffled second pass and record it with the same pseudonymous reviewer ID. If a second person is available, request a blind stratified subset with an independent reviewer ID and include Kazakh and hard cases.
9. Reconcile the two passes without overwriting the originals. Record the adjudication decision, guideline version, and evidence. Keep unresolved cells uncertain or unassessable.
10. Run the validator in `working` mode with the matching source manifest. Correct structural or span errors through the review log.
11. Approve for development, validation, or a later frozen test release under the split policy. Treat the pilot as development or exclude it. Describe second-pass comparisons by one person as intra-annotator consistency. Report inter-annotator agreement only when independent reviewers annotated the stated subset.

Before scaling beyond the pilot, review timing, source completeness, candidate mappings, attainment of EN/RU/KK originals, and availability of independent Kazakh review with the supervisor.

Use AI-assisted exemplars for training or development and identify the assistance in private notes. Register exposure by source and family before split validation. AI-assisted decisions are ineligible as independent human gold labels or for agreement calculations. Keep the exposed family outside the independent final test set, including later captures or reannotations. [Exposure register workflow](README.md#record-and-register-new-exposure)
