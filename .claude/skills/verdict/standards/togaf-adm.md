# TOGAF ADM

Version: TOGAF Standard, 10th Edition · Last verified: 2026-08-01

Load only when the user asks for TOGAF, EA governance, or architecture-process maturity coverage.
This pack checks whether the *artifacts and governance* TOGAF expects actually exist for the
target — it does not re-derive the technical findings already covered by `questions.json`.

Merge into Step 3 alongside the selected question bank. Findings trace back to the phase ID
(e.g. `TOGAF-B`), not a `SEC-xxx`/`REL-xxx` id.

Apply the same verdict scale as `references/rubric.md`. A PASS needs a citation — a named
document, an ADR, or a governance record. "This is probably tracked somewhere" is not evidence.

| ID | Phase | What to check | Signals of absence |
|---|---|---|---|
| TOGAF-PRE | Preliminary | An architecture principles set and governance model exist and are referenced by this design. | No principles doc, no architecture review board / decision authority named. |
| TOGAF-A | Architecture Vision | Business drivers, stakeholders, and success criteria for this work are documented, not just the technical shape. | No stated business goal, no named stakeholder, no scope statement distinguishing in/out of scope. |
| TOGAF-B | Business Architecture | The design traces to business capabilities/processes it supports — not purely a technology exercise. | No capability map or process reference, technical design with no stated business owner. |
| TOGAF-C | Information Systems Architecture (Data + Application) | Data entities and application components are modeled, with ownership and integration points explicit. | No data model / entity list, application boundaries undocumented, integration contracts implicit in code only. |
| TOGAF-D | Technology Architecture | Technology choices map to a standards catalog or reference architecture, with deviations justified. | No stated technology standard, no rationale for an unusual stack choice, no target vs. baseline distinction. |
| TOGAF-E | Opportunities & Solutions | Delivery is broken into work packages/increments with dependencies mapped, not a single big-bang cutover. | No phasing plan for a large change, no stated migration increments, big-bang cutover with no rollback stage. |
| TOGAF-F | Migration Planning | A migration/transition plan exists with sequencing, risk, and a defined baseline-to-target path. | No transition architecture for a multi-phase change, no risk register for the migration itself. |
| TOGAF-G | Implementation Governance | Architecture compliance is actually checked before deployment (design authority, compliance review), not assumed. | No architecture compliance gate in the delivery pipeline, no record of a design review before build. |
| TOGAF-H | Architecture Change Management | There's a defined process for evolving this architecture post-launch, with a way to request/approve deviations. | No change-request path back to architecture, no owner for the architecture once delivered. |
| TOGAF-REQ | Requirements Management | Requirements (including non-functional) are captured centrally and traced into design decisions, not scattered across chat/tickets. | No NFR list, no traceability from a requirement to a specific design choice, requirements only inferable from code. |

## Notes for the reviewer

- This pack is about **process and artifact completeness**, which is a different failure mode
  than the technical gaps `questions.json` finds. A design can pass every `SEC`/`REL` question
  and still fail TOGAF-G because nothing stopped it from shipping without a compliance check.
- Don't force every phase onto a small or single-team system — note `⚪ N/A` for phases that are
  disproportionate to the workload's scale (e.g. TOGAF-F for a stateless internal tool with no
  migration), and say why.
- Where the user hands you a spec/design doc rather than a live system, TOGAF-A through TOGAF-D
  are usually answerable from the doc; TOGAF-E through TOGAF-H usually are not — say so in
  Section 6 (Open questions) rather than guessing.
