---
name: skill-apotheosis
description: "Skill Apotheosis (HOAN THAN) — domain-agnostic meta-skill that learns from real agent skill runs, grades existing AI skills objectively (0-100), harvests failure and correction lessons from local session transcripts, generates prioritized P0-P2 upgrade blueprints, benchmarks trigger precision/recall, and upgrades weak skills safely in isolated staging with owner approval and 1-command rollback. Use when the user asks for 'skill apotheosis', 'hoan than', 'upgrade a weak skill', 'nang cap skill', 'cai tien skill', 'cham diem skill', 'benchmark skill', 'audit installed skills', or right after a skill run struggles or fails."
license: MIT
metadata:
  version: "1.1.2"
---

# Skill Apotheosis (HOAN THAN) — Learn, Benchmark & Upgrade AI Skills Safely

Domain-agnostic skill upgrader (Node 18+, zero dependencies, zero `child_process`, zero network). Never edits a live skill directly: every upgrade runs in isolated staging, passes built-in strict validation + regex/template-aware JS lexing + trigger benchmark, and swaps only after explicit owner approval, with instant rollback.

Read [references/workflow.md](references/workflow.md) when designing an upgrade pass, writing `benchmarks.json`, or reviewing the 6 scoring criteria.

## Core Rules (Non-Negotiable)

1. **Free tools and sources only.** Never sign up, upgrade, or spend paid credits while researching an upgrade.
2. **Threshold before proposing.** After each skill run, record one concise lesson line (`log`) or sync from recent transcripts (`harvest`). Only propose an upgrade when the skill crosses threshold (score `< 75`, `>= 2` fails, or `>= 3` struggles/fails), or when the owner explicitly asks.
3. **Never overwrite in place.** Always copy to staging (`stage`), verify (`verify`), present the diff, score delta, and trigger F1 to the owner, and run `apply --approve` ONLY after explicit owner confirmation in chat.
4. **Keep state outside the skill folder.** Runtime ledgers, staged copies, and backups default to `<workspace>/.hoan-than/` (override with `--store <dir>`) so protected `skills/` baselines stay untouched until approved.

## Commands

Run from this skill directory (`S = scripts/hoan-than.mjs`):

- **Grade one skill (0-100):** `node S score <skill-dir> [--store <dir>] [--json]`
- **Scan all skills in a folder:** `node S scan-all [skills-root] [--store <dir>] [--json]`
- **Prioritized upgrade blueprint (P0/P1/P2 from rubric + ledger):** `node S insights <skill-dir> [--store <dir>] [--json]`
- **Trigger precision/recall benchmark:** `node S benchmark <skill-dir> [--cases <benchmarks.json>] [--json]`
- **Record 1 lesson right after a skill finishes:** `node S log --skill <name> --outcome <pass|struggle|fail> --lesson "<1 concise line>" [--evidence "<short quote>"] [--store <dir>]`
- **Auto-harvest skill runs and struggles from local transcripts:** `node S harvest [--sessions <dir>] [--days 14] [--dry-run] [--store <dir>] [--json]`
- **List skills that crossed upgrade threshold:** `node S propose [skills-root] [--store <dir>] [--json]`
- **Copy weak skill to isolated staging:** `node S stage <skill-dir> [--store <dir>]`
- **Verify staged upgrade (score delta + strict format + JS lexer + trigger F1 + diff):** `node S verify <skill-dir> [--staged <dir>] [--store <dir>] [--json]`
- **Swap verified upgrade into place (ONLY after owner approves in chat):** `node S apply <skill-dir> --approve [--store <dir>]`
- **Restore previous version from automatic backup:** `node S rollback <skill-dir> [--backup <name>] [--store <dir>]`
- **Run 14 in-process self-tests:** `node scripts/test.mjs`

## Standard Upgrade Loop

1. Run `harvest` (or `log` after a run) and `propose <skills-root>` to spot weak or failing skills.
2. Run `insights <skill-dir>` and `benchmark <skill-dir>` to see P0/P1/P2 gaps and trigger precision/recall.
3. Run `stage <skill-dir>` to create `<store>/staged/<skill>-vNext/<skill>/`.
4. Research verified free improvements and rewrite ONLY the staged copy.
5. Run `verify <skill-dir>` (plus optional external `validate_skill.mjs --strict` and `file-guard skillscan` when installed) until `PASS`.
6. Present the before/after score, trigger F1, and file diff to the owner; apply ONLY after explicit approval via `apply <skill-dir> --approve`.
