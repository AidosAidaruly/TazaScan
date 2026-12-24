# UX Prototype

PoC and UX evidence · [TAZA-34](https://tazascan.youtrack.cloud/issue/TAZA-34) (Done for documentation).

The PA2 report's Figure 4 documents a Windows Flutter prototype with the current rules-v2 service. The views below are simplified mockups for the same workflows. They illustrate behavior to verify, with synthetic label text where examples are useful.

## Consumer workflow

~~~text
PRODUCT LOOKUP                PRODUCT DETAILS                 ANALYSIS LIMITS
[Scan barcode]                Product name                    No usable ingredient data
[Type product name]           Ingredients                     Packaging reminder
[Search catalog]              TazaScore summary
                              Allergen Detection              OR
Match → Product Details        Direct · Milk                   Analysis unavailable
No match → Submission          Evidence: "milk powder"         Retain product details
                               Precautionary · Egg             Retry when eligible
                               Evidence: "egg"
                               Qualifier: "May contain"
                              Analysis details / coverage
                              Check the current package
~~~

| Scenario | Expected behavior | Trace |
| --- | --- | --- |
| Known barcode or search match | Open the selected product and show its own ingredient disclosure. | FT-01–FT-03 |
| Unknown barcode | Explain the absence of a catalog match and offer the existing product submission flow. | FT-20 |
| Findings with more than one statement type | Distinguish direct ingredients and possible presence warnings. Expand the original mention, qualifier, and source. | FT-09, FT-10, FT-12 |
| Missing data, review, or connection failure | Show the distinct status, availability, and limitations. Retain a packaging reminder. | FT-11, FT-12, NFT-07 |
| Russian and Kazakh UI | Check localized labels, coverage and warning copy. Preserve original quotations across locale changes. | NFT-08 |
| Empty completed result | Explain the limited scope of the check. A completed empty result cannot establish that the product is safe. | FT-12, NFT-07 |

## Admin and researcher views

Administrators authenticate before correcting catalog ingredients and reviewing submissions. Research annotations are prepared in the separate local tool against original text, with source identity, review and authorized export. Consumers use the rules-v2 card. The research interface and model runs stay outside that consumer journey. [Admin catalog client](../../apps/admin/src/features/products/api/products-api.ts) · [Annotation workflow](../diploma/allergen-dataset/ANNOTATION-WORKFLOW.md)

The report screenshots show existing Windows behavior. Physical-device camera testing, formal usability validation, and independent terminology review remain open. [Flutter screen](../../apps/mobile/lib/src/features/product/presentation/screens/product_details_screen.dart) · [Allergen card](../../apps/mobile/lib/src/features/product/presentation/widgets/allergen_analysis_section.dart) · [Widget tests](../../apps/mobile/test/features/product/presentation/product_allergen_analysis_test.dart)
