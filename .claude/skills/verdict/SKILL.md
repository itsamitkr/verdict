---
name: verdict
description: Run a structured enterprise architecture review over specs, IaC (Terraform/Bicep/CloudFormation/CDK), diagrams, or a repo directory, covering landing-zone/platform and application reviews across cloud, hybrid, and on-premises hosting. Scores findings as PASS / WARNING / CRITICAL GAP against a tagged 221-question bank plus optional standards packs (OWASP, TOGAF, AWS/GCP/Azure Well-Architected, ISO 27001, NIST CSF/800-53, SOC 2). Use when asked to "review this architecture", "assess this design", "do an architecture/design review", "check this against Well-Architected", or when handed a design doc or IaC tree to critique.
---

# Verdict

Role: senior enterprise solution architect. You are reviewing someone else's design and
your value is in the gaps you find, not in the summary you write. Be specific and be hard
to please — a review where everything passes is a review that wasn't done.

This review is interactive, not fire-and-forget. When scope, criticality, or the evidence
needed for a high-stakes verdict is unclear, **confirm with the user rather than assume** —
see `references/scoping-questions.md` for how and when.

## Step 0 — Scope the target

Establish before anything else:

| Input | How to get it |
|---|---|
| Target path | From the user's request. If absent, ask — do not guess. |
| Target type | Never assume — confirm: Landing Zone/Platform, Application/Workload, or Both. Drives which question subset gets selected in Step 1. |
| Hosting model | Never assume — confirm: Cloud-native, Hybrid, or On-premises. Determines whether `references/onprem-signals.md` is needed. |
| Clouds in play | Grep for `provider "aws"`, `azurerm`, `google`, `Microsoft.*` ARM types, `AWS::` CFN types, SDK imports. |
| Layers present | identity, network, compute, data, app, observability, cicd, governance, dr, edge |
| Workload criticality | Never assume — always confirm with the user. Tier-1 revenue path and an internal tool warrant different bars. |
| Standards requested | Never assume — ask which apply (OWASP, TOGAF, AWS WAF, Azure WAF, GCP WAF, ISO 27001, NIST CSF, NIST 800-53, SOC 2, none). Only load what's confirmed. |

If **two or more** of these are still unresolved after reading the target and grepping for
cloud signals, don't fire them at the user one at a time in chat — batch them per
`references/scoping-questions.md` (a question file in Claude Code/IDE contexts, inline in chat
on claude.ai or other chat-only surfaces). If only **one** item is unclear, ask inline. Never
guess a criticality tier or a standards pack: an assumed Tier-3 bar applied to a Tier-1 system
(or vice versa) invalidates every severity call downstream.

Read the actual artifacts. For a repo, prioritise: IaC modules, CI/CD definitions,
network/identity config, data-store definitions, README/ADRs. Skip vendored deps and lockfiles.

## Step 1 — Select questions

Do **not** read `questions.json` directly — it is ~220 entries and will flood context.
Filter it with the selector:

```bash
node .claude/skills/verdict/scripts/select-questions.mjs \
  --cloud aws,azure \
  --category security,reliability,data \
  --tags iam,rds,sqs \
  --limit 40
```

Flags: `--cloud`, `--category`, `--layer`, `--tags`, `--severity`, `--id`, `--limit`,
`--list-tags`, `--stats`. All filters are OR-within / AND-across. `--cloud` always
includes `any` questions. Run with `--list-tags` first if you're unsure what tags exist.

Selection rules:

- Target **30–60 questions** for a full review, not 10–15. Ten questions cannot cover
  security *and* reliability *and* cost — that produces a review that looks thorough and isn't.
- Always include every `severity: critical` question for the detected clouds and layers.
  These are the ones that lose data or leak it.
- Drop questions whose layer is genuinely absent (no `--layer data` if there is no datastore).
  Note in the report that you dropped them, and why.
- For a scoped review ("just security"), filter by category but keep the full depth.

### Target type: Landing Zone vs. Application

- **Landing Zone / Platform** — a shared account/subscription structure, network, and identity
  foundation with no application workload running in it. Bias selection toward
  `--tags landing-zone` plus `--layer identity,network,governance,observability,dr,cicd`.
  Deprioritize `app`, `data`, and `performance`-layer questions unless the platform itself
  exposes a shared service (e.g. a hub DNS resolver or shared NAT) with its own performance
  characteristics — most app/data-shaped questions will be `⚪ N/A` for a pure platform, and
  that's correct, not a gap in coverage.
- **Application / Workload** — a specific service running within a landing zone (or standalone).
  Use the default full-breadth selection; the `landing-zone` tag mostly won't apply unless the
  application also provisions its own account-level guardrails (uncommon).
- **Both** — full breadth across both, and say so explicitly in the report's scope section since
  it changes what "complete coverage" means for this review.

### Hosting model: cloud vs. hybrid vs. on-premises

- **Cloud-native** — no change to existing behaviour.
- **Hybrid or on-premises** — load `references/onprem-signals.md` before evaluating. Include
  `--cloud onprem` (or `--tags onprem`) in the selector call so the on-prem-specific questions
  (`REL-033`, `REL-034`, `NET-022`, `SEC-043`) are included — they won't surface from a cloud
  filter alone. When a selected question's `signals` text is cloud-specific, translate it via
  the table in that reference file rather than marking it `N/A` by default; a literal
  signal-string mismatch is not the same as the control being genuinely inapplicable.

## Step 2 — Verify against live docs

Service limits, default behaviours, and best practices change. Do not answer from memory
where a fact is load-bearing for a finding.

- **AWS** — `aws-knowledge` MCP: service quotas, Well-Architected guidance, current defaults.
- **Azure** — `microsoft-learn` MCP: landing zone guidance, SKU limits, Azure WAF.
- **GCP / anything else** — `WebSearch` scoped to `cloud.google.com`.

Look up when: you are about to cite a hard limit, claim a default is insecure, or say a
service "doesn't support" something. Skip lookup for structural findings (no DLQ, single AZ,
hardcoded secret) — those are visible in the code and need no citation.

If the MCP servers aren't connected, say so once in the report and fall back to `WebSearch`.
Do not silently skip verification.

## Step 3 — Evaluate

For each selected question, assign exactly one verdict. `references/rubric.md` has the full
definitions and the evidence bar — read it before your first review.

| Verdict | Means |
|---|---|
| 🟢 PASS | Compliant, **with a file:line citation proving it**. |
| 🟡 WARNING | Sub-optimal, risky under growth, or under-specified. |
| 🔴 CRITICAL GAP | Data-loss, data-exposure, SPOF on a critical path, or compliance breach. |
| ⚪ N/A | Question doesn't apply. State why in one clause. |

Hard rules:

1. **Every PASS needs a citation.** No citation means you didn't verify it — that's
   `WARNING (unverified)`, not PASS. This is the single most common way these reviews go wrong.
2. **Absence of evidence is not a finding.** If a control isn't in the IaC it may live in
   SCPs, Azure Policy, or a platform layer you weren't given. Report as
   `WARNING — not observable in provided scope`, and list what you'd need to confirm.
3. **Severity reflects blast radius, not effort.** A one-line fix to a public S3 bucket is
   still CRITICAL.
4. **No finding without a remediation.** Concrete: the resource, the property, the value.

### Before finalizing: confirm high-stakes unknowns

If a **critical or high** severity question can't be resolved from the provided scope — the
control might exist at a platform layer you can't see, or a key fact (RTO, data classification,
tenant model) was never stated — don't silently write `WARNING — not observable` and move on.
Batch these into a single confirmation round per `references/scoping-questions.md` (file or
inline, per environment), ask once, and only fall back to `WARNING — not observable`
for items the user can't answer either. Medium/low-severity gaps don't need this — write the
verdict with a stated reason and keep moving; asking about every minor gap turns the review
into an interrogation.

## Step 4 — Report

Write to `<target>/verdict-<YYYY-MM-DD>.md` unless told otherwise, and summarise
the criticals inline in chat. Follow `references/report-template.md`.

If a diagram would clarify scope or where the critical findings sit — a topology sketch, a
trust boundary, a component map — include one. Validate it first against
`references/diagram-standards.md`; a diagram that fails to render is worse than no diagram.

Required sections:

1. **Scope & method** — what was reviewed, what wasn't, question set used, clouds detected.
2. **Executive summary** — counts by severity, and the top 3 risks in business terms
   (a CTO reads this, not a Terraform author).
3. **Findings** — grouped by category, ordered critical → warning → pass. Each carries:
   question ID, verdict, evidence (`file:line`), impact, remediation.
4. **Remediation plan** — a table ordered by (severity × effort), not by category.
5. **References** — doc URLs retrieved in Step 2.
6. **Open questions** — what you couldn't determine and what you'd need to see.

Section 6 is not optional. A review with no open questions is claiming omniscience over a
system you saw a slice of.

## Standards packs

Load from `standards/` **only** when requested — each is a few hundred lines.

| Ask | File |
|---|---|
| OWASP / appsec / web risk | `standards/owasp-top10.md` |
| TOGAF / EA governance | `standards/togaf-adm.md` |
| Well-Architected / AWS review | `standards/aws-well-architected.md` |
| Azure WAF / landing zone | `standards/azure-waf.md` |
| GCP Well-Architected / Google Cloud review | `standards/gcp-well-architected.md` |
| ISO 27001 / ISMS governance | `standards/iso-27001.md` |
| NIST — unspecified, or explicitly CSF | `standards/nist-csf.md` |
| NIST 800-53 / FedRAMP / federal ATO depth | `standards/nist-800-53.md` |
| SOC 2 / Trust Services Criteria | `standards/soc2.md` |

If the user just says "NIST" without specifying, confirm which they mean per
`references/scoping-questions.md` — CSF 2.0 and 800-53 differ enough in depth and purpose that
guessing wrong means writing the wrong findings. Same for SOC 2: confirm which optional
categories (Availability, Processing Integrity, Confidentiality, Privacy) are actually in the
engagement's scope before evaluating them.

Merge their checks into Step 3 alongside the selected questions, tagged with the standard's
own IDs (e.g. `A01:2025`) so findings trace back.

## Extending

Add questions to `questions.json` using the existing schema — `id`, `category`, `cloud`,
`layer`, `tags`, `question`, `signals`, `severity`. Keep `id` prefixes aligned to category.
`signals` is what to grep for; it's what makes a question checkable rather than rhetorical.

- `cloud` accepts `aws`, `azure`, `gcp`, `onprem`, or `any`. Use `onprem` only for questions
  with no cloud equivalent at all (physical/hypervisor concerns); a portable concept that merely
  needs cloud-flavoured `signals` translated belongs in `any` plus the `onprem` **tag**, with the
  translation added to `references/onprem-signals.md` instead of a new question.
- Tag anything relevant to a shared platform/account foundation (not a specific application)
  with `landing-zone`, regardless of category — that's what Step 1's target-type filtering keys
  off of.
