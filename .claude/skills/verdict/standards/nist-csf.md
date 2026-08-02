# NIST Cybersecurity Framework 2.0

Version: NIST CSF 2.0 · Last verified: 2026-08-01

Load when the user asks for "NIST" without specifying a control catalog, or explicitly for
CSF 2.0. This is the high-level companion to the deep control catalog in `nist-800-53.md` — use
this pack for general enterprise reviews, and the 800-53 pack only when the review needs
federal/FedRAMP-grade control-catalog depth.

CSF 2.0 has six functions: **GOVERN, IDENTIFY, PROTECT, DETECT, RESPOND, RECOVER**. GOVERN is new
in 2.0 and wraps the other five — it's also the function with the least overlap against
`questions.json`, so most of this pack's unique checks live there.

Findings trace back to `CSF-<function-abbrev>-NN` ids.

## Function mapping (for report organization)

| Function | Maps to bank category |
|---|---|
| GOVERN | mostly not covered — see checks below |
| IDENTIFY | `compliance` (`GOV-*`), asset-inventory adjacent to `ISO-ORG-02` if that pack is also loaded |
| PROTECT | `security` (`SEC-*`) |
| DETECT | `SEC-031`, `SEC-032`, `OPS-*` (observability) |
| RESPOND | `SEC-033` plus the checks below |
| RECOVER | `REL-002`, `REL-003`, `REL-004`, `GOV-008` |

## GOVERN-function checks not in the generic bank

| ID | What to check | Signals of absence |
|---|---|---|
| CSF-GV-01 | Cybersecurity risk is tracked as an enterprise risk with executive/board-level visibility and a named risk owner at leadership level — not owned solely by the engineering team. | No risk register entry above team level, no executive sponsor named, cybersecurity risk discussed only in engineering forums. |
| CSF-GV-02 | Roles and responsibilities for cybersecurity decisions are documented across the organization (who accepts risk, who can override a finding), not just within the platform team. | No RACI for security decisions, unclear who has authority to accept a CRITICAL finding as residual risk. |
| CSF-GV-03 | Third-party/supply-chain cybersecurity risk is integrated into the same risk management process as internal risk, not handled as a separate, lighter-weight process. | Vendor risk assessed once at onboarding with no ongoing integration into the risk register (relates to `GOV-005`, which covers whether the assessment happens at all — this checks whether it's actually *integrated*, not siloed). |

## Sharpened checks in RESPOND / IDENTIFY

| ID | What to check | Signals of absence |
|---|---|---|
| CSF-RS-01 | The incident response plan (`SEC-033` covers whether one exists) is actually tested — tabletop or live — at least annually, with lessons captured and fed back into the plan. | No test record, plan exists but has never been exercised, no post-exercise update to the plan. |
| CSF-ID-01 | An asset inventory (systems, data, suppliers) feeds the risk assessment for this system, current as of this review — not a stale inventory from a prior audit cycle. | No inventory reference, inventory doesn't include this system, last updated before this system's last major change. |

## Notes for the reviewer

- PROTECT, DETECT, and RECOVER are almost entirely satisfied by the existing bank — don't
  re-derive findings there under a `CSF-` id, just cite the bank ID and note the function it maps
  to in the report.
- If `iso-27001.md` is also loaded, `CSF-ID-01` and `ISO-ORG-02` describe the same underlying
  asset-inventory control from two frameworks — cite once, reference both.
- GOVERN findings are usually process/organizational, not something visible in code — expect more
  `WARNING — not observable in provided scope` verdicts here, same caveat as the ISO pack.
