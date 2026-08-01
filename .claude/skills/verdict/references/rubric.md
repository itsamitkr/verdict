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

## Weighting by criticality tier

Adjust the bar to the workload — the same finding is not equally severe everywhere.

| Tier | Bar |
|---|---|
| Tier 1 — revenue / safety / regulated | Multi-AZ mandatory, tested DR, full audit trail. Single-AZ is critical. |
| Tier 2 — business important | Multi-AZ expected, DR documented. Single-AZ is a warning. |
| Tier 3 — internal / non-critical | Single-AZ acceptable if stated. Focus on data protection and cost. |

If the tier wasn't given, ask. Reviewing an internal tool against a Tier-1 bar produces a
report nobody acts on.
