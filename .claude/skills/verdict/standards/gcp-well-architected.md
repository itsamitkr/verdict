# Google Cloud Architecture Framework

Version: Six Pillars (2024 update) · Last verified: 2026-08-01

Load only when the user asks for a GCP Well-Architected review or "Google Cloud best practices"
coverage. Like the AWS and Azure packs, most of this framework's content already lives in
`questions.json` under `SEC/REL/NET/DAT/OPS/PER/COST`. Use this pack to (a) organize findings
under GCP's six pillars for the report, and (b) cover the GCP-specific checks below.

Findings trace back to `GWAF-<pillar-abbrev>-NN` ids. Verify current resource hierarchy
guidance, SKU/quota limits, and Recommender specifics via `WebSearch` scoped to
`cloud.google.com` (no dedicated GCP MCP server is wired into this skill) before citing a number.

## Pillar mapping (for report organization)

| Pillar | Maps to bank category |
|---|---|
| Operational Excellence | `operations` |
| Security, Privacy & Compliance | `security` |
| Reliability | `reliability` |
| Cost Optimization | `cost` |
| Performance Optimization | `performance` |
| Sustainability | not covered by the bank — use the checks below |

## GCP-specific checks not in the generic bank

| ID | Pillar | What to check | Signals |
|---|---|---|---|
| GWAF-OE-01 | Operational Excellence | Active Assist / Recommender findings (rightsizing, idle resources, security) are reviewed on a cadence with an owner acting on them. | No Recommender review process, long-open recommendations, no linkage from a recommendation to a tracked action. |
| GWAF-SEC-01 | Security | The resource hierarchy (Organization → Folders → Projects) separates environments and business units, with Org Policy constraints enforced at the folder/org level rather than per-project. | Flat project list with no folder structure, Org Policy applied only at project scope, no distinct prod/non-prod folder boundary. |
| GWAF-SEC-02 | Security | IAM bindings use groups and predefined/custom roles scoped to specific resources, avoiding primitive roles (`roles/owner`, `roles/editor`, `roles/viewer`) and individual-user bindings at project or org scope. | `roles/owner` or `roles/editor` bound to a user or service account, IAM bindings at org/folder scope instead of resource-level. |
| GWAF-SEC-03 | Security | VPC Service Controls (or an equivalent service perimeter) protect sensitive data in managed services (BigQuery, Cloud Storage, etc.) against exfiltration, not IAM alone. | No service perimeter around projects holding regulated data, reliance on IAM as the only data-boundary control. |
| GWAF-REL-01 | Reliability | Workloads use regional or multi-regional resource types and span multiple zones, rather than defaulting to zonal resources. | Zonal-only GCE deployment with no cross-zone redundancy, regional resource type available but not used. |
| GWAF-COST-01 | Cost Optimization | Committed Use Discounts / Sustained Use Discounts are applied to the stable baseline of consumption, and cost-related Recommender findings are actioned. | 100% on-demand pricing for steady-state 24/7 workloads, no CUD coverage review. |
| GWAF-PERF-01 | Performance Optimization | Machine types and autoscaler configuration are reconsidered against current-generation options and actual observed utilization, not left on defaults from initial deployment. | Previous-generation machine family in new deployments, autoscaler min≈max with no headroom, no periodic utilization review. |
| GWAF-SUS-01 | Sustainability | Region selection accounts for Google's published low-carbon regions where latency, residency, or cost don't already constrain the choice. | No stated rationale for region choice on a latency-insensitive batch or analytics workload. |
| GWAF-SUS-02 | Sustainability | Managed/serverless GCP services (Cloud Run, BigQuery, Cloud SQL, Spanner) are preferred over self-managed GCE-based infrastructure where requirements allow, for the same shared-infrastructure efficiency reasons as the AWS pack. | Self-managed Kubernetes or database clusters on GCE with no stated reason over managed equivalents, chronic low utilization left unaddressed. |

## Notes for the reviewer

- Don't duplicate: if a finding is already covered by a `SEC/REL/NET/DAT/OPS/PER/COST` question,
  cite that ID and note the pillar it maps to — don't re-write it under a `GWAF-` id.
- Sustainability has no bank equivalent — always check GWAF-SUS-01/02 explicitly when this pack
  is loaded, since nothing else in the review surfaces it.
- The framework also documents cross-pillar perspectives for AI/ML workloads and regulated
  industries — pull these from current Google Cloud documentation if the target has either
  characteristic, since they change independently of the six core pillars.
