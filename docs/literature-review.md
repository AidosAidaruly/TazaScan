# Literature Review

The PA1 literature review uses 13 scientific publications from 2019–2026 and one regulatory reference. It examines how consumers interpret labels, how food terms are extracted from text, and how rule-based and learned methods can support traceable allergen decisions. The 2019 FoodBase corpus is retained as foundational work on annotated food entities. References [15]–[25] support the separate system and technology comparisons.

## Structured analysis

| Source | Method or focus | Main result or contribution | Limitation | Relevance to TazaScan |
| --- | --- | --- | --- | --- |
| Holleman et al. [1], 2021 | Consumer study of allergen labels | Identifies difficulty interpreting ingredient and warning information. | Does not evaluate software detection. | Give understandable explanations grounded in the label. |
| Blom et al. [2], 2021 | Allergen labelling and communication | Documents variation in how allergen information is presented. | Focuses on communication and label practice. | Use consistent result presentation and explain scope. |
| Turner et al. [3], 2024 | Review of precautionary allergen labelling | Describes the purpose and inconsistencies of possible-trace warnings. | Does not implement a detection algorithm. | Track direct ingredient evidence and precautionary wording separately. |
| Popovski et al. [4], 2019 | FoodBase annotated corpus | Provides a domain corpus of food entities. | Its task does not establish allergen classification or statement scope. | Build domain-specific annotations and preserve provenance. |
| Stojanov et al. [5], 2021 | Fine-tuned BERT models for named entity recognition (NER) | Demonstrates contextual food entity extraction. More detailed tagging was harder than broad food recognition. | Recognizing a food entity does not establish its allergen relationship. | Investigate contextual candidates while retaining evidence validation. |
| Hu, Ahmed, and L'Abbé [6], 2023 | Pretrained NLP and machine learning on food-label information | Demonstrates automated food categorization and nutrition-quality prediction. | The prediction tasks do not establish allergen accuracy. | Consider contextual processing for diverse label language. |
| Roither, Kurz, and Sonnleitner [7], 2022 | Allergen and style classification from recipes | Demonstrates ingredient-based allergen classification in recipes. | Commercial product labels add nested ingredients, statements, and disclosure gaps. | Use deterministic ingredient relationships and test against packaged-food wording. |
| Gadelha et al. [8], 2024 | Brazilian food-label terminology, preprocessing, and NER | Reports average precision of 96.50% across four studied allergen groups. | Language and category scope restrict transfer. | Normalize naming variants and evaluate with local-language evidence. |
| Kına [9], 2025 | OCR-enhanced machine learning on food labels | Highlights dependence on the quality of input text. | Recognition results depend on OCR quality and the tested inputs. | Record source quality and separate upstream text capture from ingredient evaluation. |
| Badli, Sabri, and Abdul-Rahman [10], 2026 | Flutter workflow with OCR, NLP processing, and allergen terminology | On 40 label images, the study reports 4.76% character error rate and 13.72% word error rate. | These are OCR measures from a limited sample. They do not measure accuracy of allergen classification. | Keep input extraction and detection endpoints distinct. |
| Susanto, Daud, and Irwansyah [11], 2026 | Transformer NER for food-label text | The indexed abstract reports multilingual BERT entity-level F1 of 0.686. | Entity detection depends on annotated data and uses a different scoring unit from the proposed TazaScan comparison. | Investigate contextual extraction and inspect misclassifications rather than assuming transfer. |
| Feng et al. [12], 2026 | Food Additive Lens, combining a lookup and AI extraction | Reports hybrid identifier F1 of 0.757 for additives. | The task concerns additives. Its scores do not establish allergen performance. | Justifies testing complementary retrieval and extraction with independent checks. |
| Baryannis, Jia, and Papadakis [13], 2026 | Food Allergen Traceability Ontology (FATO) | Models relationships among ingredients, allergen declarations, and supply-chain information. | Does not evaluate TazaScan's text detector. | Record which ingredient and source relationship supports a finding. |
| TR CU 022/2011 [14] | EAEU food labelling reference | Article 4, part 4.4 supplies the regulatory reference for component declarations and possible presence. | A regulation supplies scope and terminology, not a software-validation method. | Model label scope and precautionary language separately. [TazaScan regulatory design](diploma/allergen-domain-design.md) |

## Critical synthesis and research gap

The consumer studies and precautionary-labelling review explain why a warning needs evidence and a clear distinction between declared ingredients and possible traces [1]–[3]. The existing five-category scope is an engineering boundary within the wider TazaScan registry. The applicable labelling reference motivates the categories and statement types. The detector is an informational system and does not verify compliance or clinical safety. [Eurasian Economic Commission regulation and amendments](https://eec.eaeunion.org/comission/department/deptexreg/tr/PischevkaMarkirovka.php)

Food text varies in synonyms, abbreviations, nested ingredients, spelling, and language. FoodBase and contextual NER show the value of annotated domain data [4], [5]. Work on food categories, nutrition, and recipes extends the available methods [6], [7]. Label-specific studies motivate normalization and controlled assessment of language and input quality [8]–[11]. Scores across those studies use different tasks and denominators, including OCR errors, entity spans, and classification. They do not provide a common allergen benchmark.

Deterministic rules are reproducible and auditable, with coverage limited by the dictionary and scope patterns. NLP can retrieve candidate expressions while introducing unsupported relationships or context errors. Additive extraction [12] and traceability modelling [13] motivate evidence validation and attribution in controlled fusion. TazaScan's research gap is whether validated semantic evidence improves detection beyond the fixed rules and deterministic references under the same input, annotation, and scoring conditions. A neutral or negative independently measured difference is a valid outcome. [Evaluation plan](evaluation-plan.md)

| Literature finding | Design consequence |
| --- | --- |
| Consumers can misinterpret labels [1], [2]. | Show understandable evidence and communicate uncertainty. |
| Precautionary wording communicates possible traces [3], [14]. | Separate statement types and preserve the original warning qualifier. |
| Contextual modelling needs annotated domain text [4], [5]. | Collect original disclosures and review exact reference annotations. |
| Terminology varies by product and language [6]–[8]. | Normalize text and use versioned dictionaries, then evaluate where they miss. |
| Input quality affects usable results [9], [10]. | Report incomplete and insufficient data explicitly. |
| Learned recognition can be wrong [11]. | Compare NLP separately against the deterministic baseline. |
| Retrieval and extraction can complement one another [12]. | Evaluate fusion under the same conditions and track which method contributes evidence. |
| Traceability benefits from explicit relationships [13]. | Link each accepted finding to original ingredient evidence. |

## References

The numbering and source identities follow PA1 §10. DOI identities were checked against publisher or registry records. The cited website URLs were checked on December 20, 2026. Crossref confirmed the bibliographic records for [10] and [11]. Their reported figures were corroborated by indexed article abstracts, but direct IEEE full-text access was unavailable during verification. The archived Adilet URL for [14] responded, and the official EEC record and regulation confirmed its identity. The product references establish published descriptions and may not cover every feature, region, or version.

[1] B. C. Holleman et al., “Poor understanding of allergen labelling by allergic and non-allergic consumers,” *Clinical & Experimental Allergy*, vol. 51, no. 10, pp. 1374–1382, 2021. doi: [10.1111/cea.13975](https://doi.org/10.1111/cea.13975).

[2] W. M. Blom et al., “Allergen labelling: Current practice and improvement from a communication perspective,” *Clinical & Experimental Allergy*, vol. 51, no. 4, pp. 574–584, 2021. doi: [10.1111/cea.13830](https://doi.org/10.1111/cea.13830).

[3] P. J. Turner et al., “Time to ACT-UP: Update on precautionary allergen labelling (PAL),” *World Allergy Organization Journal*, vol. 17, no. 10, Art. no. 100972, 2024. doi: [10.1016/j.waojou.2024.100972](https://doi.org/10.1016/j.waojou.2024.100972).

[4] G. Popovski, B. Koroušić Seljak, and T. Eftimov, “FoodBase corpus: A new resource of annotated food entities,” *Database*, vol. 2019, Art. no. baz121, 2019. doi: [10.1093/database/baz121](https://doi.org/10.1093/database/baz121).

[5] R. Stojanov, G. Popovski, G. Cenikj, B. Koroušić Seljak, and T. Eftimov, “A fine-tuned bidirectional encoder representations from transformers model for food named-entity recognition: Algorithm development and validation,” *Journal of Medical Internet Research*, vol. 23, no. 8, Art. no. e28229, 2021. doi: [10.2196/28229](https://doi.org/10.2196/28229).

[6] G. Hu, M. Ahmed, and M. R. L'Abbé, “Natural language processing and machine learning approaches for food categorization and nutrition quality prediction compared with traditional methods,” *The American Journal of Clinical Nutrition*, vol. 117, no. 3, pp. 553–563, 2023. doi: [10.1016/j.ajcnut.2022.11.022](https://doi.org/10.1016/j.ajcnut.2022.11.022).

[7] A. Roither, M. Kurz, and E. Sonnleitner, “The chef’s choice: System for allergen and style classification in recipes,” *Applied Sciences*, vol. 12, no. 5, Art. no. 2590, 2022. doi: [10.3390/app12052590](https://doi.org/10.3390/app12052590).

[8] G. A. Gadelha et al., “Processamento de Linguagem Natural na Identificação de Alérgenos em Rótulos Alimentares: Uma Aplicação no Contexto Brasileiro,” *Journal of Health Informatics*, vol. 16, Special Issue, 2024. doi: [10.59681/2175-4411.v16.iEspecial.2024.1325](https://doi.org/10.59681/2175-4411.v16.iEspecial.2024.1325).

[9] E. Kına, “Real-time food allergen detection using OCR-enhanced machine learning techniques,” *PeerJ Computer Science*, vol. 11, Art. no. e3338, 2025. doi: [10.7717/peerj-cs.3338](https://doi.org/10.7717/peerj-cs.3338).

[10] N. U. M. Badli, N. M. Sabri, and S. Abdul-Rahman, “Real-time allergen detection in packaged foods using OCR and NLP on mobile platform,” in *2026 International Conference on Cognitive Systems and Computer Interaction (ICoSCI)*, 2026. doi: [10.1109/ICoSCI66700.2026.11447524](https://doi.org/10.1109/ICoSCI66700.2026.11447524).

[11] A. Susanto, O. J. Daud, and E. Irwansyah, “Allergen detection in food labels using transformer-based named entity recognition,” in *2026 6th International Conference on Innovative Research in Applied Science, Engineering and Technology (IRASET)*, 2026. doi: [10.1109/IRASET68627.2026.11538466](https://doi.org/10.1109/IRASET68627.2026.11538466).

[12] Y. Feng et al., “Food additive lens: An on-device AI application for real-time science-based consumer education on food additives using retrieval-augmented generation,” *Digital Discovery*, vol. 5, pp. 1172–1190, 2026. doi: [10.1039/D5DD00444F](https://doi.org/10.1039/D5DD00444F).

[13] G. Baryannis, L. Jia, and E. Papadakis, “FATO: The Food Allergen Traceability Ontology,” *Semantic Web*, vol. 17, no. 2, pp. 1–16, 2026. doi: [10.1177/22104968261435682](https://doi.org/10.1177/22104968261435682).

[14] Customs Union Commission, *TR CU 022/2011: Food Products in Terms of Their Labelling*, Decision No. 881, Dec. 9, 2011. [Online]. Available: [Adilet legal record](https://old.adilet.zan.kz/rus/docs/H11T0000881).

[15] Yuka, “How are food products rated?” *Yuka Help Center*. [Online]. Available: [scoring documentation](https://help.yuka.io/l/en/article/ijzgfvi1jq).

[16] Open Food Facts, “The new Open Food Facts app to better decipher labels and participate in the common good.” [Online]. Available: [Open Food Facts project blog](https://blog.openfoodfacts.org/en/news/the-new-open-food-facts-app-to-better-decipher-labels-and-participate-in-the-common-good).

[17] Spoonful, “Diet & Food Scanner App.” [Online]. Available: [Spoonful official site](https://spoonfulapp.com/).

[18] Fig, “Food Scanner & Discovery.” [Online]. Available: [Fig official site](https://docs.foodisgood.com/).

[19] Flutter, “Flutter Documentation.” [Online]. Available: [official documentation](https://docs.flutter.dev/).

[20] Node.js, “Node.js Documentation.” [Online]. Available: [official documentation](https://nodejs.org/docs/latest/api/).

[21] Express.js, “Express Documentation.” [Online]. Available: [official documentation](https://expressjs.com/).

[22] Microsoft, “TypeScript Documentation.” [Online]. Available: [official documentation](https://www.typescriptlang.org/docs/).

[23] PostgreSQL Global Development Group, “PostgreSQL Documentation.” [Online]. Available: [official documentation](https://www.postgresql.org/docs/).

[24] Prisma, “Prisma Documentation.” [Online]. Available: [official documentation](https://www.prisma.io/docs/).

[25] React, “React Documentation.” [Online]. Available: [official documentation](https://react.dev/).
