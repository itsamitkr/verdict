# Verdict

A Claude Code / claude.ai Skill that runs a structured enterprise architecture review over
specs, IaC (Terraform/Bicep/CloudFormation/CDK), diagrams, or a repo directory — and scores every
finding as `PASS` / `WARNING` / `CRITICAL GAP` against a 221-question bank, with evidence
citations required for every pass.

It covers landing-zone/platform reviews and application reviews, across cloud, hybrid, and
on-premises hosting, with nine optional standards packs layered on top.

## What it does

```mermaid
%%{init: {'flowchart': {'curve': 'linear'}}}%%
flowchart LR
    Target[Target: spec, IaC, or repo] --> Scope{"1. Scope"}
    Scope -->|2+ unknowns| ScopeFile[Scoping questions: file or inline]
    ScopeFile --> Scope
    Scope --> Select["2. Select<br/>30-60 questions from the 221-question bank"]
    Select --> Verify["3. Verify<br/>live docs via MCP or WebSearch"]
    Verify --> Evaluate{"4. Evaluate<br/>assign PASS / WARNING / CRITICAL GAP / N-A"}
    Evaluate -->|critical/high unresolved| ConfirmFile[Confirmation round]
    ConfirmFile --> Evaluate
    Evaluate --> Report["5. Report<br/>findings, remediation plan, open questions"]

    classDef step fill:#E6F1FB,stroke:#185FA5,color:#042C53;
    classDef gate fill:#FAEEDA,stroke:#854F0B,color:#412402;
    classDef loop fill:#FCEBEB,stroke:#A32D2D,color:#501313,stroke-dasharray:3 3;
    class Target,Select,Verify,Report step;
    class Scope,Evaluate gate;
    class ScopeFile,ConfirmFile loop;
```

1. **Scope** — confirms target, target type (landing zone vs. application), hosting model
   (cloud/hybrid/on-prem), criticality tier, and which standards apply. Interactive by design:
   ambiguous or high-stakes unknowns get confirmed with the user, never assumed.
2. **Select** — filters the question bank down to a relevant 30–60 questions via a Node script,
   instead of dumping all 221 into context.
3. **Verify** — checks service limits, defaults, and best practices against live docs (AWS
   Knowledge, Microsoft Learn MCP servers, or web search) rather than answering from memory.
4. **Evaluate** — every `PASS` requires a file:line citation. Absence of evidence is a `WARNING`,
   not a silent pass. Severity reflects blast radius, not fix effort.
5. **Report** — a structured markdown report with an executive summary, findings grouped by
   category, a remediation plan ordered by severity × effort, and an explicit "open questions"
   section — a review that claims zero unknowns is a review that wasn't honest about its scope.

See [`.claude/skills/verdict/SKILL.md`](.claude/skills/verdict/SKILL.md)
for the full pipeline.

### Target types

Point it at a **Landing Zone/Platform** (shared account, network, and identity foundation with
no application workload) or an **Application/Workload** — a normal code repo, cloned locally,
qualifies. For a repo it reads IaC modules, CI/CD definitions, network/identity config,
data-store definitions, and README/ADRs, and draws from **55 app-layer questions** in the
bank covering things like secret storage, input validation at trust boundaries, server-side
object-level authorization, token validation, and dependency/CVE scanning — not just
infrastructure.

It's not a SAST tool or a line-by-line code review: it greps for signals and evaluates against
the question bank with a `file:line` citation required for every pass, at the
architecture/security-posture level — not exhaustive business-logic correctness.

## Repo structure

```
.claude/skills/verdict/
├── SKILL.md                          # Pipeline instructions Claude follows
├── questions.json                    # 221-question bank, tagged by category/layer/cloud/severity
├── scripts/
│   └── select-questions.mjs          # Filters the bank so only relevant questions enter context
├── references/
│   ├── rubric.md                     # Verdict definitions and evidence bar
│   ├── report-template.md            # Required report structure
│   ├── scoping-questions.md          # Interactive question-file format (single- and multi-select)
│   ├── diagram-standards.md          # Mermaid/ASCII diagram rules + color-coded severity palette
│   └── onprem-signals.md             # Cloud → on-prem signal translation table
└── standards/                        # Opt-in standards packs, loaded only when requested
    ├── owasp-top10.md                # OWASP Top 10:2025
    ├── togaf-adm.md                  # TOGAF ADM phases
    ├── aws-well-architected.md
    ├── azure-waf.md
    ├── gcp-well-architected.md
    ├── iso-27001.md                  # ISO/IEC 27001:2022
    ├── nist-csf.md                   # NIST CSF 2.0
    ├── nist-800-53.md                # NIST SP 800-53 Rev 5 (representative subset)
    └── soc2.md                       # SOC 2 / Trust Services Criteria

.mcp.json          # MCP servers for live doc verification (Claude Code only)
package/            # Build output — packaged skill zip for claude.ai upload
```

## Question bank

| | |
|---|---|
| Total questions | 221 |
| Categories | security (42), reliability (34), operations (25), data (23), networking (22), cost (20), compliance (20), performance (18), integration (17) |
| Severity | critical (36), high (95), medium (90) |
| Layers | app, data, governance, network, compute, observability, cicd, identity, dr, edge |

Every question carries `id`, `category`, `cloud` (`aws`/`azure`/`gcp`/`onprem`/`any`), `layer`,
`tags`, `question`, `signals` (what to grep for), and `severity`. Landing-zone-relevant questions
are tagged `landing-zone`; on-prem-specific questions use `cloud: ["onprem"]`.

```bash
node .claude/skills/verdict/scripts/select-questions.mjs --stats
node .claude/skills/verdict/scripts/select-questions.mjs --list-tags
node .claude/skills/verdict/scripts/select-questions.mjs --cloud aws --category security --severity critical
```

## Standards packs

Loaded only when requested — each cross-references the base question bank instead of duplicating
it, and adds only the checks the bank doesn't already cover.

| Pack | Covers |
|---|---|
| OWASP Top 10:2025 | Web/appsec risk |
| TOGAF ADM | EA governance and process completeness |
| AWS / GCP / Azure Well-Architected | Cloud-provider pillar reviews |
| ISO/IEC 27001:2022 | ISMS governance (Organizational/People/Physical controls) |
| NIST CSF 2.0 | High-level cybersecurity risk function review |
| NIST SP 800-53 Rev 5 | Federal/FedRAMP control-catalog depth (representative subset) |
| SOC 2 (Trust Services Criteria) | Processing Integrity + audit-report disclosure requirements |

## Setup

### Claude Code

MCP servers for live documentation verification are configured in [`.mcp.json`](.mcp.json):

- `aws-knowledge` and `microsoft-learn` — official, auth-free remote MCP servers.
- `github` — requires a `GITHUB_PERSONAL_ACCESS_TOKEN` environment variable (not committed;
  set it in your own shell, never edit the token into `.mcp.json` directly).

Claude Code will prompt to approve the project's `.mcp.json` on first launch in this repo.

### claude.ai (web)

Upload [`package/verdict.zip`](package/verdict.zip) via **Settings →
Capabilities → Skills → Upload** (requires code execution enabled). MCP servers don't travel
with a skill zip — add `aws-knowledge` and `microsoft-learn` separately as custom connectors
(**Settings → Connectors**) if you want live-doc verification there too.

To rebuild the zip after editing the skill — plain `Compress-Archive` won't work here, since it
writes backslash path separators on Windows and doesn't nest the contents under a
`verdict/` root folder, both of which claude.ai's uploader rejects:

```powershell
$src = "$PWD\.claude\skills\verdict"
$dest = "$PWD\package\verdict.zip"
$sep = [System.IO.Path]::DirectorySeparatorChar

if (Test-Path $dest) { Remove-Item -LiteralPath $dest -Force }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$zip = [System.IO.Compression.ZipFile]::Open($dest, [System.IO.Compression.ZipArchiveMode]::Create)
Get-ChildItem -Path $src -Recurse -File | ForEach-Object {
    $relParts = $_.FullName.Substring($src.Length + 1).Split($sep)
    $entryName = "verdict/" + ($relParts -join "/")
    $entry = $zip.CreateEntry($entryName, [System.IO.Compression.CompressionLevel]::Optimal)
    $entryStream = $entry.Open()
    $fileStream = [System.IO.File]::OpenRead($_.FullName)
    $fileStream.CopyTo($entryStream)
    $fileStream.Close()
    $entryStream.Close()
}
$zip.Dispose()
```

### Other Agent Skills-compatible tools

`SKILL.md` is Anthropic's open Agent Skills format (published December 2025), and it's since
been adopted broadly — OpenAI Codex CLI and ChatGPT, Cursor, Google's Gemini CLI, JetBrains
Junie, AWS Kiro, and Block Goose all load skills from a plain `SKILL.md` + supporting-files
directory, the same shape as `.claude/skills/verdict/`.

There's no build step to reuse it: clone this repo (or copy `.claude/skills/verdict/`) into
whichever directory that tool reads skills from. That location varies by tool and changes as
they iterate on it, so check the tool's own docs for its current skills path rather than
assuming `.claude/skills/` is universal. MCP servers (`.mcp.json`) are a separate,
tool-specific wiring step wherever you install it — see that tool's MCP/connector docs.

## Usage

```
Run an architecture review on <path>.
Run an architecture review on <path>, include OWASP and ISO 27001.
Review this landing zone against AWS Well-Architected.
```

The skill will confirm scope (target type, hosting model, criticality, standards) before
starting, rather than assuming any of it — as a question file in Claude Code, or inline chat
questions on claude.ai and other chat-only surfaces.

## Design notes

- **Evidence over assertion.** A `PASS` without a `file:line` citation is downgraded to
  `WARNING (unverified)` — this is the single most common way architecture reviews go soft.
- **Confirm, don't assume.** Criticality tier, standards packs, target type, and hosting model
  are always confirmed with the user, never inferred silently — see
  [`references/scoping-questions.md`](.claude/skills/verdict/references/scoping-questions.md).
- **No inference from absence.** A control missing from the provided IaC may live in a platform
  layer outside the review's scope — that's `WARNING — not observable`, not a finding.
- **Standards packs cross-reference, not duplicate.** Each pack maps its overlapping controls
  back to existing bank IDs and only adds checks that are genuinely new.

Note: `package/verdict.zip` is a build artifact committed for convenience — rebuild it with the
script above after editing anything under `.claude/skills/verdict/` so it doesn't go stale.
