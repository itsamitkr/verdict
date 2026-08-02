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

**Profiles pre-answer some of this.** If the user names a profile (`fedramp-high`, `lz-review`,
`tier1-app`, `quick-security` — see `profiles.json`) or their ask clearly matches one ("do a
quick security pass", "review this landing zone"), load it and confirm only the fields it
leaves open — don't re-ask what the profile already fixes. An unrecognised profile name lists
the available ones rather than guessing:
`node "$SKILL_ROOT/scripts/select-questions.mjs" --profile <name>`.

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
Filter it with the selector.

**Resolve the skill root first.** Every script and reference path in this file is relative to
the directory containing *this* SKILL.md — never assume `.claude/skills/verdict/`, which is
only correct when the skill is installed per-project and the CWD is the repo root. The same
skill also runs from `~/.claude/skills/verdict/`, `/mnt/skills/user/verdict/` (claude.ai), and
whatever path another Agent-Skills-compatible tool uses.

```bash
# Set SKILL_ROOT to the directory this SKILL.md was loaded from. If that isn't already
# known, find it — do not guess:
SKILL_ROOT=$(dirname "$(find . ~/.claude/skills /mnt/skills -name SKILL.md -path '*verdict*' 2>/dev/null | head -1)")

node "$SKILL_ROOT/scripts/select-questions.mjs" \
  --cloud aws,azure \
  --category security,reliability,data \
  --tags iam,rds,sqs \
  --limit 40
```

Flags: `--cloud`, `--category`, `--layer`, `--tags`, `--exclude-tags`, `--severity`,
`--min-severity`, `--id`, `--limit`, `--profile`, `--overlay`, `--with-mappings`,
`--list-tags`, `--stats`. All filters are OR-within / AND-across. `--cloud` always includes
`any` questions; `--exclude-tags` is the AND-NOT complement of `--tags`. Run with
`--list-tags` first if you're unsure what tags exist.

`--min-severity critical|high` is a floor, not a filter — it keeps that severity and
everything more severe, and combined with `--limit` it's applied first, so a limit truncation
never silently drops a critical question to keep a medium one. The truncation note names which
severities were dropped and how many of each.

Each question's `signals` is a per-cloud map (`{aws, azure, gcp, onprem, any}`), not a flat
string — when `--cloud` is given, only the matching keys (plus `any`) print; without it, every
key prints. This is what makes `--cloud` a real filter on evidence, not just on which
questions are selected.

The selector resolves the bank relative to its own file, so it works from any working
directory. If `node` is unavailable, filter `$SKILL_ROOT/questions.json` with `python3 -c`
or `jq` using the same field semantics — `cloud` OR-matches and always includes `any`, every
other filter is OR-within and AND-across — and **do not** read the raw file into context.

```bash
# python3 equivalent of --cloud aws --category security --severity critical
python3 -c '
import json,sys
bank=json.load(open(sys.argv[1]))
cloud={"aws","any"}; cats={"security"}; sev={"critical"}
for q in bank:
    if cloud and not cloud & set(q["cloud"]): continue
    if cats and q["category"] not in cats: continue
    if sev and q["severity"] not in sev: continue
    sig = ", ".join(f"{k}: {v}" for k, v in q["signals"].items() if k in cloud or k == "any")
    print("- %s [%s] %s\n  look for: %s" % (q["id"], q["severity"], q["question"], sig))
' "$SKILL_ROOT/questions.json"
```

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
- **Hybrid or on-premises** — include `--cloud onprem` (or `--tags onprem`) in the selector
  call so the on-prem-only questions (`REL-033`, `REL-034`, `NET-022`, `SEC-043`) are
  included — they won't surface from a cloud filter alone. Many `any`-cloud questions also
  carry an `onprem` key in their `signals` map directly (multi-AZ, backup/restore, key
  management, workload identity, audit-log export, private connectivity, IaC state locking,
  WAN redundancy, BCP) — these print automatically under `--cloud onprem`, no separate lookup
  needed. For a question with no `onprem` signal key, don't default to `N/A`: read
  `references/onprem-signals.md` for the conceptual translation (what "AZ" means on a rack,
  what a managed-service default maps to self-hosted HA) before concluding the control is
  genuinely inapplicable — a missing signal key is a gap in the bank's coverage, not evidence
  the control doesn't apply.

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

**Run the harvester first.** It greps every selected question's `signals` across the target and
returns `question → file:line` candidates, so you spend context judging evidence rather than
hunting for it:

```bash
node "$SKILL_ROOT/scripts/select-questions.mjs" --cloud aws --category security --json \
  | node "$SKILL_ROOT/scripts/harvest-evidence.mjs" --target "$TARGET" --from-selection -
```

Or let it run the selection itself — it takes the same filter flags:
`node "$SKILL_ROOT/scripts/harvest-evidence.mjs" --target "$TARGET" --cloud aws --limit 40`.

Harvester output is a **lead, not a verdict**. Open every hit and read it in context before it
becomes a PASS — a match on `storage_encrypted` says nothing about whether it is set to `true`,
or whether that resource is the one holding the sensitive data. Its three sections mean
different things:

- **Candidate evidence** — go verify these.
- **No signal found** — searched, nothing there. That is a prompt to look for the control by
  other means (a different vocabulary, a platform layer, a doc), *not* an automatic gap.
  Rule 2 below still applies.
- **Not greppable** — the signals are prose. Assess these by reading the artifacts.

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
4. **A question's `severity` is not the verdict's severity.** The field is a selection prior;
   the verdict comes from observed blast radius against the confirmed tier. A `medium`
   question can yield a CRITICAL GAP and a `critical` question can PASS — see
   *Question severity vs. verdict severity* in `references/rubric.md`, and add the one-sentence
   escalation note that section requires whenever the verdict outranks the question.
5. **No finding without a remediation.** Concrete: the resource, the property, the value.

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

**If `<target>` is not writable** — uploaded files, mounted read-only dirs, a checkout you
don't own — fall back in order: (1) the current working directory, (2) the platform's
designated output directory (`/mnt/user-data/outputs` on claude.ai). State the actual path in
chat; a report the user can't find is a report that wasn't delivered.

```bash
OUT="$TARGET"
[ -w "$OUT" ] || OUT="$PWD"
[ -w "$OUT" ] || OUT=/mnt/user-data/outputs
```

**Always write the machine-readable twin.** Alongside the markdown, write
`<OUT>/verdict-<YYYY-MM-DD>.json` conforming to `references/verdict-findings.schema.json` —
one entry per assessed question *including* PASS and N/A, since a file holding only failures
can't be diffed for regressions. Validate it before you hand it over:

```bash
node "$SKILL_ROOT/scripts/validate-bank.mjs" --findings "$OUT/verdict-<date>.json"
```

That check enforces the rubric mechanically: PASS with no evidence, WARNING with no reason or
no remediation, and a CRITICAL GAP on a non-critical question with no escalation sentence all
fail it. Fix the findings, not the file.

### Re-review

If the user hands you a prior findings JSON, or one already exists at the target
(`verdict-*.json`), this is a **re-review**, not a fresh one. Diff it:

```bash
node "$SKILL_ROOT/scripts/diff-verdicts.mjs" \
  --baseline "$TARGET/verdict-<older>.json" --current "$OUT/verdict-<date>.json"
```

Insert the output as a **"Delta since \<date\>"** section between the executive summary and the
findings, and record the baseline path in `meta.baseline`. Lead the exec summary with what
regressed — a finding that was fixed and came back points at a missing guardrail, not just a
missing fix. Anything in the baseline that fell outside this run's question set is reported as
*not re-assessed*, never as resolved.

If a diagram would clarify scope or where the critical findings sit — a topology sketch, a
trust boundary, a component map — include one. Validate it first against
`references/diagram-standards.md`; a diagram that fails to render is worse than no diagram.

Required sections:

1. **Scope & method** — what was reviewed, what wasn't, question set used, clouds detected.
2. **Executive summary** — counts by severity, and the top 3 risks in business terms
   (a CTO reads this, not a Terraform author).
2b. **Delta since \<date\>** — re-reviews only, generated by `diff-verdicts.mjs`.
2c. **Compliance score** — optional, only if the user asked for one; computed by `score.mjs`.
3. **Findings** — grouped by category, ordered critical → warning → pass. Each carries:
   question ID, verdict, evidence (`file:line`), impact, remediation.
4. **Remediation plan** — a table ordered by (severity × effort), not by category.
4b. **Control coverage** — optional, only when a standards pack is loaded *and* the selected
   questions carry `mappings`.
5. **References** — doc URLs retrieved in Step 2.
6. **Open questions** — what you couldn't determine and what you'd need to see.

Section 6 is not optional. A review with no open questions is claiming omniscience over a
system you saw a slice of.

**On request, not by default:**

- **Backlog export** — if the user mentions Jira, a backlog, or tickets, offer
  `scripts/export-findings.mjs --input verdict-<date>.json --format jira-csv` (WARNING/CRITICAL
  only by default; `--include-pass` for a full audit trail). Don't generate it unprompted.
- **Compliance score** — only if the user asks for a score or percentage, run
  `scripts/score.mjs --input verdict-<date>.json` and drop the result into 2c. Never
  hand-compute it, and never volunteer it unasked.
- **Executive one-pager** — if the user mentions execs, leadership, or a steering committee,
  offer `scripts/export-exec.mjs --input verdict-<date>.json --format html`. Same rule: offer,
  don't generate unasked.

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

Each pack's header states its version and a `Last verified` date. If that date is more than
~12 months old, re-verify any pack-cited control ID, limit, or requirement via MCP or
WebSearch before citing it in a finding — frameworks revise; a stale citation is exactly the
kind of "invented limit" `rubric.md` rule 4 forbids. `validate-bank.mjs` warns when a pack's
header has gone stale so this doesn't rely on remembering to check.

## Scripts

All under `$SKILL_ROOT/scripts/`, all zero-dependency Node — no `npm install` anywhere in the
pipeline. Every one of them resolves its own paths relative to itself, so the working
directory never matters.

| Script | Step | What it does |
|---|---|---|
| `select-questions.mjs` | 0 / 1 | Filters the bank so only the relevant questions enter context. Loads profiles and overlays. |
| `harvest-evidence.mjs` | 3 | Greps the selected questions' `signals` across the target; emits `question → file:line` leads. |
| `validate-bank.mjs` | 4 / dev | Validates `questions.json`, overlay packs, and (`--findings`) a report's JSON against the schema and the rubric's hard rules. |
| `diff-verdicts.mjs` | 4 | Classifies two runs into resolved / regressed / worsened / new / not-re-assessed. |
| `export-findings.mjs` | 4, on request | Turns WARNING/CRITICAL findings into Jira-CSV/CSV/JSON backlog items. |
| `score.mjs` | 4, on request | Severity-weighted compliance score, per category and overall. |
| `export-exec.mjs` | 4, on request | Renders the executive summary as a standalone HTML one-pager. |

## Extending

Add questions to `questions.json` using the existing schema — `id`, `category`, `cloud`,
`layer`, `tags`, `question`, `signals`, `severity`, plus optional `mappings`. Keep `id`
prefixes aligned to category (`SEC`→security, `REL`→reliability, `NET`→networking,
`DAT`→data, `OPS`→operations, `PER`→performance, `COST`→cost, `GOV`→compliance,
`INT`→integration) — `validate-bank.mjs` enforces this, along with the allowed `cloud`,
`layer`, `severity`, and `category` values. Run it before committing a bank change.

- **`signals`** is a per-cloud map, not a flat string: `{"aws": "...", "azure": "...",
  "gcp": "...", "onprem": "...", "any": "..."}`. Omit keys that don't apply. `any` holds
  provider-neutral evidence (Terraform-agnostic prose, or a concept with no cloud-specific
  artifact); everything else holds the literal identifiers, resource names, or config keys
  particular to that provider. This is what makes `--cloud` filter evidence, not just
  questions — a question tagged `cloud: ["any"]` can still carry `aws`/`azure`/`gcp`-specific
  signal text if the underlying concept is universal but its evidence shape isn't (e.g. IAM
  wildcards: AWS policy JSON, Azure `Owner`/`Contributor` roles, GCP `roles/editor` are three
  different things to grep for even though the question is the same).
- `cloud` accepts `aws`, `azure`, `gcp`, `onprem`, or `any`. Use `cloud: ["onprem"]` only for
  questions with no cloud equivalent at all (physical/hypervisor concerns). A portable concept
  that merely needs cloud-flavoured evidence belongs in `cloud: ["any"]` with an `onprem` key
  in `signals` (and the `onprem` **tag** if the concept specifically needs on-prem-aware
  review); reserve `references/onprem-signals.md` for concepts that don't yet have a
  per-question `onprem` signal.
- **`mappings`** (optional): cross-standard control IDs this question is evidence for —
  `{"nist-800-53": ["AC-6"], "iso-27001": ["A.8.2"], "soc2": ["CC6.1"], "nist-csf":
  ["PR.AA-05"]}`. Populated incrementally, currently on the critical-severity questions where
  a defensible correspondence exists — skip frameworks (or the whole field) rather than force
  a weak mapping. These are traceability aids for `--with-mappings` and the findings JSON, not
  a substitute for loading the actual standards pack in Step 3.
- Tag anything relevant to a shared platform/account foundation (not a specific application)
  with `landing-zone`, regardless of category — that's what Step 1's target-type filtering keys
  off of.

### Org overlays

Org-specific checks (mandatory tag sets, approved-region lists, internal naming conventions)
don't belong in the shared bank — they're not generally applicable. Use an overlay pack
instead: a JSON file with the identical question schema, id-prefixed distinctly from the bank
(`ORG-`, `OT-`, anything `validate-bank.mjs` doesn't recognise as a bank category prefix).
Load one explicitly with `--overlay path.json` (repeatable), or drop it at
`<target>/.verdict/overlays/*.json` for auto-discovery — note auto-discovered overlays in the
report's scope section. See `examples/overlay-example.json` for the shape. Validate a new
overlay with `validate-bank.mjs --overlay path.json` before relying on it.
