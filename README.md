# Skill Apotheosis (HOÁN THẦN)

**Domain-agnostic meta-skill that grades AI agent skills objectively (0–100), harvests real failure lessons from local session transcripts, benchmarks trigger accuracy, and upgrades weak skills safely with owner approval and 1-command rollback.**

Zero dependencies · Node.js 18+ · 100% offline · Pure in-process (zero `child_process`, zero network).

---

## Why Skill Apotheosis?

Installed agent skills silently break or underperform for mundane reasons: a hidden UTF-8 BOM kills YAML frontmatter loading, an unquoted colon truncates the description, hardcoded home paths break portability, or weak trigger wording misses user requests. **Skill Apotheosis** turns skill maintenance into a deterministic, auditable engineering loop — without ever overwriting a live skill behind your back.

```text
1. Grade (0-100)        -> score / scan-all (6 dimensions + regex-aware JS lexer)
2. Learn from runs      -> harvest / log -> per-skill ledger in <workspace>/.hoan-than/
3. Diagnose & Benchmark -> insights (P0/P1/P2 blueprint) + benchmark (Precision/Recall/F1)
4. Stage & Verify       -> stage -> edit isolated copy -> verify (delta + tamper hash lock)
5. Approve & Rollback   -> apply --approve (auto-backup) | rollback (1-command restore)
```

## 6-Dimension 100-Point Rubric

| Dimension | Max | Checks |
|---|---:|---|
| Format & Load Safety | 25 | UTF-8 no-BOM, valid YAML frontmatter, `name === dir`, `description <= 1024`, no unquoted `:` / `#`, body `< 500` lines |
| Trigger Clarity | 20 | Explicit `Use when...` cues, concrete bilingual trigger examples, no dead `## When to use` body section |
| Progressive Disclosure | 15 | No extraneous `README`/`CHANGELOG`/`ROADMAP` inside live skill, `references/` split for long bodies |
| Executability & Portability | 15 | No hardcoded machine home paths, pure-JS regex/template-aware delimiter linter across `scripts/` |
| Field Performance | 15 | Derived from real `pass` / `struggle` / `fail` runs recorded in the skill's ledger |
| Basic Safety Hygiene | 10 | Flags Store-blocked script binaries (`.ps1`/`.bat`/`.exe`), raw personal emails, missing `license` |

## Quick Start

```bash
# Grade one skill or audit an entire skills/ folder
node scripts/hoan-than.mjs score path/to/skill
node scripts/hoan-than.mjs scan-all path/to/skills

# Harvest skill runs & failures from recent local transcripts (read-only preview with --dry-run)
node scripts/hoan-than.mjs harvest --days 14 --dry-run

# List skills that crossed the upgrade threshold (score < 75 or repeated fails)
node scripts/hoan-than.mjs propose path/to/skills

# Generate P0/P1/P2 upgrade blueprint & benchmark trigger Precision/Recall/F1
node scripts/hoan-than.mjs insights path/to/skill
node scripts/hoan-than.mjs benchmark path/to/skill

# Safe isolated upgrade lifecycle
node scripts/hoan-than.mjs stage path/to/skill
# ... improve ONLY the staged copy ...
node scripts/hoan-than.mjs verify path/to/skill
node scripts/hoan-than.mjs apply path/to/skill --approve
node scripts/hoan-than.mjs rollback path/to/skill

# Run 15 in-process self-tests
node scripts/test.mjs
```

## Install as an AI Agent Skill

Copy `SKILL.md`, `LICENSE`, `references/`, and `scripts/` into `skills/skill-apotheosis/` inside your agent workspace. Runtime ledgers, staged copies, and backups are stored outside `skills/` in `<workspace>/.hoan-than/` (or `--store <dir>`) so protected skill baselines remain untouched until approved.

## Safety Guarantees

- **Never overwrites in place:** Upgrades happen in `<store>/staged/<skill>-vNext/<skill>/`.
- **Tamper-sealed verification:** `apply` refuses if `--approve` is missing OR if any staged file changed after `verify`.
- **Automatic backups & 1-command rollback:** Every `apply` writes a timestamped backup first.
- **100% offline & zero external deps:** No `child_process`, no network requests, no telemetry.

---

### Tóm tắt tiếng Việt (HOÁN THẦN)

**Skill Apotheosis (HOÁN THẦN)** chấm điểm khách quan 0–100 cho mọi skill AI đang cài (bắt ngay lỗi UTF-8 BOM chết loader, YAML chưa ngoặc kép, đường dẫn cứng, cú pháp JS), tự quét transcript cục bộ rút bài học từ các lần chạy lỗi, lập kế hoạch sửa ưu tiên P0–P2, đo độ nhạy trigger (Precision/Recall/F1), và chỉ nâng cấp trên bản nháp cách ly với cơ chế khóa hash + chủ duyệt mới thay + hoàn tác 1 lệnh.

## License

MIT — see [LICENSE](LICENSE).
