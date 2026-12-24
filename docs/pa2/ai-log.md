# AI Use Log

The entries quote excerpts from project prompts available in the conversation. They document the assistance and artifacts that can be traced from those prompts.

| Stage | Actual prompt excerpt | Tool and purpose | Artifact |
| --- | --- | --- | --- |
| PA2 ER audit | “Analyze the current TazaScan repository to prepare an accurate Entity-Relationship Diagram for the PA2 academic report.” | Codex inspected Prisma, migrations, and research storage. | [Data design](architecture-design.md) · [ER source](diagrams/entity-relationship.mmd) |
| PA2 PoC audit | “Run the relevant existing automated tests for allergen detection and ingredient processing.” | Codex ran targeted Vitest and Node tests, checked the benchmark runner, and documented the native runtime limitation. | [PoC audit record](proof-of-concept.md) |
| Repository preparation | “Use the attached PA2 Word report, the existing PA1 documentation, and the actual repository implementation as primary sources.” | Codex extracted the report tables and linked the academic materials to implementation and test evidence. | [PA2 index](README.md) |
| Diagrams | “Distinguish production rules-v2 from offline NLP and hybrid experiments.” | Codex drafted Mermaid sources from repository evidence. Mermaid CLI produced the SVG exports. | [Diagram views](architecture-design.md#views-and-their-purpose) |
| Research integrity | “Do not claim that NLP outperforms the deterministic reference extension.” | Codex preserved the measured synthetic interpretation and independent evaluation gate. | [PoC interpretation](proof-of-concept.md#interpretation) · [Evaluation plan](verification-and-evaluation-plan.md) |

Original report-writing prompts and original illustration inputs were unavailable for this log beyond the report's self-disclosure. The entries do not infer how much of an earlier AI response was retained. [PA2 AI statement](ai-use-statement.md) · [PA1 AI log](../ai-log.md)
