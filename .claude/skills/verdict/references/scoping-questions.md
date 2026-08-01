# Scoping & confirmation questions

How Step 0 (scoping) and Step 3 (high-stakes ambiguity) turn open unknowns into a short,
structured exchange instead of an assumption. This review is interactive by design: confirm,
don't guess, whenever the answer changes a severity call or the boundary of what gets reviewed.

Two independent decisions go into this: how many questions to batch together (volume), and
where that batch gets delivered (environment). Get both right — batching everything into a file
the user can't easily open is no better than firing questions one at a time.

## Batching: one question vs. many

- **One unresolved item** — ask inline as part of normal chat flow. A single question doesn't
  need batching ceremony.
- **Two or more unresolved items** — batch them into one structured exchange instead of firing
  them one at a time in chat, which is worse UX regardless of environment.

## Delivery: file vs. inline chat

Once you know you're batching, decide *how* to deliver the batch:

- **Claude Code, or any environment where the user is directly editing files as part of this
  session (IDE integrations)** — write a question file (format below). The user already has an
  editor open; a file is a durable artifact they can return to, and editing `[ ]` → `[x]` is a
  familiar motion there.
- **claude.ai (web), or any chat-only surface with no direct file-editing access** — ask inline:
  put every question in one chat message and have the user reply in their next message. Do
  **not** write a file the user has to download, edit locally, and re-upload — that's pure
  friction with no interactivity gain, since the checkboxes were never actually clickable to
  begin with; the user is hand-editing plain text either way, so there's no UX lost by keeping
  it in the chat.
- **If you can't tell which situation you're in**, default to inline chat — it's never wrong,
  only occasionally less convenient than a file would have been.

The question content and format (single-select, multi-select) is identical either way — only
the delivery and the "how to answer" instructions to the user change. The examples below use
the file form; for inline chat, paste the same block directly into your message instead of
writing it to disk.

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
Which standards packs should this review apply? Not sure which ones you need? Each option
below says who it's for — check all that apply, then confirm.

- [x] A) AWS Well-Architected — pick if this runs on AWS and you want it checked against AWS's
      own reliability/security/cost/performance/ops best practices. _Detected `provider "aws"`
      in the target._
- [ ] B) GCP Well-Architected — pick if this runs on Google Cloud; same idea, GCP's pillars.
- [ ] C) Azure WAF — pick if this runs on Azure; same idea, Microsoft's pillars.
- [ ] D) OWASP Top 10 — pick if this is a public-facing web app or API and you want a focused
      appsec pass (injection, broken auth, XSS, SSRF, and similar).
- [ ] E) TOGAF ADM — pick if you need enterprise-architecture governance/process maturity
      assessed (principles, decision authority) alongside the system itself — typically only
      relevant if an EA review board is involved.
- [ ] F) ISO 27001 — pick if your org is certified, or pursuing certification, and needs its
      ISMS governance controls checked (organizational/people/physical — broader than just
      the tech stack).
- [ ] G) NIST CSF 2.0 — pick for a high-level cybersecurity risk-management view (Govern,
      Identify, Protect, Detect, Respond, Recover). **The right default if someone just says
      "check against NIST" without specifying which one.**
- [ ] H) NIST 800-53 — pick only if you need federal/FedRAMP-depth, prescriptive control
      coverage (e.g. pursuing an ATO) — deeper and narrower than CSF, not a general substitute
      for it.
- [ ] I) SOC 2 — pick if you're a SaaS vendor preparing for, or maintaining, a SOC 2 audit
      report. _You'll be asked next which Trust Services Criteria (Availability, Processing
      Integrity, Confidentiality, Privacy) are actually in scope — SOC 2 always includes
      Security, the others are optional._
- [ ] J) None — bank questions only. Pick this if none of the above apply, or you're not sure
      and want the general architecture review first.
- [ ] K) Other (describe below)

Other detail:
```

Rules:

- **Every option needs a plain-language "pick this if…" reason**, not just a name — assume the
  user doesn't know the difference between NIST CSF and NIST 800-53, or ISO 27001 and SOC 2,
  and write the option so they don't have to. This matters most for the compliance packs
  (D–I above); cloud-pillar packs (A–C) are more self-explanatory but keep the one-liner anyway
  for consistency.
- **Pre-check based on evidence, not guesswork.** Cloud-specific packs (AWS/GCP/Azure WAF) get
  pre-checked only when Step 0's grep actually found that provider in the target. Compliance
  packs (OWASP/TOGAF/ISO/NIST/SOC 2) get pre-checked only when the target's own docs/README
  explicitly name them — never inferred from the tech stack alone, since "we need SOC 2" is a
  business decision, not a technical signal. Note *why* next to each pre-checked box, like the
  AWS example above, so the user can verify the reasoning instead of just trusting a checkmark.
- **"None" is its own checkbox**, not the absence of any checks — a deliberate "bank questions
  only" decision should look different from a user who forgot to answer, and its description
  should say it's a valid choice for someone who's unsure, not just a fallback.
- In a file, the user edits the boxes directly (`[ ]` → `[x]`) — the natural editing motion for
  "select all that apply" in a plain-text file. In chat, the user can either reply with letters
  (e.g. "A, D, G") or paste the block back with boxes ticked — either is fine, see Validating
  answers below.

## Step 0 — scoping questions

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

**If delivering as a file** — write to `<target>/verdict-scope-questions.md` and tell the user:

> "I've created `verdict-scope-questions.md` with N questions to confirm scope
> before I start. For single-choice questions, fill in the letter after `[Answer]:`; for the
> standards question, check every box that applies. I've pre-checked what I could tell from the
> target — adjust as needed. If none fit, use the last option and describe it. Let me know when
> you're done."

Wait for confirmation ("done", "finished", or similar), then read the file and extract answers.

**If delivering inline (claude.ai / chat-only)** — put the same questions directly in your
chat message and say:

> "I have N questions to confirm scope before I start — no file needed, just reply inline.
> For single-choice questions, give the letter (e.g. "1: A"); for the standards question, list
> every letter that applies (e.g. "2: A, D, G") or say "none". I've noted my best guess below
> where I could infer one — correct anything that's wrong."

Wait for the user's reply in their next message, then extract answers from it the same way
you would from a file.

## Step 3 — confirmation round (high-stakes unknowns only)

After the main evaluation pass, if any **critical or high** severity question couldn't be
resolved from the provided scope, batch those into one confirmation round rather than silently
writing `WARNING — not observable` for each. Example: "Is data at rest encrypted with a
customer-managed key?" when no KMS config is visible — the control might live in a platform
layer you weren't given, and the user can often answer in one line. Deliver it as a file
(`<target>/verdict-confirm-questions.md`) or inline, per the same environment rule as Step 0.

Don't do this for medium/low-severity gaps — write the verdict with a one-clause reason (per
`rubric.md`) and keep moving. Batching every minor unknown into a confirmation round turns the
review into an interrogation and defeats the point of the exercise.

## Validating answers

Before proceeding past either a question file or an inline reply:

1. **Every `[Answer]:` tag (or, inline, every question) must be answered, and every multi-select
   question must have at least one option chosen** (including `None`, if that's the honest
   answer). If either is missing, point out which question and ask again — don't guess or
   default.
2. **Check for contradictions.** If an answer looks inconsistent with an earlier one (e.g.,
   "Tier 3 — internal tool" but the free-text "Other" on scope mentions "handles cardholder
   data"), flag the contradiction back to the user in one sentence and ask them to confirm which
   is correct. Don't silently pick one.
3. **Only proceed** once every question has a valid, non-contradictory answer.
