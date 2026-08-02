# Report template

Follow this structure for Step 4. Replace every `_placeholder_` — do not leave instructional
text in the delivered report. Omit a section only if truly not applicable, and say so explicitly
rather than deleting it silently.

**Where it goes.** `<target>/verdict-<YYYY-MM-DD>.md`, alongside a machine-readable
`verdict-<YYYY-MM-DD>.json` conforming to `references/verdict-findings.schema.json`. If
`<target>` is not writable (`test -w "$TARGET"` fails — uploaded files, read-only mounts),
fall back to the current working directory, then to the platform output directory
(`/mnt/user-data/outputs` on claude.ai), and state the path you actually used in chat.

---

```markdown
# Verdict — _target name_

_YYYY-MM-DD_ · Reviewer: _name/agent_ · Criticality tier: _Tier 1 / 2 / 3_

## 1. Scope & method

- **Target reviewed:** _path(s), repo, or doc(s)_
- **Coverage:** _e.g. "4 of 12 Terraform modules — payment-service, auth, shared-network,
  observability. Did not review: data-pipeline, ml-platform (out of stated scope)."_
- **Clouds detected:** _aws / azure / gcp / none — how detected_
- **Layers assessed:** _identity, network, compute, data, app, observability, cicd, governance, dr, edge_
- **Question set used:** _N questions selected from the bank — cloud/category/layer filters used_
- **Standards packs applied:** _OWASP Top 10:2025 / TOGAF ADM / AWS WAF / Azure WAF / none_
- **Verification:** _MCP servers queried (aws-knowledge / microsoft-learn) or WebSearch fallback used — note if none were available_
- **Diagram (optional):** _include only if it clarifies scope or where findings sit — validate
  against `references/diagram-standards.md` before adding. Mermaid preferred where it renders,
  always paired with a text/ASCII fallback. Omit this line entirely if no diagram is included._

## 2. Executive summary

| Severity | Count |
|---|---|
| 🔴 Critical Gap | _N_ |
| 🟡 Warning | _N_ |
| 🟢 Pass | _N_ |
| ⚪ N/A | _N_ |

**Top 3 risks** (business terms — this is read by someone who will not read Section 3):

1. _What breaks, for whom, and under what condition. Not "missing DLQ" — "a 10-minute downstream
   outage silently drops every payment confirmation in that window with no record to replay from."_
2. _..._
3. _..._

## 2b. Delta since _YYYY-MM-DD_

_Include only for a re-review. Paste the output of
`scripts/diff-verdicts.mjs --baseline <prior>.json --current <this>.json` here — do not
hand-write it. Omit this whole section on a first review._

_Lead with what regressed. "Not re-assessed" is not "resolved" — those baseline findings fell
outside this run's question set and their status is unknown._

## 2c. Compliance score (optional)

_Include only if the user explicitly asked for a score or percentage — never generate this
unprompted, it invites comparing scores across unrelated systems, which the rubric's scoring
appendix explicitly warns against. Compute with `scripts/score.mjs` from the findings JSON;
never hand-compute._

| Category | Score |
|---|---|
| _security_ | _NN%_ |
| _..._ | _..._ |

_Standing caveat, always included alongside a score: this compares the system to itself over
time, not to other systems — a 62% here and a 62% on an unrelated review are not comparable._

## 3. Findings

Group by category (security, reliability, networking, data, operations, performance, cost, plus
any standards-pack sections). Within each category, order critical → warning → pass → N/A.

### _Category name_

#### 🔴 _QUESTION-ID_ — _short title_

- **Evidence:** `path/to/file.tf:42` — _what's there, quoted or described precisely_
- **Impact:** _concrete consequence — who/what breaks, under what trigger_
- **Remediation:** _resource, property, value. e.g. "Set `aws_sqs_queue.redrive_policy` on
  `payment-webhook-queue` with maxReceiveCount 5, target `payment-webhook-dlq`."_

#### 🟡 _QUESTION-ID_ — _short title_

- **Evidence:** _..._
- **Reason:** _sub-optimal / fragile-under-growth / under-specified / not-observable — pick one_
- **Impact:** _..._
- **Remediation:** _..._

#### 🟢 _QUESTION-ID_ — _short title_

- **Evidence:** `path/to/file.tf:17` — _the specific config/resource that satisfies the control_

#### ⚪ _QUESTION-ID_ — _short title_

- **Reason not applicable:** _one clause_

_(repeat per category)_

## 4. Remediation plan

Ordered by severity × effort, not by category — this is what gets worked top to bottom.

| Priority | Question ID | Finding | Severity | Effort | Owner (suggested) |
|---|---|---|---|---|---|
| 1 | _SEC-014_ | _Public S3 bucket on customer-data_ | Critical | Low | _platform team_ |
| 2 | _REL-005_ | _No DLQ on payment-webhook queue_ | Critical | Low | _payments team_ |
| ... | | | | | |

## 4b. Control coverage (optional)

_Include only when a standards pack was loaded **and** the selected questions carry
`mappings`. One row per control that at least one finding maps to; the worst verdict among its
findings decides the row's status. This is a traceability aid, not a substitute for the
standards-pack section above — it shows an auditor which findings back which control, it
doesn't replace evaluating the standard's own checks._

| Control | Framework | Related findings | Worst verdict |
|---|---|---|---|
| _AC-6_ | NIST 800-53 | _SEC-001, SEC-023_ | 🔴 Critical Gap |
| _CC6.1_ | SOC 2 | _SEC-001, SEC-014_ | 🟢 Pass |
| _..._ | | | |

## 5. References

Only URLs actually retrieved during Step 2 verification. If none were retrieved, state that
explicitly rather than omitting the section.

- [_Title_](_url_) — _what it verified (service limit, default behavior, best practice)_

## 6. Open questions

Not optional. What you couldn't determine from the provided scope, and what you'd need to see.

- _e.g. "SCP/Azure Policy guardrails not visible from this repo — need the org-management
  account's policy definitions to verify SEC-004."_
- _e.g. "RTO/RPO not stated anywhere in the provided docs — REL-002 assessed as WARNING pending
  a number from the workload owner."_
```
