# Standards Applicability

PA2 report §3 maps selected principles to the project. This is an applicability review for academic design. Regulatory applicability and any obligations for deployment require supervisor review. The mapping supplies no certification or finding of legal compliance.

| Reference | Application to TazaScan | Evidence and limits |
| --- | --- | --- |
| ISO/IEC/IEEE 29148:2018 [1] | Unique requirement identifiers, MoSCoW priorities, testable acceptance criteria, and traceability to backlog items and tests. | [SRS](software-requirements-specification.md) · [Backlog](product-backlog.md) · [Verification plan](verification-and-evaluation-plan.md) |
| ISO/IEC/IEEE 42010:2022 [2] | Architecture views address consumer and administrator interactions, operational boundaries, deployment considerations, and reproducibility for the researcher. ADRs record alternatives and trade-offs. | [Architecture views](architecture-design.md) · [ADRs](architecture-decision-records.md) |
| TR CU 022/2011 [3] | Provides the project reference for food ingredient declarations and precautionary wording. Preserve original evidence and show separate direct and possible-presence statements. | [Allergen design and regulatory scope](../diploma/allergen-domain-design.md). Implemented detection covers five categories with finite vocabulary. |
| Kazakhstan Law No. 94-V [4] | Informs the review of data minimization and access controls. The repository separates private research data, and protected catalog operations require authorization. | [Privacy policy](../privacy-policy.md) · [Protected product routes](../../backend/api/src/routes/product.routes.ts). NFR-05 and NFR-06 track verification. |

## References

[1] ISO/IEC/IEEE, *Systems and software engineering — Life cycle processes — Requirements engineering*, 29148:2018. [ISO catalogue](https://www.iso.org/standard/72089.html).

[2] ISO/IEC/IEEE, *Software, systems and enterprise — Architecture description*, 42010:2022. [ISO catalogue](https://www.iso.org/standard/74393.html).

[3] Customs Union Commission, *TR CU 022/2011: Food Products in Terms of Their Labelling*, Decision No. 881, 2011. [Eurasian Economic Commission regulation record](https://eec.eaeunion.org/comission/department/deptexreg/tr/PischevkaMarkirovka.php).

[4] Republic of Kazakhstan, *On Personal Data and Their Protection*, Law No. 94-V, 2013. [Adilet legal record](https://old.adilet.zan.kz/eng/docs/Z1300000094/info).
