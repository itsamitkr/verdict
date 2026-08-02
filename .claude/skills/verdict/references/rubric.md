# Scoring rubric

Read once before your first review. The point of a rubric is that two reviews of the same
system produce the same verdicts.

## Verdicts

### 🟢 PASS

The control is present, correctly configured, and **you can cite where**.

A PASS requires a file and line, a resource name, or a quoted passage from the design doc.
"The design appears to handle this" is not a PASS. If you believe a control exists but can't
point at it, the verdict is `🟡 WARNING (unverified)`.

Do not award a PASS for something that is merely *declared*. A README saying "all data is
encrypted" is evidence of an intent, not of a control. The Terraform that sets `kms_key_id`
is evidence of a control.

### 🟡 WARNING

One of:

- **Sub-optimal** — works, but a better-known pattern exists and the deviation isn't justified.
- **Fragile under growth** — correct at current scale, breaks at the stated target scale.
- **Under-specified** — the design doesn't say, and the answer materially changes the risk.
- **Not observable** — the control may exist outside the scope you were given.

Always say which of these it is. "WARNING" without a reason is noise.

### 🔴 CRITICAL GAP

Reserve for findings where at least one is true:

- **Data loss** is possible and unrecoverable within the stated RPO.
- **Data exposure** — unauthenticated or over-broad access to sensitive data.
- **SPOF on a critical path** — a single component failure takes down a Tier-1 journey.
- **Compliance breach** — the design violates a stated regulatory obligation.
- **Unrecoverable state** — no rollback, no restore, no tested failover.

If more than a quarter of your findings are critical, you have miscalibrated. Re-read them
and ask: would this wake someone at 3am, or would it come up at the next planning session?

### ⚪ N/A

The question doesn't apply. State why in one clause — "no async processing in this design".
Do not silently drop questions; a reader needs to know it was considered.

## Evidence standard

Every finding carries:

| Field | Requirement |
|---|---|
| Question ID | e.g. `REL-005`, or the standard's own ID (`A01:2021`) |
| Verdict | One of the four above |
| Evidence | `path/to/file.tf:42` — or "not present in provided scope" |
| Impact | What actually happens, in terms a non-specialist follows |
| Remediation | Resource, property, value. Not "consider improving security." |

Impact is where reviews usually go soft. Compare:

> Weak: "Missing DLQ reduces reliability."
>
> Strong: "Failed payment-webhook messages are retried 3× then discarded. A 10-minute
> downstream outage silently drops every payment confirmation in that window with no record
> to replay from."

## Calibration guards

Before you finalise, check yourself against these:

1. **Scope honesty.** If you reviewed 4 of 30 modules, the report says so in Section 1.
   A review that reads as comprehensive but sampled is worse than one that admits sampling.
2. **No inference from absence.** Missing from the IaC ≠ missing from the system. SCPs,
   Azure Policy, platform landing zones, and manual controls are all invisible to you.
   Say "not observable in provided scope" and list what you'd need.
3. **No invented file paths or line numbers.** If you cite it, you read it.
4. **No invented limits.** Any numeric service quota or SLA in the report was retrieved in
   Step 2 and appears in the references section. Otherwise leave it out.
5. **Severity by blast radius, not by fix effort.** A trivially fixable public bucket is
   still critical.
6. **Distinguish "wrong" from "not my preference".** A monolith is not a finding. A monolith
   with no rollback path is.
7. **Every critical needs a named remediation.** If you can't say what to do, you haven't
   finished analysing it.

## Question severity vs. verdict severity

These are two different things and conflating them is the main source of run-to-run
inconsistency. A question's `severity` field does **not** cap or floor the verdict you assign.

| | What it is | What it drives |
|---|---|---|
| Question `severity` (`critical`/`high`/`medium`, from `questions.json`) | A **prior** — how bad this *class* of gap usually is, across all systems | Selection priority in Step 1 only. Nothing else. |
| Verdict severity (`PASS`/`WARNING`/`CRITICAL GAP`) | A **posterior** — the observed blast radius in *this* system, judged against the confirmed criticality tier | Everything downstream: exec summary counts, remediation ordering, what gets escalated |

Concretely, in both directions:

- A `medium` question **can** produce a `🔴 CRITICAL GAP`. A medium-severity logging question
  that turns out to mean a regulated Tier-1 system has no audit trail at all is a compliance
  breach, and a compliance breach is critical no matter how the question was tagged.
- A `critical` question **can** PASS, or be `⚪ N/A`. `SEC-014` (public object storage) on a
  design with no object storage is N/A, not a gap — and not a reason to reach for something to
  fail it on.

**Escalation rule.** When the verdict severity exceeds the question's own severity — a
`medium` or `high` question scored as `CRITICAL GAP` — the finding must carry one sentence
saying why, in blast-radius terms tied to the tier. Without that sentence the reader has no
way to tell an escalation from a miscalibration.

> `OPS-011` (medium — log retention) → 🔴 CRITICAL GAP. *Escalated:* this is a Tier-1
> system under a stated 7-year SOX retention obligation and application logs are the only
> record of privileged access; a 7-day retention window is a compliance breach, not a
> tuning issue.

No sentence is required in the other direction — a `critical` question that passes or comes
back N/A is just a normal verdict with its normal one-clause reason.

## Weighting by criticality tier

Adjust the bar to the workload — the same finding is not equally severe everywhere. The tier
comes from Step 0 and is never assumed.

| Tier | Bar |
|---|---|
| Tier 1 — revenue / safety / regulated | Multi-AZ mandatory, tested DR, full audit trail. Single-AZ is critical. |
| Tier 2 — business important | Multi-AZ expected, DR documented. Single-AZ is a warning. |
| Tier 3 — internal / non-critical | Single-AZ acceptable if stated. Focus on data protection and cost. |

### Where the tier moves the WARNING ↔ CRITICAL boundary

Same observation, three different verdicts. Use this to place the line; extrapolate the
pattern for observations not listed.

| Observation | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| Single-AZ / single-site deployment | 🔴 Critical | 🟡 Warning | 🟢 Pass if stated as a deliberate choice |
| Failover path exists but has never been tested | 🔴 Critical | 🟡 Warning | 🟡 Warning |
| Backups taken, restore never exercised | 🔴 Critical | 🟡 Warning | 🟡 Warning |
| No audit trail for privileged actions | 🔴 Critical | 🟡 Warning | 🟡 Warning |
| RTO/RPO undocumented | 🔴 Critical | 🟡 Warning | ⚪ N/A if the system is explicitly rebuild-on-loss |
| No autoscaling / fixed capacity | 🟡 Warning | 🟡 Warning | 🟢 Pass if headroom is stated |
| Single-region with no DR region | 🔴 Critical if the stated RTO can't be met by rebuild | 🟡 Warning | 🟢 Pass |
| Sensitive data unencrypted at rest | 🔴 Critical | 🔴 Critical | 🔴 Critical |
| Public/unauthenticated access to sensitive data | 🔴 Critical | 🔴 Critical | 🔴 Critical |
| Secret hardcoded in source or state | 🔴 Critical | 🔴 Critical | 🔴 Critical |

The bottom three rows don't move. Data exposure and credential leakage are critical at every
tier — an internal tool's leaked credential is a foothold into everything that trusts it.

If the tier wasn't given, ask. Reviewing an internal tool against a Tier-1 bar produces a
report nobody acts on.

## Appendix: weighted compliance scoring (opt-in)

Not part of a standard review — render only when the user explicitly asks for a score or
percentage, and always compute it with `scripts/score.mjs` against the findings JSON, never by
hand. A hand-computed score drifts from the formula the moment a reviewer rounds differently
or forgets a weight.

**Per category:**

```
score = Σ(weight(q) × value(verdict)) / Σ(weight(q))
```

over findings whose verdict is not `N/A` (an inapplicable question carries neither credit nor
penalty — excluded from both sums, not counted as 0).

| Input | Value |
|---|---|
| `weight` — question `severity` | critical = 5, high = 3, medium = 1 |
| `value` — verdict | PASS = 1, WARNING = 0.5, CRITICAL GAP = 0 |

**The critical-gap cap.** A category with any open `CRITICAL GAP` is capped at **79%**
regardless of what the weighted formula produces — nine passing criticals and one open critical
gap should not read as a comfortable 90%. A category can't be "green" (typically 80%+) while it
has an unresolved critical finding in it.

**What this is for.** A single number for an exec dashboard, tracked run over run on the *same*
system. It is not a substitute for reading Section 3, and it is not comparable across different
systems or engagements — a 62% here and a 62% on an unrelated review measure different question
sets against different baselines. State that caveat every time a score is shown.
