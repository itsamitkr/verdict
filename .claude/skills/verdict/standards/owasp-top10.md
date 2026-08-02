# OWASP Top 10:2025

Version: OWASP Top 10:2025 · Last verified: 2026-08-01

Load only when the user asks for OWASP / appsec / web risk coverage. Merge these checks into
Step 3 alongside the selected `questions.json` entries. Findings trace back to the category ID
(e.g. `A01:2025`), not a `SEC-xxx` id — keep them visually distinct in the report.

Apply the same verdict scale and evidence bar as `references/rubric.md`. A PASS still needs a
file:line or config citation; "the framework probably handles this" is not evidence.

| ID | Category | What to check | Signals |
|---|---|---|---|
| A01:2025 | Broken Access Control | Every state-changing endpoint enforces server-side authorization scoped to the authenticated principal, not just route-level auth. | IDOR-shaped handlers (`/orders/:id` with no ownership check), missing RBAC/ABAC middleware, admin routes reachable by role escalation via mutable client claims. |
| A02:2025 | Security Misconfiguration | Default credentials, verbose error/stack traces, permissive CORS, unnecessary services/ports exposed, security headers absent. | `Access-Control-Allow-Origin: *` with credentials, debug mode enabled in prod config, default admin passwords, directory listing on, missing CSP/HSTS/X-Frame-Options. |
| A03:2025 | Software Supply Chain Failures | Dependency provenance, pinning, and build-pipeline integrity — not just "is there a scanner." | Unpinned transitive deps, no lockfile committed, CI pulling from unverified registries/mirrors, no SBOM, no signature/attestation check at deploy, compromised/typosquat package risk unaddressed. |
| A04:2025 | Cryptographic Failures | Sensitive data encrypted in transit and at rest with current algorithms; no home-rolled crypto. | MD5/SHA1 for passwords, ECB mode, hardcoded keys/IVs, TLS <1.2, secrets in plaintext config, missing encryption on PII at rest. |
| A05:2025 | Injection | Parameterized queries/commands everywhere user input reaches an interpreter (SQL, NoSQL, OS command, LDAP, template). | String concatenation into queries, `eval`/`exec` on user input, ORM raw-query escapes without sanitization, unsandboxed template rendering. |
| A06:2025 | Insecure Design | Threat modeling happened before build; security requirements are traceable, not bolted on. | No STRIDE/abuse-case doc, business logic that trusts client-side enforcement (price/quantity checks only in JS), missing rate limits on sensitive flows (password reset, MFA). |
| A07:2025 | Identification and Authentication Failures | Credential handling, session management, and MFA meet current guidance. | No account lockout/backoff on login, session IDs in URLs, session fixation possible, weak password policy, MFA absent on privileged accounts. |
| A08:2025 | Software and Data Integrity Failures | Deserialization, CI/CD, and auto-update paths verify integrity before trusting data or code. | Insecure deserialization of untrusted input, unsigned auto-updates, CI/CD with unrestricted write access to prod artifacts, missing integrity checks on webhooks. |
| A09:2025 | Security Logging and Monitoring Failures | Security-relevant events are logged, retained, and actually alerted on. | Login failures/privilege changes not logged, logs excluded from SIEM ingestion, no alert on repeated auth failures, PII/secrets leaking into logs. |
| A10:2025 | Mishandling of Exceptional Conditions | Error paths fail closed, don't leak internals, and are exercised — not just the happy path. | Fail-open on auth-check exceptions, stack traces returned to clients, unhandled exceptions bypassing authorization middleware, resource cleanup skipped on error paths (leaked locks/connections). |

## Notes for the reviewer

- These categories overlap with `SEC-xxx` questions in the bank (e.g. A05 overlaps SEC-022/SEC-023).
  Don't double-count the same evidence as two findings — cite once, reference the other ID.
- A10 and A03 are the two categories most likely to be invisible in IaC alone; check CI/CD config
  and application error-handling code, not just Terraform.
