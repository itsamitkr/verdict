# Diagram standards

Diagrams are **optional** in a review report — include one only when it clarifies scope or
where findings sit (a topology sketch, a trust boundary, a component map with criticals
annotated). A wrong or unrenderable diagram is worse than no diagram — validate before writing.

## Choosing a format

- **Mermaid** — preferred when the target viewer renders it (Claude Code / claude.ai artifacts,
  GitHub-flavoured markdown). Use for topology, sequence, or trust-boundary diagrams.
- **ASCII** — always include as a fallback alongside Mermaid, since the report is a plain `.md`
  file that may be opened in a viewer without Mermaid support. For very simple diagrams, ASCII
  alone is fine and a Mermaid duplicate isn't worth it.

## Mermaid validation

Before writing any Mermaid block to the report:

1. **Node IDs**: alphanumeric and underscore only — no spaces, no special characters.
2. **Escape labels**: `"` → `\"`, `'` → `\'`.
3. **Valid syntax**: every edge references a declared node; no dangling connections.
4. **Always pair with a text/ASCII fallback** — never ship a Mermaid block alone.

If validation fails, don't ship a broken diagram — drop to the text/ASCII fallback only and say
so in the report ("diagram simplified to text due to rendering constraints").

## Color coding (standard class palette)

Use this `classDef` palette for every Mermaid diagram so severity and node type read
consistently across reports. Define it once at the top of the diagram, then assign each node to
a class with `class` statements — don't invent new colors per report.

```
classDef region fill:#E6F1FB,stroke:#185FA5,color:#042C53;
classDef stack fill:#E1F5EE,stroke:#0F6E56,color:#04342C;
classDef iam fill:#EEEDFE,stroke:#534AB7,color:#26215C;
classDef sec fill:#FAEEDA,stroke:#854F0B,color:#412402;
classDef data fill:#F1EFE8,stroke:#5F5E5A,color:#2C2C2A;
classDef control fill:#EAF3DE,stroke:#3B6D11,color:#173404,stroke-width:2px;
classDef agent fill:#FAECE7,stroke:#993C1D,color:#4A1B0C;
classDef risk fill:#FCEBEB,stroke:#A32D2D,color:#501313,stroke-width:2px;
classDef excluded fill:#FCEBEB,stroke:#A32D2D,color:#501313,stroke-width:2px,stroke-dasharray:5 4;
```

### What each class means

| Class | Use for |
|---|---|
| `region` | Geographic/account/VPC boundary — the outermost grouping |
| `stack` | General infrastructure/compute (services, servers, containers) |
| `iam` | Identity and access components (roles, users, IdPs, auth flows) |
| `sec` | Security controls (WAF, firewall, KMS, secrets store) |
| `data` | Data stores (databases, object storage, caches, logs) |
| `control` | Governance/guardrail boundary (SCP, policy boundary, landing zone edge) |
| `agent` | External actors or agents interacting with the system (users, third parties, automated agents) |
| `risk` | A node or edge tied to a 🔴 CRITICAL GAP finding — draws the eye to it |
| `excluded` | Out-of-scope or explicitly denied/blocked path — dashed to distinguish from `risk` |

Assign nodes to classes with `class <nodeId>,<nodeId> <className>;`. Node IDs are yours to choose
per diagram (they must still follow the Mermaid validation rules above) — the palette is what
stays fixed, not the IDs.

### Tying findings to the diagram

This is the payoff for including a diagram at all: apply `risk` to the node or edge that a
CRITICAL finding actually touches, and reference the question ID in its label so the diagram and
the findings table point at the same thing. Example:

```
DB["Payments DB<br/>REL-005: no DLQ"]
class DB risk;
```

To highlight a specific dangerous connection rather than a whole node, use `linkStyle` with the
edge's index — edges are numbered in declaration order, starting at 0:

```
linkStyle 3 stroke:#A32D2D,stroke-width:2px;
```

**Caution**: `linkStyle` indices are positional, not named. If you add, remove, or reorder edges
after writing a `linkStyle` line, the index will silently point at the wrong edge — write
`linkStyle` lines last, only after the diagram's edges are final, and recheck them if you edit
the diagram afterward.

## ASCII diagram rules

- **Allowed characters only**: `+` `-` `|` `^` `v` `<` `>` and alphanumeric text. No Unicode
  box-drawing characters (`┌ ─ │ └` etc.) — they render inconsistently across fonts and viewers.
- **Every line in a box must be the same character width**, including padding spaces. Count it —
  this is the single most common ASCII diagram bug.
- **Spaces only, never tabs**, for alignment.
- **Corners use `+`.**

Example (verified — all four lines are exactly 56 characters):

```
+------------------------------------------------------+
| Payment Service                                      |
| REL-005: no DLQ on payment-webhook queue  [CRITICAL] |
+------------------------------------------------------+
```

## Pre-write checklist

- [ ] ASCII-only, no Unicode box-drawing (if using ASCII)
- [ ] All box lines exactly the same width — counted, not eyeballed
- [ ] Spaces, not tabs
- [ ] Corners align vertically in a monospace font
- [ ] Mermaid block (if any) has a text/ASCII fallback alongside it
- [ ] Mermaid diagram uses the standard `classDef` palette, not ad-hoc colors
- [ ] Any node/edge tied to a CRITICAL finding is classed `risk` (or `excluded` if out of scope)
      and its label references the question ID
- [ ] Any `linkStyle` index was checked against the final edge order, not written mid-edit
