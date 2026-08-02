# Azure Well-Architected Framework

Version: Five Pillars (2024 update) · Last verified: 2026-08-01

Load only when the user asks for Azure WAF, landing zone, or "Azure best practices" coverage.
Like `aws-well-architected.md`, most of this framework's content already lives in `questions.json`
under `SEC/REL/NET/DAT/OPS/PER/COST`. Use this pack to (a) organize findings under Azure's five
pillars for the report, and (b) cover the Azure-specific and landing-zone checks below.

Findings trace back to `AWAF-<pillar-abbrev>-NN` ids. Verify current landing zone guidance, SKU
limits, and defaults via the `microsoft-learn` MCP server before citing a number.

## Pillar mapping (for report organization)

| Pillar | Maps to bank category |
|---|---|
| Reliability | `reliability` |
| Security | `security` |
| Cost Optimization | `cost` |
| Operational Excellence | `operations` |
| Performance Efficiency | `performance` |

## Azure-specific and landing-zone checks not in the generic bank

| ID | Pillar | What to check | Signals |
|---|---|---|---|
| AWAF-REL-01 | Reliability | Availability Zones are used where the region supports them, and paired-region DR is deliberate rather than default. | `zone_redundant` unset on zonal-capable SKUs, no stated paired-region strategy for DR-critical data. |
| AWAF-SEC-01 | Security | Landing zone management group hierarchy separates platform (identity, connectivity, management) from landing zones (workloads), with Azure Policy assigned at the right scope. | Flat subscription structure, policies assigned per-resource-group instead of management group, no `Decommissioned`/`Sandbox` isolation. |
| AWAF-SEC-02 | Security | Microsoft Entra Conditional Access enforces device/location/risk-based controls on privileged and break-glass accounts, distinct from generic MFA (`SEC-003`). | No Conditional Access policy targeting admin roles, break-glass accounts excluded from monitoring instead of just from enforcement. |
| AWAF-COST-01 | Cost Optimization | Azure Advisor cost recommendations are reviewed on a cadence, and Reservations/Savings Plans coverage is checked against actual steady-state usage. | No Advisor review cadence, reservation coverage well below steady-state baseline, or over-committed against a shrinking workload. |
| AWAF-OPS-01 | Operational Excellence | The landing zone's platform and application landing zones have distinct, documented owners with a clear escalation path between them. | No RACI between platform team and workload team, workload teams requesting platform-level changes with no defined intake. |
| AWAF-PERF-01 | Performance Efficiency | SKU family and tier were chosen against current Azure Advisor performance recommendations, not left on a default picked at project start. | No periodic SKU review, Standard tier used where Premium is required for the stated SLA (e.g. Premium SSD for latency-sensitive DBs). |

## Notes for the reviewer

- Don't duplicate: if a finding is already covered by a `SEC/REL/NET/DAT/OPS/PER/COST` question,
  cite that ID and note the Azure WAF pillar it maps to — don't re-write it under an `AWAF-` id.
- Landing zone structure (AWAF-SEC-01, AWAF-OPS-01) is usually **not observable** from a single
  workload's IaC — it lives at the platform/subscription level. Default to
  `WARNING — not observable in provided scope` rather than assuming absence, per the rubric's
  "no inference from absence" rule.
- Pull current landing zone reference architecture, SKU limits, and Advisor specifics from the
  `microsoft-learn` MCP server (Step 2) — this framework's guidance is updated frequently.
