# Skill Apotheosis

**Domain-agnostic meta-skill that grades AI agent skills (0–100), harvests real failure lessons from session transcripts, benchmarks trigger accuracy, and upgrades weak skills safely with owner approval and 1-command rollback.**

Zero dependencies · Node.js 18+ · 100% offline · Pure in-process (zero subprocesses, zero env reads, zero network).

---

## How It Works

```text
1. Grade & audit        -> score / scan-all (0-100 across 6 dimensions)
2. Learn from runs      -> harvest / log -> per-skill ledger in <workspace>/.skill-apotheosis/
3. Diagnose & benchmark -> insights (P0/P1/P2 blueprint) + benchmark (trigger Precision/Recall/F1)
4. Stage & verify       -> isolated copy in staged/<slug>-vNext/<slug>/ + strict checks + tree hash seal
5. Approve & swap       -> apply --approve (automatic backup) · rollback in 1 command
```

## 6-Dimension 100-Point Rubric

| Dimension | Max | What it checks |
|---|---:|---|
| Format & Load Safety | 25 | UTF-8 without BOM, valid YAML frontmatter, `name === dir`, unquoted YAML traps (`:`/`#`), `<500` lines |
| Trigger Clarity | 20 | Clear `Use when...` triggers, concrete trigger phrases, no wasted `"When to use"` section in body |
| Progressive Disclosure | 15 | No extraneous docs in skill package, splits large skills into `references/` with links |
| Executability & Portability | 15 | Zero hardcoded machine home paths, compiler-grade pure-JS lexer (regex literals + template `${...}` aware) |
| Field Performance | 15 | Real-world pass / struggle / fail ratio from per-skill transcript ledger |
| Basic Safety Hygiene | 10 | License present, no forbidden `.ps1`/`.exe`/`.bat` binaries, no private email/path leaks |

## Quick Start

```bash
# Grade one skill or an entire skills directory
node scripts/apotheosis.mjs score path/to/skill
node scripts/apotheosis.mjs scan-all path/to/skills

# Harvest failure/correction lessons from local transcripts (read-only dry run)
node scripts/apotheosis.mjs harvest --days 14 --dry-run

# List only skills that crossed the upgrade threshold
node scripts/apotheosis.mjs propose path/to/skills

# Build P0/P1/P2 upgrade blueprint & benchmark trigger Precision/Recall/F1
node scripts/apotheosis.mjs insights path/to/skill
node scripts/apotheosis.mjs benchmark path/to/skill

# Safe isolated upgrade lifecycle
node scripts/apotheosis.mjs stage path/to/skill
# ... edit the staged copy ...
node scripts/apotheosis.mjs verify path/to/skill
node scripts/apotheosis.mjs apply path/to/skill --approve
node scripts/apotheosis.mjs rollback path/to/skill

# Run 15 in-process self-tests
node scripts/test.mjs
```

## Install as an AI Agent Skill

Copy `SKILL.md`, `LICENSE`, `references/`, and `scripts/` into `skills/skill-apotheosis/` inside your agent workspace. Runtime ledgers, staged copies, and backups are stored outside `skills/` in `<workspace>/.skill-apotheosis/` (or `--store <dir>`) so protected skill baselines remain untouched until approved.

## Safety Guarantees

- **Never overwrites a live skill silently:** `apply` refuses without `--approve` AND refuses if a single byte changed after `verify` sealed the tree hash.
- **Automatic timestamped backups:** Every `apply` backs up the previous skill before swapping; `rollback` restores byte-for-byte in one command.
- **Zero network / zero telemetry:** Reads local skill folders and local session transcripts strictly on your own computer.

---

### Tóm tắt tiếng Việt

**Skill Apotheosis** là meta-skill đa lĩnh vực giúp AI agent tự chấm điểm (0–100 trên 6 tiêu chí, bắt ngay lỗi UTF-8 BOM chết loader và đường dẫn cứng), tự học bài học từ lịch sử chạy transcript cục bộ, lập kế hoạch nâng cấp P0–P2, đo độ chính xác trigger (Precision/Recall/F1), và nâng cấp skill yếu trên bản nháp cách ly — chỉ thay thế khi có chủ duyệt kèm sao lưu hoàn tác 1 lệnh.

## License

MIT — see [LICENSE](LICENSE).
