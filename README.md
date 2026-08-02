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
4. **Evaluate** — an evidence harvester greps the selected questions' signals across the target
   first, so verdicts start from real `file:line` candidates. Every `PASS` requires a citation.
   Absence of evidence is a `WARNING`, not a silent pass. Severity reflects blast radius, not
   fix effort.
5. **Report** — a structured markdown report with an executive summary, findings grouped by
   category, a remediation plan ordered by severity × effort, and an explicit "open questions"
   section — a review that claims zero unknowns is a review that wasn't honest about its scope.
   A machine-readable `verdict-<date>.json` is written alongside it, so the next run can diff
   against this one and report what regressed.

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
├── profiles.json                     # Named filter/standards/tier bundles for repeat engagement types
├── scripts/                          # Zero-dependency Node — nothing to install, ever
│   ├── select-questions.mjs          # Filters the bank; loads profiles and overlays
│   ├── harvest-evidence.mjs          # Greps the selected signals across the target → file:line leads
│   ├── validate-bank.mjs             # Validates the bank/overlays, and report JSON against schema + rubric
│   ├── diff-verdicts.mjs             # Re-review delta: resolved / regressed / new / not re-assessed
│   ├── export-findings.mjs           # WARNING/CRITICAL findings → Jira-CSV/CSV/JSON backlog items
│   ├── score.mjs                     # Severity-weighted compliance score, per category and overall
│   ├── export-exec.mjs               # Executive-summary HTML one-pager
│   └── *.test.mjs                    # node --test suites for each of the above
├── references/
│   ├── rubric.md                     # Verdict definitions, evidence bar, severity mapping, scoring
│   ├── report-template.md            # Required report structure
│   ├── verdict-findings.schema.json  # Schema for the machine-readable findings file
│   ├── scoping-questions.md          # Interactive question-file format (single- and multi-select)
│   ├── diagram-standards.md          # Mermaid/ASCII diagram rules + color-coded severity palette
│   └── onprem-signals.md             # Conceptual on-prem translation guidance (most is now inline per-question)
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

examples/           # Findings fixtures (valid pair to diff + a deliberately invalid one) and
                     # overlay-example.json, a sample org overlay pack
.github/workflows/  # CI: validate + test on every push; build and attach the zip on a tag
.mcp.json           # MCP servers for live doc verification (Claude Code only)
```

Every script resolves its paths relative to its own file, so none of them care what the
working directory is — the skill works identically from a repo checkout, `~/.claude/skills/`,
or `/mnt/skills/user/` on claude.ai.

## Question bank

| | |
|---|---|
| Total questions | 221 |
| Categories | security (42), reliability (34), operations (25), data (23), networking (22), cost (20), compliance (20), performance (18), integration (17) |
| Severity | critical (36), high (95), medium (90) |
| Layers | app, data, governance, network, compute, observability, cicd, identity, dr, edge |

Every question carries `id`, `category`, `cloud` (`aws`/`azure`/`gcp`/`onprem`/`any`), `layer`,
`tags`, `question`, `signals`, `severity`, and an optional `mappings`. Landing-zone-relevant
questions are tagged `landing-zone`; on-prem-specific questions use `cloud: ["onprem"]`.

`signals` is a **per-cloud map**, not a flat string — `{"aws": "...", "azure": "...", "gcp":
"...", "onprem": "...", "any": "..."}`, keys omitted where they don't apply. A question tagged
`cloud: ["any"]` (most of them — the concept applies everywhere) can still carry
provider-specific text under `aws`/`azure`/`gcp`/`onprem`, because the *evidence* for a
universal concept is rarely universal: "are IAM policies least-privilege" is one question, but
AWS policy JSON, Azure `Owner`/`Contributor` role assignments, and GCP `roles/editor` bindings
are three different things to grep for. `--cloud` filters which of those keys print, so it
narrows evidence, not just question selection.

`mappings` (optional) links a question to NIST 800-53 / ISO 27001 / SOC 2 / NIST CSF control
IDs, populated so far on the critical-severity questions where a defensible correspondence
exists — `select-questions.mjs --with-mappings` includes it in output. These are traceability
aids, not a substitute for loading the actual standards pack.

A question's `severity` is a **selection prior**, not a verdict. It says how bad this class of
gap usually is, and drives nothing but which questions get picked. The verdict comes from the
observed blast radius in the system under review, judged against its criticality tier — so a
`medium` question can produce a CRITICAL GAP and a `critical` one can PASS. See
[`references/rubric.md`](.claude/skills/verdict/references/rubric.md).

```bash
node .claude/skills/verdict/scripts/select-questions.mjs --stats
node .claude/skills/verdict/scripts/select-questions.mjs --list-tags
node .claude/skills/verdict/scripts/select-questions.mjs --cloud aws --category security --severity critical
node .claude/skills/verdict/scripts/select-questions.mjs --category security --min-severity high --exclude-tags landing-zone
```

`--min-severity critical|high` is a floor, not a cutoff — it keeps that severity and everything
more severe. Combined with `--limit`, the floor is applied first, so truncation only ever
trims within the floor and the note names which severities it dropped and how many.

## Profiles

Named bundles of filters, standards, and a criticality tier for engagement types you run
repeatedly — see [`profiles.json`](.claude/skills/verdict/profiles.json):

| Profile | What it fixes |
|---|---|
| `fedramp-high` | Critical+high severity, NIST 800-53, Tier 1 |
| `lz-review` | Landing-zone tag + platform layers, target type = landing zone |
| `tier1-app` | Full breadth, Tier 1, target type = application |
| `quick-security` | Security category, critical+high severity |

```bash
node .claude/skills/verdict/scripts/select-questions.mjs --profile quick-security
```

Explicit CLI flags override the profile's defaults for that flag; an unrecognised profile name
lists the available ones instead of guessing. In the skill itself, a profile pre-answers the
Step 0 scoping fields it covers — the model confirms only what's left open.

`npm run validate` checks `profiles.json` too — every filter value has to resolve against a
real category, cloud, layer, severity, or tag (bank or loaded overlay), so a typo'd profile
fails CI instead of silently selecting nothing at review time.

## Org overlays

Org-specific checks (mandatory tag sets, approved-region lists, naming conventions) don't
belong in the shared bank — they're not generally applicable. An overlay pack is a JSON file
using the identical question schema, id-prefixed distinctly from the bank's category prefixes
(`ORG-`, `OT-`, anything `validate-bank.mjs` doesn't recognise):

```bash
node .claude/skills/verdict/scripts/select-questions.mjs --overlay ./org-overlay.json --tags org-standard
node .claude/skills/verdict/scripts/validate-bank.mjs --overlay ./org-overlay.json
```

Drop a pack at `<target>/.verdict/overlays/*.json` and `--target <path>` auto-discovers it — no
explicit `--overlay` needed. See
[`examples/overlay-example.json`](examples/overlay-example.json) for the shape.

## Findings JSON and re-reviews

Every review writes `verdict-<date>.json` next to the markdown report, conforming to
[`verdict-findings.schema.json`](.claude/skills/verdict/references/verdict-findings.schema.json) —
one entry per assessed question including passes, because a file holding only failures can't be
diffed for regressions.

Point a later run at the earlier file and it reports what moved:

```bash
node .claude/skills/verdict/scripts/diff-verdicts.mjs \
  --baseline examples/verdict-2026-07-01.json \
  --current  examples/verdict-2026-08-01.json
```

```
Regressed: 1 · Worsened: 1 · New: 1 · Resolved: 1 · Not re-assessed: 1 · Unchanged: 1
```

Baseline findings that fell outside the new run's question set are reported as **not
re-assessed**, never as resolved. `examples/` holds the fixture pair used above.

## Evidence harvesting

Before evaluating, the skill greps every selected question's `signals` across the target and
gets back `question → file:line` candidates, so the model spends its context judging evidence
rather than hunting for it:

```bash
node .claude/skills/verdict/scripts/harvest-evidence.mjs --target ./infra --cloud aws --category security
```

It uses `ripgrep` when available and a pure-Node walk otherwise, honours `.gitignore` either
way, and skips `node_modules`, `.terraform`, lockfiles, and binaries. Output is grouped into
**candidate evidence**, **no signal found**, and **not greppable — assess by reading**; the
middle group is a prompt to look for the control another way, not an automatic gap.

## Backlog export, scoring, and executive export

Three optional outputs, all offered by the skill only when the user asks for them — none
generate unprompted:

```bash
# WARNING/CRITICAL findings → Jira-importable CSV (or plain CSV, or JSON)
node .claude/skills/verdict/scripts/export-findings.mjs --input verdict-2026-08-01.json --format jira-csv
node .claude/skills/verdict/scripts/export-findings.mjs --input verdict-2026-08-01.json --format csv --include-pass

# Weighted compliance score, per category and overall — never hand-computed
node .claude/skills/verdict/scripts/score.mjs --input verdict-2026-08-01.json

# Self-contained HTML one-pager for leadership — no scripts, no external requests, opens offline
node .claude/skills/verdict/scripts/export-exec.mjs --input verdict-2026-08-01.json --baseline verdict-2026-07-01.json
```

`export-findings.mjs` maps verdict to Jira priority (`CRITICAL GAP`→Highest, `WARNING`→Medium,
or High if the underlying question was `critical` severity), labels each item with its
category and any `mappings` control IDs, and only exports WARNING/CRITICAL by default
(`--include-pass` for a full audit trail).

`score.mjs` implements the severity-weighted formula in `references/rubric.md`'s scoring
appendix — a category with any open CRITICAL GAP is capped at 79% regardless of the weighted
result, and the score is a self-comparison over time, never a cross-system benchmark.

## Development

No dependencies — the skill has to run from an unzipped directory with nothing installed, so
there is nothing to `npm install`.

```bash
npm run validate           # schema + consistency check on questions.json
npm run validate:strict    # warnings (orphan/near-duplicate tags) become failures
npm test                   # node --test across every script
npm run check              # validate + fixtures + tests, what CI runs
npm run package            # build verdict.zip locally (requires `zip`)
```

`validate-bank.mjs` also checks report output: `--findings <file>` validates a findings JSON
against the schema *and* against the rubric's hard rules — a PASS with no evidence, a WARNING
with no reason or remediation, or a CRITICAL GAP on a non-critical question with no escalation
note all fail the check.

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

Each pack's header carries `Version: ... · Last verified: YYYY-MM-DD`. `npm run validate` warns
when a pack hasn't been re-verified in over a year — a stale header is a prompt to check the
framework hasn't revised before citing it in a finding, not something to act on by itself.

## Setup

### Claude Code

MCP servers for live documentation verification are configured in [`.mcp.json`](.mcp.json):

- `aws-knowledge` and `microsoft-learn` — official, auth-free remote MCP servers.
- `github` — requires a `GITHUB_PERSONAL_ACCESS_TOKEN` environment variable (not committed;
  set it in your own shell, never edit the token into `.mcp.json` directly).

Claude Code will prompt to approve the project's `.mcp.json` on first launch in this repo.

### claude.ai (web)

Download `verdict.zip` from the [latest release](../../releases/latest) and upload it via
**Settings → Capabilities → Skills → Upload** (requires code execution enabled). The zip is
built by CI from a tagged commit rather than committed to the repo, so it can't drift from
source. MCP servers don't travel with a skill zip — add `aws-knowledge` and `microsoft-learn`
separately as custom connectors (**Settings → Connectors**) if you want live-doc verification
there too.

To build it yourself from a working tree, `npm run package` (needs `zip`), or on Windows —
plain `Compress-Archive` won't work here, since it writes backslash path separators and
doesn't nest the contents under a `verdict/` root folder, both of which claude.ai's uploader
rejects:

```powershell
$src = "$PWD\.claude\skills\verdict"
$dest = "$PWD\verdict.zip"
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
- **Grep is a lead, not a verdict.** The harvester finds candidate evidence; a human-readable
  citation still has to be read in context before it becomes a `PASS`.
- **The severity that matters is the one you observe.** A question's tagged severity only
  decides whether it gets asked.
