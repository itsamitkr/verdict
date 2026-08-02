# AWS Well-Architected Framework

Version: Six Pillars (2024 update) · Last verified: 2026-08-01

Load only when the user asks for a Well-Architected review or "AWS best practices" coverage.
This pack adds the pillar-level framing and a handful of AWS-specific checks not already covered
by `questions.json`'s `SEC/REL/NET/DAT/OPS/PER/COST` categories. Most of the framework's actual
content already lives in the question bank — use this pack to (a) organize findings by pillar for
the report, and (b) cover the AWS-specific checks below that the generic bank doesn't carry.

Findings trace back to `WAF-<pillar-abbrev>-NN` ids. Verify service limits and current defaults
via the `aws-knowledge` MCP server before citing a number — do not answer from memory.

## Pillar mapping (for report organization)

When this pack is requested, group findings under these six pillar headings instead of (or in
addition to) the bank's categories:

| Pillar | Maps to bank category |
|---|---|
| Operational Excellence | `operations`, plus TOGAF-G/H if also loaded |
| Security | `security` |
| Reliability | `reliability` |
| Performance Efficiency | `performance` |
| Cost Optimization | `cost` |
| Sustainability | not covered by the bank — use the checks below |

## AWS-specific checks not in the generic bank

| ID | Pillar | What to check | Signals |
|---|---|---|---|
| WAF-OE-01 | Operational Excellence | Well-Architected Tool reviews (or an equivalent structured review) are run periodically for this workload, with tracked action items. | No WA Tool workload registered, no review cadence, prior review's high-risk items unresolved. |
| WAF-SEC-01 | Security | AWS Config rules / Security Hub standards are enabled and enforced account-wide, not just monitored. | Config recorder off in a region, Security Hub findings with no remediation SLA, no automated response (EventBridge + Lambda/SSM). |
| WAF-REL-01 | Reliability | Well-Architected's "test resilience regularly" is satisfied — AWS Fault Injection Simulator or equivalent chaos testing evidence exists for a Tier-1 workload. | No FIS experiment templates, resilience claimed by design only (also covered by `REL-027` in the bank — cite once). |
| WAF-PERF-01 | Performance Efficiency | Compute/storage/database service selection was reconsidered against current-generation options, not left on legacy defaults. | Previous-generation instance families in new deployments, gp2 volumes instead of gp3 with no justification, no periodic instance-type review. |
| WAF-COST-01 | Cost Optimization | AWS Compute Optimizer / Cost Explorer recommendations are reviewed on a cadence with an owner acting on them. | No Compute Optimizer enrollment, rightsizing recommendations open >90 days unactioned. |
| WAF-SUS-01 | Sustainability | Region selection and resource utilization decisions account for carbon intensity where the workload has no strict latency/residency constraint pinning it elsewhere. | No stated rationale for region choice on a latency-insensitive batch workload, chronic low utilization (also see `COST-012`) left unaddressed, which wastes both cost and carbon. |
| WAF-SUS-02 | Sustainability | Managed/serverless services are preferred over self-managed infrastructure where they don't compromise the workload's actual requirements (shared-infrastructure efficiency). | Self-managed Kubernetes/DB clusters with no stated reason over managed equivalents (EKS/RDS/Aurora Serverless), consistently low-utilization self-managed fleets. |

## Notes for the reviewer

- Don't duplicate: if a finding is already covered by a `SEC/REL/NET/DAT/OPS/PER/COST` question,
  cite that ID and just note the pillar it maps to — don't re-write it under a `WAF-` id.
- Sustainability is the one pillar with no bank equivalent — always check WAF-SUS-01/02 explicitly
  when this pack is loaded, since nothing else in the review surfaces them.
- Pull current service limits, default behaviors, and Trusted Advisor/Compute Optimizer specifics
  from the `aws-knowledge` MCP server (Step 2) — this framework version and its guidance change
  over time.
