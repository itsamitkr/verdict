# SOC 2 (Trust Services Criteria)

Version: 2017 Trust Services Criteria, with the 2022 revised points of focus · Last verified: 2026-08-01

Load only when the user asks for SOC 2 coverage. SOC 2 evaluates against the AICPA Trust
Services Criteria: **Security** (mandatory — the nine Common Criteria, CC1–CC9) plus whichever
optional categories apply — **Availability, Processing Integrity, Confidentiality, Privacy**.
Ask which optional categories are in scope; don't assume all four.

The Common Criteria overlap heavily with the generic bank and with `iso-27001.md` — see the
crosswalk below rather than re-deriving those findings. This pack's unique value is
**Processing Integrity** (genuinely not covered anywhere else in this skill) and a couple of
SOC 2-specific disclosure requirements that don't map onto a general security review.

Findings trace back to `SOC2-<category>-NN` ids.

## Category mapping (for report organization)

| Trust Services Category | Maps to bank category | In scope? |
|---|---|---|
| Security (CC1–CC9) | `security`, `operations` | Always — mandatory for every SOC 2 report |
| Availability | `reliability` | Only if the audit scope includes it — confirm |
| Processing Integrity | not covered by the bank — see checks below | Only if the audit scope includes it — confirm |
| Confidentiality | `data`, `security` | Only if the audit scope includes it — confirm |
| Privacy | `compliance` (`GOV-010`), plus check below | Only if the audit scope includes it — confirm |

## Processing Integrity checks not in the generic bank

Processing Integrity asks whether the system's processing is complete, valid, accurate, timely,
and authorized — a correctness guarantee, distinct from the security-framed input validation
already in the bank (`SEC-022`).

| ID | What to check | Signals of absence |
|---|---|---|
| SOC2-PI-01 | Reconciliation controls confirm processing completeness and accuracy for batch or pipeline work — record counts, checksums, or batch totals verified end-to-end, not just exception handling for individual failures. | No reconciliation step between input and output volumes, silent partial-batch failures, no alerting when a reconciliation check fails. |
| SOC2-PI-02 | Output is validated against defined completeness/accuracy criteria before being made available to downstream consumers or customers — distinct from validating input at the trust boundary. | No output validation gate, downstream consumers are the first to discover incomplete or malformed output, no defined acceptance criteria for "done." |

## Other SOC 2-specific checks

| ID | Category | What to check | Signals of absence |
|---|---|---|---|
| SOC2-P-01 | Privacy | The system's actual data collection, use, and retention behavior matches what's stated in the public-facing privacy notice — a disclosure-accuracy check, distinct from `GOV-010`'s consent-enforcement check. | No mapping from privacy notice claims to actual system behavior, data collected that the notice doesn't mention, retention longer than the notice states. |
| SOC2-CC9-01 | Security (CC9) | Subservice organizations (cloud providers, SaaS vendors this system depends on) are identified with a stated carve-out vs. inclusive treatment — i.e., the report is explicit about which controls are the vendor's responsibility and excluded from this system's own control set. This is an audit-report disclosure requirement, not just internal awareness (`GOV-004` covers whether the shared-responsibility boundary is understood; this checks whether it's *disclosed* in a form an auditor/customer can rely on). | No subservice organization list, no stated carve-out/inclusive method, vendor-managed controls silently assumed rather than documented. |

## Crosswalk — Common Criteria already covered

| Common Criteria | Focus | Existing bank / pack ID |
|---|---|---|
| CC1 — Control Environment | Roles, responsibilities, security culture | `ISO-ORG-01` (if `iso-27001.md` loaded), else `GOV-016` |
| CC2 — Communication and Information | Policies communicated internally/externally | `ISO-ORG-01`, `ISO-PPL-01` |
| CC3 — Risk Assessment | Risk identification and assessment process | `GOV-002`, `ISO-ORG-03` |
| CC4 — Monitoring Activities | Ongoing control monitoring, deficiency remediation | `GOV-003` |
| CC5 — Control Activities | Controls that mitigate identified risks | (satisfied by the review itself — the selected question set *is* the control activity evidence) |
| CC6 — Logical and Physical Access Controls | Access control, MFA, physical access | `SEC-001`, `SEC-003`, `ISO-PHY-01` |
| CC7 — System Operations | Detection, monitoring, incident response | `SEC-031`, `SEC-032`, `SEC-033` |
| CC8 — Change Management | Change control, deployment gates | `OPS-008`, `OPS-011`, `OPS-012` |
| CC9 — Risk Mitigation | Business disruption and vendor risk | `GOV-005`, plus `SOC2-CC9-01` above for the disclosure-specific angle |

## Notes for the reviewer

- **Confirm scope before evaluating.** Don't assume Availability, Processing Integrity,
  Confidentiality, or Privacy are in scope — ask which optional categories the SOC 2 engagement
  actually covers, per `references/scoping-questions.md`. Evaluating a category nobody asked for
  wastes the review's depth on the wrong things.
- SOC 2 is fundamentally about **evidence over an audit period**, not just point-in-time design —
  a control that exists today but has no operating history won't satisfy a Type II report. Note
  this distinction in Section 6 if the user is aiming for Type II: this review can assess design,
  not operating effectiveness over time.
- If `iso-27001.md` is also loaded, don't double-count CC1–CC4 findings against `ISO-ORG-*` —
  cite once, reference both frameworks.
