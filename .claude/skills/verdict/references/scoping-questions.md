# Scoping & confirmation questions

How Step 0 (scoping) and Step 3 (high-stakes ambiguity) turn open unknowns into a short,
structured exchange instead of an assumption. This review is interactive by design: confirm,
don't guess, whenever the answer changes a severity call or the boundary of what gets reviewed.

## When to use a question file vs. asking inline

- **One unresolved item** — ask inline in chat. A single question doesn't need file ceremony.
- **Two or more unresolved items** — write a question file. Firing them one at a time in chat
  is worse UX than one structured batch, and gives the user something to answer at their own pace.

## Single-select format (letter choice)

Use for questions with exactly one right answer — criticality tier, scope boundary, and similar.
Every question needs meaningful options plus a mandatory final "Other":

```markdown
## Question 1
What is this workload's criticality tier?

A) Tier 1 — revenue-critical, safety-critical, or regulated
B) Tier 2 — business-important, but not revenue-critical
C) Tier 3 — internal tool or non-critical
D) Other (please describe after [Answer]: tag below)

[Answer]:
```

Rules:

- Minimum 2 meaningful options + Other; typically 3–4 + Other. Don't invent options to fill slots.
- Options must be mutually exclusive and cover the realistic cases for that question.
- "Other" is always the last option, always present, always paired with the `[Answer]:` tag.

## Multi-select format (checkboxes)

Use whenever more than one answer can be true at once — **standards packs are the main case**:
a user may legitimately want ISO 27001 + SOC 2 + AWS WAF together. A single lettered
`[Answer]:` tag can't express that; use GitHub-style task-list checkboxes instead:

```markdown
## Question 2
Which standards packs should this review apply? Check all that apply — edit the boxes below,
then confirm.

- [x] A) AWS Well-Architected — detected `provider "aws"` in the target
- [ ] B) GCP Well-Architected
- [ ] C) Azure WAF
- [ ] D) OWASP Top 10 (appsec / web risk)
- [ ] E) TOGAF ADM (EA governance)
- [ ] F) ISO 27001
- [ ] G) NIST CSF 2.0
- [ ] H) NIST 800-53 (federal / FedRAMP depth)
- [ ] I) SOC 2
- [ ] J) None — bank questions only
- [ ] K) Other (describe below)

Other detail:
```

Rules:

- **Pre-check based on evidence, not guesswork.** Cloud-specific packs (AWS/GCP/Azure WAF) get
  pre-checked only when Step 0's grep actually found that provider in the target. Compliance
  packs (OWASP/TOGAF/ISO/NIST/SOC 2) get pre-checked only when the target's own docs/README
  explicitly name them — never inferred from the tech stack alone, since "we need SOC 2" is a
  business decision, not a technical signal. Note *why* next to each pre-checked box, like the
  AWS example above, so the user can verify the reasoning instead of just trusting a checkmark.
- **"None" is its own checkbox**, not the absence of any checks — a deliberate "bank questions
  only" decision should look different from a user who forgot to answer.
- The user edits the boxes directly (`[ ]` → `[x]`) rather than writing a letter list — it's the
  more natural editing motion for "select all that apply" in a plain-text file.

## Step 0 — scoping file

File: `<target>/verdict-scope-questions.md`

Draw questions from whatever's still open after reading the target and grepping for cloud
signals — typically a subset of: target/scope boundary, target type, hosting model, clouds in
play (if grep was inconclusive or mixed, single-select), workload criticality tier
(single-select), which standards packs to apply (multi-select checkboxes). Never default the
criticality tier or standards packs silently — an assumed Tier-3 bar applied to a Tier-1 system
invalidates every severity call in the report, and a skipped standards pack is a gap the user
asked for and didn't get.

Target type and hosting model are usually inferable from a quick look at the target (a repo
that's all Terraform for accounts/networking with no application code is obviously a landing
zone; a Dockerfile and application source is obviously a workload) — confirm the inference
rather than asking blind, and only fall back to a full question when the target genuinely
doesn't make it clear:

```markdown
## Question 2
What kind of target is this?

A) Landing Zone / Platform — shared account, network, and identity foundation, no application workload
B) Application / Workload — a specific service running within a landing zone (or standalone)
C) Both — reviewing an application together with the platform it runs on
D) Other (please describe after [Answer]: tag below)

[Answer]: A — inferred from the target being entirely account/network/IAM Terraform modules
with no application code; confirm or correct.
```

Pre-filling an inferred answer (like the example above) rather than leaving it blank is fine —
it's still a confirmation step, not an assumption, as long as the user can see and correct it
before you proceed.

Tell the user:

> "I've created `verdict-scope-questions.md` with N questions to confirm scope
> before I start. For single-choice questions, fill in the letter after `[Answer]:`; for the
> standards question, check every box that applies. I've pre-checked what I could tell from the
> target — adjust as needed. If none fit, use the last option and describe it. Let me know when
> you're done."

Wait for confirmation ("done", "finished", or similar), then read the file and extract answers.

## Step 3 — confirmation round (high-stakes unknowns only)

File: `<target>/verdict-confirm-questions.md`

After the main evaluation pass, if any **critical or high** severity question couldn't be
resolved from the provided scope, batch those into one confirmation file rather than silently
writing `WARNING — not observable` for each. Example: "Is data at rest encrypted with a
customer-managed key?" when no KMS config is visible — the control might live in a platform
layer you weren't given, and the user can often answer in one line.

Don't do this for medium/low-severity gaps — write the verdict with a one-clause reason (per
`rubric.md`) and keep moving. Batching every minor unknown into a question file turns the
review into an interrogation and defeats the point of the exercise.

## Validating answers

Before proceeding past either question file:

1. **Every `[Answer]:` tag must be filled, and every multi-select question must have at least
   one box checked** (including `None`, if that's the honest answer). If either is missing,
   point out which question and ask again — don't guess or default.
2. **Check for contradictions.** If an answer looks inconsistent with an earlier one (e.g.,
   "Tier 3 — internal tool" but the free-text "Other" on scope mentions "handles cardholder
   data"), flag the contradiction back to the user in one sentence and ask them to confirm which
   is correct. Don't silently pick one.
3. **Only proceed** once every question has a valid, non-contradictory answer.
