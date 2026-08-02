# On-prem / hybrid signal translation

Load when the target's hosting model is **on-prem** or **hybrid** (confirmed via
`references/scoping-questions.md`, never assumed).

Most concepts in `questions.json` are portable across hosting models — "is data replicated
with automated failover," "are backups verified" — and for the questions where that concept's
evidence shape differs meaningfully by provider, the bank now carries an **`onprem` key
directly in the question's `signals` map**: `REL-001`, `REL-002`, `REL-004`, `REL-012`,
`REL-014`, `NET-005`, `NET-006`, `SEC-005`, `SEC-011`, `SEC-013`, `SEC-017`, `SEC-018`,
`SEC-021`, `SEC-031`, `SEC-035`, `SEC-038`, `OPS-009`, `GOV-008` — plus the four questions that
are on-prem-only outright (`REL-033`, `REL-034`, `NET-022`, `SEC-043`). These print
automatically when you select with `--cloud onprem`; no separate lookup needed for them.

This file is for everything else: the conceptual grounding for translating a question whose
`signals` map has no `onprem` key, and for judgment calls the bank's fixed text can't cover.
Don't default to `N/A` just because a literal signal string doesn't match an on-prem artifact —
check for the equivalent instead.

## Core translations

The recurring cloud-concept → on-prem-equivalent mappings, for questions not already covered
by a dedicated `onprem` signal key:

| Cloud concept | On-prem / hybrid equivalent to look for |
|---|---|
| Availability Zone | Physical site, rack, or fault domain; hypervisor cluster spanning racks/power feeds |
| Managed service default (RDS Multi-AZ, managed K8s) | Self-hosted equivalent's HA configuration (DB cluster/replica set, hypervisor HA) |
| Auto Scaling Group / HPA | VM template pool with defined headroom, or an explicit statement that capacity is fixed |
| Security Group / NSG | VLAN ACL, physical firewall rule set, or switch port ACL |
| S3 / Blob / GCS public access | Network share (SMB/NFS) permissions, exposed FTP/web root |
| CloudTrail / Activity Log | Syslog to a SIEM, Windows Event Forwarding, appliance audit log export |
| Backup vault lock / cross-account copy | Offsite tape rotation, WORM storage, air-gapped or logically-isolated backup target |

## What stays genuinely cloud-only

Some questions are correctly cloud-scoped and have no on-prem equivalent worth forcing — mark
these `⚪ N/A` with the one-clause reason, don't stretch a translation to cover them:
serverless cold-start (`PER-006`), spot/preemptible interruption handling (`REL-029`,
`COST-011`), CDN edge caching (`NET-009`), cloud cost-allocation tagging enforcement
mechanisms specific to a provider (though the underlying idea — "can spend be attributed to a
team" — still applies; only the enforcement mechanism doesn't).

## Questions with no on-prem equivalent in the generic bank

These concepts have no cloud-flavored analogue at all — they're the reason `REL-033`, `REL-034`,
`NET-022`, and `SEC-043` exist as dedicated on-prem-only questions rather than translations:
hypervisor-level HA, facility power/cooling redundancy, physical network appliance redundancy,
and firmware/hypervisor patch cadence. Always include these (via `--cloud onprem` or
`--tags onprem`) when the hosting model is on-prem or hybrid — they won't surface from a cloud
filter alone.

## Evidence bar stays the same

Translating a signal doesn't lower the bar in `rubric.md` — a PASS still needs a citation (a
config file, a runbook excerpt, a named HA cluster), not an assumption that "on-prem is probably
fine." If the on-prem equivalent isn't observable from what you were given (common — a lot of
on-prem HA/facility config lives outside any repo), that's `WARNING — not observable in provided
scope`, same as any other unverifiable control.
