# On-prem / hybrid signal translation

Load when the target's hosting model is **on-prem** or **hybrid** (confirmed via
`references/scoping-questions.md`, never assumed). Most of `questions.json`'s `any`-cloud
questions are conceptually portable — "is data replicated with automated failover," "are backups
verified" — but their `signals` field is often written in cloud/Terraform vocabulary. Grepping
for `availability_zones` in a VMware or bare-metal environment finds nothing, not because the
control is absent, but because the question wasn't written for that evidence shape.

Use this table to translate. Don't skip a question just because its literal signal text doesn't
match on-prem artifacts — check for the equivalent instead.

## Translation table

| Cloud concept (as written in `signals`) | On-prem / hybrid equivalent to look for |
|---|---|
| Availability Zone | Physical site, rack, or fault domain; VMware cluster spanning racks/power feeds |
| Managed service default (RDS Multi-AZ, managed K8s) | Self-hosted equivalent's HA configuration (DB cluster/replica set, hypervisor HA) |
| Auto Scaling Group / HPA | VM template pool with defined headroom, or explicit statement that capacity is fixed |
| NAT Gateway / Internet Gateway | Perimeter firewall, proxy, or DMZ egress path |
| Security Group / NSG | VLAN ACL, physical firewall rule set, or switch port ACL |
| KMS / Key Vault | On-prem HSM, self-hosted key management, or documented absence of one |
| IAM role / managed identity | Active Directory / LDAP service account, certificate-based auth |
| CloudTrail / Activity Log | Syslog to a SIEM, Windows Event Forwarding, appliance audit log export |
| S3 / Blob public access | Network share (SMB/NFS) permissions, exposed FTP/web root |
| VPC endpoint / Private Link | Internal-only DNS + routing with no path via the perimeter firewall |
| Terraform state backend (S3 + DynamoDB lock) | Any remote, locked, versioned state backend — Terraform Enterprise, Consul, a self-hosted equivalent |
| Backup vault lock / cross-account copy | Offsite tape rotation, WORM storage, air-gapped or logically-isolated backup target |
| ExpressRoute / Direct Connect single circuit | Single WAN/MPLS/SD-WAN circuit with no secondary path |

## What stays genuinely cloud-only

Some questions are correctly cloud-scoped and have no on-prem equivalent worth forcing — mark
these `⚪ N/A` with the one-clause reason, don't stretch the translation table to cover them:
serverless cold-start (`PER-006`), spot/preemptible interruption handling (`REL-029`,
`COST-011`), CDN edge caching (`NET-009`), cloud cost-allocation tagging enforcement
mechanisms specific to a provider (though the underlying idea — "can spend be attributed to a
team" — still applies; only the enforcement mechanism doesn't).

## Questions with no on-prem equivalent in the generic bank

These concepts have no cloud-flavored analogue at all — they're the reason `REL-033`, `REL-034`,
`NET-022`, and `SEC-043` exist as dedicated on-prem questions rather than translations:
hypervisor-level HA, facility power/cooling redundancy, physical network appliance redundancy,
and firmware/hypervisor patch cadence. Always include these (via `--cloud onprem` or
`--tags onprem`) when the hosting model is on-prem or hybrid — they won't surface from cloud
filters alone.

## Evidence bar stays the same

Translating a signal doesn't lower the bar in `rubric.md` — a PASS still needs a citation (a
config file, a runbook excerpt, a named HA cluster), not an assumption that "on-prem is probably
fine." If the on-prem equivalent isn't observable from what you were given (common — a lot of
on-prem HA/facility config lives outside any repo), that's `WARNING — not observable in provided
scope`, same as any other unverifiable control.
