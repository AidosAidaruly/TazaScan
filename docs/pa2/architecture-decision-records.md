# Architecture Decision Records

Architecture and ADRs · [TAZA-33](https://tazascan.youtrack.cloud/issue/TAZA-33) (Done). Future hybrid integration remains tracked in [TAZA-16](https://tazascan.youtrack.cloud/issue/TAZA-16).

## ADR-001 — Layered Modular Architecture over Microservices

- **Status** · Adopted in the application.
- **Context** · One student must preserve the deployed product workflow while testing distinct allergen and research modules.
- **Alternatives** · A layered modular client-server application, independent microservices, or a tightly coupled backend.
- **Decision and rationale** · Retain separate client, API, service, repository, detection, and tooling boundaries. Reuse the existing deployment and test components in isolation.
- **Trade-offs** · Backend resources and deployment are shared. Modularity requires explicit boundaries, especially when model workloads are explored.
- **Trace** · NFR-03, NFR-09. [Component view and implementation](architecture-design.md#components-and-boundaries)

## ADR-002 — Hybrid Rule-Based and NLP Allergen Detection

- **Status** · Experimental implementation. Production adoption is pending.
- **Context** · Dictionary matching is stable and explainable within its vocabulary. The project tests whether semantic retrieval can assist while retaining original evidence.
- **Alternatives** · Rules only, NLP only, or rules plus NLP with controlled fusion.
- **Decision and rationale** · Keep rules-v2 as the production detector and primary baseline. Evaluate semantic proposals and fusion offline on common inputs and add a deterministic reference control for attribution.
- **Trade-offs** · Model feasibility, latency, and validation complexity increase. Controlled fusion currently relies on independently grounded evidence. Independent evidence of a detection advantage is pending.
- **Trace** · FR-05–FR-10, FR-15, FR-16, NFR-02, NFR-12. [PoC and limitations](proof-of-concept.md) · [Evaluation gates](verification-and-evaluation-plan.md)

## ADR-003 — Separation of Operational Database and Research Dataset

- **Status** · Adopted.
- **Context** · The product catalog changes independently of the research labels, source rights, and frozen dataset assignments used for comparative evaluation.
- **Alternatives** · Store annotations in the operational database or keep a versioned research dataset separately.
- **Decision and rationale** · Maintain operational records in PostgreSQL. Store research captures and annotations using the versioned JSONL workflow. This supports snapshotting, explicit source and exposure provenance, and controlled partitioning.
- **Trade-offs** · Catalog and dataset synchronization is explicit. References across the boundary are checked by tooling and review rather than database foreign keys.
- **Trace** · FR-14, FR-19, NFR-10, NFR-11. [Data view](architecture-design.md#views-and-their-purpose) · [Research dataset schema and workflow](../diploma/allergen-dataset/README.md)
