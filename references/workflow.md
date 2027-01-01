# Skill Apotheosis — Workflow, Scoring Model & Trigger Setup

## Table of Contents

1. [Triggering After a Skill Runs (Platform Reality)](#1-triggering-after-a-skill-runs-platform-reality)
2. [The 6-Dimension 100-Point Rubric](#2-the-6-dimension-100-point-rubric)
3. [Upgrade Thresholds](#3-upgrade-thresholds)
4. [Safe Upgrade & Rollback Protocol](#4-safe-upgrade--rollback-protocol)
5. [Researching Improvements (Free-Only Discipline)](#5-researching-improvements-free-only-discipline)

## 1. Triggering After a Skill Runs (Platform Reality)

AICWGW's built-in hook system fires on `command:*`, `session:compact:*`, `agent:bootstrap`, `gateway:startup`, and `message:*` — there is no native `after_skill_run` hook event. Skill Apotheosis therefore combines two zero-modification mechanisms:

1. **Automatic transcript harvesting (`harvest`):** Scans recent session `.jsonl` files for `skills_read` tool calls and direct `SKILL.md` reads, inspects the immediately following turns for tool errors or owner corrections, and appends deduplicated 1-line lessons to `<store>/ledger/<skill>.jsonl`. Run periodically or on demand before `propose`.
2. **Immediate post-run logging (`log`):** Right after finishing a task that used a skill, the agent appends one short lesson line (`pass`, `struggle`, or `fail`). If the owner wants this habit active across chats, they may opt in by adding a 1-line reminder to their own `AGENTS.md` (never edit `AGENTS.md` without owner permission):
   - *"After finishing a task with an installed skill, log 1 line with `apotheosis log` if it struggled, failed, or taught a reusable fix."*

## 2. The 6-Dimension 100-Point Rubric

Every `score` run is deterministic (no LLM grading drift):

| Dimension | Max | What Is Checked |
|---|---:|---|
| Format & Load Safety | 25 | `SKILL.md` exists, UTF-8 without BOM, valid `---` frontmatter, `name` matches directory (hyphen-case `<=64`), `description` present (`<=1024`), no unquoted `: ` or `#` in YAML values, body `<500` lines, size `<=256 KB`. |
| Trigger Clarity | 20 | `description` contains concrete when-to-use cues and trigger terms; body does not waste tokens on a `## When to use` section (which loads only after triggering); description length in `80..900` chars. |
| Progressive Disclosure | 15 | No extraneous `README.md`, `CHANGELOG.md`, `INSTALL.md`, or `ROADMAP.md` inside the skill folder; skills over 150 lines link `references/`; reference files over 100 lines include headings/TOC. |
| Executability & Portability | 15 | No hardcoded user home paths (`C:\Users\<user>`, `/Users/<user>`, `/home/<user>`); all `.mjs`/`.js` scripts in `scripts/` pass pure-JS structural linting (BOM-free, balanced delimiters); complex procedural skills (>200 lines) use scripts rather than fragile prose. |
| Field Performance | 15 | Derived from `<store>/ledger/<skill>.jsonl`. Untested skills start at neutral `12/15`; clean runs raise to `15/15`; `struggle` (0.6 weight) and `fail` (1.0 weight) reduce the score proportionally. |
| Basic Safety Hygiene | 10 | Checks for Store-blocked executable extensions (`.ps1`, `.bat`, `.exe`), raw personal emails, and missing `license`. Full security review still requires `file-guard skillscan` inside `verify`. |

Grades: `A` (`>=90`), `B` (`75-89`), `C` (`60-74`), `D` (`<60`).

## 3. Upgrade Thresholds

`propose` flags a skill ONLY when at least one concrete threshold is crossed:

- Static/combined score `< 75`, OR
- `>= 2` recorded `fail` entries in its ledger, OR
- `>= 3` combined `struggle` + `fail` entries in its ledger, OR
- Failure/struggle ratio `>= 40%` across `>= 3` logged runs.

Skills below threshold stay quiet so the owner is never spammed with busywork proposals.

## 4. Safe Upgrade & Rollback Protocol

1. **`stage <skill-dir>`** copies the target to `<store>/staged/<skill>-vNext/<skill>/` (preserving the exact directory name required by strict validators) and writes a sidecar `<store>/staged/<skill>-vNext/meta.json` containing the baseline score and recursive SHA-256 manifest. The sidecar sits outside the staged skill directory so validators and scanners see a pure skill folder.
2. **`verify <skill-dir>`** checks the staged folder purely in-process (zero `child_process`) against:
   - Score delta (`newScore - baselineScore`),
   - Built-in strict format validation (no UTF-8 BOM, valid frontmatter, `name === dir`, no extraneous docs, no hardcoded home paths, no `.ps1`/`.exe` binaries),
   - Pure-JS structural delimiter/BOM lint on every script under `scripts/`,
   - File-by-file diff summary against the baseline manifest.
   It seals the current `stagedHash` into the sidecar metadata and prints commands for optional external `validate_skill.mjs --strict` and `file-guard skillscan` runs.
3. **`apply <skill-dir> --approve`** refuses to proceed unless:
   - `--approve` is passed (after explicit owner confirmation in chat),
   - `verify` passed on the exact current `stagedHash` (any post-verify edit invalidates verification),
   - A full timestamped backup of the live skill is written to `<store>/backups/<skill>-<ts>/` first.
4. **`rollback <skill-dir>`** restores the latest (or `--backup <name>`) backup cleanly.

## 5. Researching Improvements (Free-Only Discipline)

When rewriting a staged skill:
- Start from the real recorded failures in `<store>/ledger/<skill>.jsonl` and `score` deductions.
- Prefer local installed docs, official public documentation, and tested CLI behavior over assumptions.
- Cut token bloat: move deep guides into `references/` with explicit when-to-read cues, convert fragile multi-step recipes into tested zero-dependency scripts under `scripts/`, and add a `scripts/test.mjs` self-test whenever scripts exist.
- Never include paid-only services or ask the owner to pay for tools during an upgrade.
