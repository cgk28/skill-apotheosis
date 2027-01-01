---
name: skill-apotheosis
description: "Skill Apotheosis — domain-agnostic meta-skill that learns from real runs of other AI skills, grades installed skills (0-100 across 6 dimensions with a regex/template-aware pure-JS lexer), builds P0/P1/P2 upgrade blueprints (insights), benchmarks trigger precision/recall/F1, and safely upgrades weak skills via isolated staging, strict verification, explicit owner approval, and 1-command rollback. Use when asked to 'skill apotheosis', 'grade my skills', 'audit installed skills', 'benchmark skill triggers', 'upgrade weak skill', or 'harvest skill lessons'."
license: MIT
metadata:
  version: "1.1.2"
---

# Skill Apotheosis — Learn, Benchmark & Upgrade AI Skills Safely

Domain-agnostic meta-skill (Node 18+, zero dependencies, pure in-process JS, offline-only). Read `references/workflow.md` for the 6-dimension scoring rubric, upgrade thresholds, and transcript-harvest design.

## Core Rules

1. **Never overwrite a live skill directly.** Always `stage` -> edit staged copy -> `verify` -> show owner the Verification Card -> run `apply --approve` ONLY after explicit owner approval in chat.
2. **Threshold-gated proposals.** Only propose an upgrade when `propose` flags the skill (score `< 75`, `>= 2` fails, or `>= 3` struggles/fails) or the user explicitly asks to upgrade it.
3. **Free sources only.** When researching improvements for a staged skill, use free docs/tools only; never sign up for paid APIs.
4. **Keep state outside the skill folder.** Runtime ledgers, staged copies, and backups default to `<workspace>/.skill-apotheosis/` (override with `--store <dir>`) so protected `skills/` baselines stay untouched until approved.

## Commands

Run from this skill directory (`S = scripts/apotheosis.mjs`):

- **Grade one skill or all skills:** `node S score <skill-dir> [--json]` · `node S scan-all [skills-root] [--json]`
- **Insights blueprint (P0/P1/P2 from ledger + rubric):** `node S insights <skill-dir> [--store <dir>] [--json]`
- **Trigger benchmark (Precision/Recall/F1):** `node S benchmark <skill-dir> [--cases <benchmarks.json>] [--json]`
- **Log 1-line lesson / Harvest transcripts:** `node S log --skill <slug> --outcome <pass|struggle|fail> --lesson "<1 line>"` · `node S harvest [--days 14] [--dry-run]`
- **List upgrade candidates:** `node S propose [skills-root] [--json]`
- **Safe isolated upgrade lifecycle:** `node S stage <skill-dir>` -> edit `<store>/staged/<skill>-vNext/<skill>/` -> `node S verify <skill-dir>` -> show report to owner -> `node S apply <skill-dir> --approve` (or `node S rollback <skill-dir>`).
- **Self-test (15 in-process checks):** `node scripts/test.mjs`
