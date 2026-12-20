# Existing Food Scanning System Comparison

PA1 compares four consumer applications on nine shared criteria. Yuka focuses on product scoring, Open Food Facts on collaborative data, Spoonful on diet-specific screening, and Fig on personalized ingredient compatibility. The comparison uses provider documentation. It describes documented features, with no independently measured accuracy or general ranking of the products. [PA1 references [15]–[18]](literature-review.md#references)

## Nine-criterion comparison

| Criterion | Yuka [15] | Open Food Facts [16] | Spoonful [17] | Fig [18] |
| --- | --- | --- | --- | --- |
| Barcode scanning | Supported | Supported | Supported | Supported |
| Ingredient information | Product ingredient details | Community-contributed ingredient lists | Ingredient lists and dietary flags | Ingredients evaluated against personal restrictions |
| Nutritional information | Central to product assessment | Nutrient information alongside Nutri-Score | PA1 records availability. The reviewed vendor material emphasizes dietary screening. | PA1 records availability. The reviewed vendor material emphasizes dietary compatibility. |
| Allergen-related analysis | Selected Premium ingredient alerts | Allergen data and preference-based alerts where data permit | Supported dietary restrictions and declared allergen information | Allergy and ingredient restrictions from the user's profile |
| Ingredient-level explanation | Limited in the reviewed workflow | Label fields and ingredient information. No dedicated evidence trace established by this review. | Flagged ingredients and explanatory notes | Ingredients shown in relation to the user's restrictions |
| Photo-based data input | Product photo contribution | Packaging and label photo contribution | Label photo submission and correction | The reviewed material does not establish a primary photo-input workflow. |
| Personalization | Premium dietary preferences | Food preferences | Dietary and allergy profiles | Personalized dietary profiles |
| Scoring or decision display | Food score on a 0–100 scale | Nutri-Score and NOVA group | Diet-specific compatibility | Color-coded ingredient compatibility |
| Principal limitation | Its dietary preferences feature ignores separate trace statements | Availability and quality depend on contributions | Label analysis cannot establish manufacturing cross-contact | Consumer availability is focused on the United States. |

The PA1 Yuka citation supports scoring. Separate help pages document its Premium trace-statement limitation and the contribution workflow. Open Food Facts documents preference-based screening. [Yuka food preferences](https://help.yuka.io/l/en/article/qzr8gkygvp-does-the-application-take-allergens-such-as-gluten-lactose-etc-into-account) · [Yuka product contribution](https://help.yuka.io/l/en/article/cigfcr86v0-add-unknown-product) · [Open Food Facts personalization](https://blog.openfoodfacts.org/en/news/choosing-the-best-food-becomes-personal-on-open-food-facts)

Spoonful documents allergen screening, photo submission, and the limit on manufacturing information. Fig documents color-coded ingredient compatibility and US availability. The PA1 nutrition claims for Spoonful and Fig were not independently verified. The comparison reflects public documentation, with no hands-on feature audit. [Spoonful allergen support](https://support.spoonfulapp.com/kb/support-for-regulated-allergens/) · [Spoonful label submission](https://blog.spoonfulapp.com/add-products-in-app/) · [Fig availability](https://foodisgood.com/support/where-is-the-fig-app-available/) · [Fig compatibility colors](https://foodisgood.com/support/what-do-the-green-yellow-and-red-colors-mean/)

## Implications for TazaScan

| Observed limitation or design constraint | TazaScan response |
| --- | --- |
| Limited trace-statement support in some reviewed workflows | Represent direct mentions and precautionary statements separately and preserve the original qualifier. |
| Missing or variable source data | Expose insufficient information and coverage limits. Open Food Facts can supply disclosures, subject to provenance and completeness checks. |
| No evidence of undeclared manufacturing cross-contact | Communicate textual findings and uncertainty without promising product safety. |
| Product availability and data vary by region | Focus product curation and relevant ingredient languages on Kazakhstan. |
| Proprietary detection behavior is only partially described publicly | Publish the research protocol and compare methods using reproducible inputs, annotations, and evidence checks. |

Barcode lookup, nutritional presentation, alerts, and ingredient explanations are established capabilities in this product category. TazaScan's capstone contribution is the reproducible investigation of evidence-grounded allergen analysis within an existing platform. The rules-v2 Product Details integration is implemented. NLP and fusion remain offline experiments, and the comparison does not demonstrate a performance advantage over commercial products. Comprehensive medical profiles, personalized dietary advice, and complete regulatory coverage are out of scope. [Application behavior](diploma/allergen-domain-design.md) · [Project scope](scope-and-success-criteria.md) · [Evaluation plan](evaluation-plan.md)
