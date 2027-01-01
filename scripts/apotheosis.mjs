#!/usr/bin/env node
// Skill Apotheosis v1.1.2 — Learn from real skill runs, grade skills (0-100),
// analyze field insights, benchmark trigger accuracy, stage & verify upgrades safely.
// Pure in-process Node 18+, zero dependencies, zero subprocesses, zero env reads, offline-only.
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

export function defaultWorkspace(wsOpt = null) {
  if (wsOpt) return path.resolve(wsOpt);
  const candidates = [
    path.join(os.homedir(), 'aicoworker', 'aicwgw', 'workspace-main'),
    path.join(os.homedir(), '.openclaw', 'workspace'),
  ];
  return candidates.find(p => fs.existsSync(p)) || process.cwd();
}

export function resolveStoreDir(storeOpt = null, wsOpt = null) {
  if (storeOpt) return path.resolve(storeOpt);
  return path.join(defaultWorkspace(wsOpt), '.skill-apotheosis');
}

export function defaultSessionsDir() {
  const candidates = [
    path.join(os.homedir(), 'aicoworker', 'aicwgw', 'agents', 'main', 'sessions'),
    path.join(os.homedir(), '.openclaw', 'agents', 'main', 'sessions'),
  ];
  return candidates.find(p => fs.existsSync(p)) || candidates[0];
}

export function defaultSkillsRoot(wsOpt = null) {
  return path.join(defaultWorkspace(wsOpt), 'skills');
}

export function safeSlug(s) {
  return String(s || '').trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '') || 'unknown';
}

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

export function walkFiles(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === '.skill-apotheosis' || ent.name.startsWith('.test-tmp-')) continue;
    const full = path.join(dir, ent.name);
    const rel = path.relative(base, full).replace(/\\/g, '/');
    if (ent.isDirectory()) walkFiles(full, base, out);
    else if (ent.isFile()) out.push({ full, rel });
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

export function dirManifest(dir) {
  const files = walkFiles(dir);
  const map = {};
  const hAll = crypto.createHash('sha256');
  for (const f of files) {
    const buf = fs.readFileSync(f.full);
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    const lines = buf.toString('utf8').split(/\r?\n/).length;
    map[f.rel] = { sha256: hash, bytes: buf.length, lines };
    hAll.update(f.rel + ':' + hash + '\n');
  }
  return { files: map, treeHash: hAll.digest('hex') };
}

function copyDirClean(src, dst) {
  if (fs.existsSync(dst)) fs.rmSync(dst, { recursive: true, force: true });
  ensureDir(dst);
  for (const f of walkFiles(src)) {
    const target = path.join(dst, f.rel);
    ensureDir(path.dirname(target));
    fs.copyFileSync(f.full, target);
  }
}

// ===== Ledger helpers =====
export function ledgerPath(skillName, storeDir) {
  return path.join(storeDir, 'ledger', safeSlug(skillName) + '.jsonl');
}

export function readLedger(skillName, storeDir) {
  const p = ledgerPath(skillName, storeDir);
  if (!fs.existsSync(p)) return [];
  const rows = [];
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { rows.push(JSON.parse(line)); } catch { /* ignore malformed line */ }
  }
  return rows;
}

function appendLedger(skillName, entry, storeDir) {
  const p = ledgerPath(skillName, storeDir);
  ensureDir(path.dirname(p));
  fs.appendFileSync(p, JSON.stringify(entry) + '\n', 'utf8');
  return p;
}

export function ledgerSummary(skillName, storeDir) {
  const rows = readLedger(skillName, storeDir);
  let pass = 0, struggle = 0, fail = 0;
  for (const r of rows) {
    if (r.outcome === 'pass') pass++;
    else if (r.outcome === 'struggle') struggle++;
    else if (r.outcome === 'fail') fail++;
  }
  const total = pass + struggle + fail;
  const issueCount = struggle + fail;
  const issueRatio = total ? issueCount / total : 0;
  const thresholdReached = fail >= 2 || issueCount >= 3 || (total >= 3 && issueRatio >= 0.4);
  const recentLessons = rows.filter(r => r.outcome !== 'pass').slice(-5);
  return { total, pass, struggle, fail, issueCount, issueRatio, thresholdReached, recentLessons };
}

export function logLesson({ skill, outcome, lesson, evidence = '', storeDir }) {
  const slug = safeSlug(skill);
  if (!slug || slug === 'unknown' || !['pass', 'struggle', 'fail'].includes(outcome) || !String(lesson || '').trim()) {
    throw new Error('Usage: log --skill <name> --outcome <pass|struggle|fail> --lesson "<1 line>" [--evidence "<quote>"]');
  }
  const entry = {
    id: 'mn-' + Date.now().toString(36) + '-' + crypto.randomBytes(2).toString('hex'),
    at: new Date().toISOString(),
    skill: slug,
    outcome,
    lesson: String(lesson).trim(),
    evidence: String(evidence || '').trim(),
    source: 'manual',
  };
  const file = appendLedger(slug, entry, storeDir);
  const summary = ledgerSummary(slug, storeDir);
  return { ok: true, ledgerFile: file, entry, summary };
}

// ===== Pure-JS Frontmatter & Regex/Template-Aware JS Lexer (no child_process, no eval) =====
export function parseFrontmatter(raw) {
  const hasBom = raw.charCodeAt(0) === 0xfeff;
  const text = hasBom ? raw.slice(1) : raw;
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!m) return { hasBom, hasFm: false, fmText: '', body: text, fields: {}, yamlRisks: [] };
  const fmText = m[1];
  const body = text.slice(m[0].length);
  const fields = {};
  const yamlRisks = [];
  const lines = fmText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || /^\s*#/.test(line) || /^\s+/.test(line)) continue;
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    let val = kv[2].trim();
    const isQuoted = (val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"));
    if (val && !isQuoted && !['|', '>', '|-', '>-'].includes(val)) {
      if (/: /.test(val) || /\s#/.test(val)) {
        yamlRisks.push(`Unquoted special char (: or #) in frontmatter field '${key}' (line ${i + 2})`);
      }
    }
    if (isQuoted) val = val.slice(1, -1);
    else if (['|', '>', '|-', '>-'].includes(val)) {
      const buf = [];
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) {
        buf.push(lines[++i].trim());
      }
      val = buf.join(' ');
    }
    fields[key] = val;
  }
  return { hasBom, hasFm: true, fmText, body, fields, yamlRisks };
}

const REGEX_BEFORE_KW = new Set([
  'return', 'case', 'throw', 'in', 'of', 'typeof', 'void', 'delete',
  'new', 'yield', 'await', 'else', 'do', 'export', 'default',
]);

export function lintJsSource(raw) {
  if (raw.charCodeAt(0) === 0xfeff) return { ok: false, error: 'File starts with UTF-8 BOM' };
  const stack = [];
  const pairs = { '(': ')', '[': ']', '{': '}' };
  const closers = { ')': '(', ']': '[', '}': '{' };
  let i = 0;
  if (raw.startsWith('#!')) {
    const nl = raw.indexOf('\n');
    i = nl === -1 ? raw.length : nl + 1;
  }
  let mode = 'code'; // code | sq | dq | tpl | line | block
  let expectRegex = true;

  for (; i < raw.length; i++) {
    const ch = raw[i], nx = raw[i + 1];
    if (mode === 'line') { if (ch === '\n') mode = 'code'; continue; }
    if (mode === 'block') { if (ch === '*' && nx === '/') { mode = 'code'; i++; } continue; }
    if (mode === 'sq') { if (ch === '\\') { i++; continue; } if (ch === "'") { mode = 'code'; expectRegex = false; } continue; }
    if (mode === 'dq') { if (ch === '\\') { i++; continue; } if (ch === '"') { mode = 'code'; expectRegex = false; } continue; }
    if (mode === 'tpl') {
      if (ch === '\\') { i++; continue; }
      if (ch === '`') { mode = 'code'; expectRegex = false; continue; }
      if (ch === '$' && nx === '{') { stack.push('${'); mode = 'code'; expectRegex = true; i++; continue; }
      continue;
    }

    // code mode
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') continue;
    if (ch === '/' && nx === '/') { mode = 'line'; i++; continue; }
    if (ch === '/' && nx === '*') { mode = 'block'; i++; continue; }
    if (ch === "'") { mode = 'sq'; continue; }
    if (ch === '"') { mode = 'dq'; continue; }
    if (ch === '`') { mode = 'tpl'; continue; }

    // Regex literal vs division operator
    if (ch === '/' && expectRegex) {
      let inClass = false;
      let closed = false;
      for (i = i + 1; i < raw.length; i++) {
        const rc = raw[i];
        if (rc === '\\') { i++; continue; }
        if (rc === '\n' || rc === '\r') return { ok: false, error: `Unterminated regex literal near char ${i}` };
        if (rc === '[') inClass = true;
        else if (rc === ']') inClass = false;
        else if (rc === '/' && !inClass) { closed = true; break; }
      }
      if (!closed) return { ok: false, error: 'Unterminated regex literal at EOF' };
      while (i + 1 < raw.length && /[a-z]/i.test(raw[i + 1])) i++;
      expectRegex = false;
      continue;
    }

    if (pairs[ch]) {
      stack.push(ch);
      expectRegex = true;
      continue;
    }
    if (closers[ch]) {
      if (ch === '}' && stack.length && stack[stack.length - 1] === '${') {
        stack.pop();
        mode = 'tpl';
        continue;
      }
      if (!stack.length || stack[stack.length - 1] !== closers[ch]) {
        return { ok: false, error: `Unmatched closing '${ch}' near char ${i}` };
      }
      stack.pop();
      expectRegex = ch === '}';
      continue;
    }

    // Identifier / keyword
    if (/[A-Za-z_$]/.test(ch)) {
      let end = i + 1;
      while (end < raw.length && /[A-Za-z0-9_$]/.test(raw[end])) end++;
      const word = raw.slice(i, end);
      expectRegex = REGEX_BEFORE_KW.has(word);
      i = end - 1;
      continue;
    }
    // Number literal
    if (/[0-9]/.test(ch)) {
      let end = i + 1;
      while (end < raw.length && /[0-9A-Za-z_.]/.test(raw[end])) end++;
      expectRegex = false;
      i = end - 1;
      continue;
    }
    // Operators & punctuation
    if (ch === '.' || (ch === '+' && nx === '+') || (ch === '-' && nx === '-')) {
      if (ch !== '.') i++;
      expectRegex = false;
    } else {
      expectRegex = true;
    }
  }

  if (mode === 'sq' || mode === 'dq' || mode === 'tpl' || mode === 'block') {
    return { ok: false, error: `Unterminated ${mode} literal/comment` };
  }
  if (stack.length) {
    return { ok: false, error: `Unclosed '${stack[stack.length - 1]}' delimiter (${stack.length} open)` };
  }
  return { ok: true };
}

export function lintJsFile(filePath) {
  return lintJsSource(fs.readFileSync(filePath, 'utf8'));
}

export function scoreSkill(skillDir, storeDir) {
  const absDir = path.resolve(skillDir);
  const dirName = path.basename(absDir);
  const skillMdPath = path.join(absDir, 'SKILL.md');
  const issues = [];
  const strictErrors = [];
  const breakdown = {
    format: 25,
    trigger: 0,
    disclosure: 15,
    executability: 15,
    fieldPerf: 12,
    safety: 10,
  };

  if (!fs.existsSync(skillMdPath)) {
    return {
      skill: dirName, dir: absDir, total: 0, grade: 'D',
      breakdown: { format: 0, trigger: 0, disclosure: 0, executability: 0, fieldPerf: 0, safety: 0 },
      issues: ['Missing SKILL.md'], strictErrors: ['Missing SKILL.md'], lintErrors: [],
      ledger: ledgerSummary(dirName, storeDir), needsUpgrade: true,
    };
  }

  const raw = fs.readFileSync(skillMdPath, 'utf8');
  const bytes = Buffer.byteLength(raw, 'utf8');
  const fm = parseFrontmatter(raw);
  const skillName = fm.fields.name || dirName;
  const bodyLines = fm.body.split(/\r?\n/).length;

  // 1) Format & Load Safety (25)
  if (fm.hasBom) {
    breakdown.format -= 15;
    issues.push('SKILL.md has UTF-8 BOM (can silently kill skill loading)');
    strictErrors.push('SKILL.md has UTF-8 BOM');
  }
  if (!fm.hasFm) {
    breakdown.format -= 15;
    issues.push('Missing or unclosed YAML frontmatter (---)');
    strictErrors.push('Missing YAML frontmatter');
  }
  if (!fm.fields.name) {
    breakdown.format -= 6;
    issues.push('Missing frontmatter field: name');
    strictErrors.push('Missing name field');
  } else if (fm.fields.name !== dirName || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fm.fields.name) || fm.fields.name.length > 64) {
    breakdown.format -= 6;
    const msg = `Frontmatter name '${fm.fields.name}' does not match hyphen-case dir '${dirName}'`;
    issues.push(msg);
    strictErrors.push(msg);
  }
  const desc = fm.fields.description || '';
  if (!desc) {
    breakdown.format -= 10;
    issues.push('Missing frontmatter field: description (loader-fatal)');
    strictErrors.push('Missing description');
  } else if (desc.length > 1024) {
    breakdown.format -= 4;
    const msg = `Description too long (${desc.length} > 1024 chars)`;
    issues.push(msg);
    strictErrors.push(msg);
  }
  if (fm.yamlRisks.length) {
    breakdown.format -= 8;
    fm.yamlRisks.forEach(r => { issues.push(r); strictErrors.push(r); });
  }
  if (bytes > 256000) {
    breakdown.format -= 10;
    const msg = `SKILL.md exceeds 256 KB (${bytes} bytes)`;
    issues.push(msg);
    strictErrors.push(msg);
  }
  if (bodyLines > 500) {
    breakdown.format -= 5;
    const msg = `SKILL.md body too long (${bodyLines} > 500 lines; split into references/)`;
    issues.push(msg);
    strictErrors.push(msg);
  }
  breakdown.format = Math.max(0, breakdown.format);

  // 2) Trigger Clarity (20)
  if (desc) {
    if (/\b(use when|use for|trigger|khi |dung khi|dùng khi|applies when)\b/i.test(desc)) breakdown.trigger += 10;
    else issues.push('Description lacks explicit when-to-use trigger cues (e.g. "Use when...")');

    if (/['"`]|trigger|ví dụ|e\.g\.|\//i.test(desc)) breakdown.trigger += 5;
    else issues.push('Description lacks concrete trigger phrases or examples');

    if (desc.length >= 80 && desc.length <= 900) breakdown.trigger += 5;
    else issues.push(`Description length (${desc.length} chars) outside ideal 80-900 range`);
  }
  if (/^#{1,3}\s+(when to use|khi nao dung|khi nào dùng)/im.test(fm.body)) {
    breakdown.trigger = Math.max(0, breakdown.trigger - 5);
    issues.push('Body contains a "When to use" section (dead tokens; move trigger guidance into frontmatter description)');
  }

  // 3) Progressive Disclosure (15)
  const files = walkFiles(absDir);
  const extraneous = files.filter(f => /^(README|CHANGELOG|INSTALL|ROADMAP)\.md$/i.test(f.rel));
  if (extraneous.length) {
    breakdown.disclosure -= 5;
    const msg = `Extraneous doc file(s) inside skill: ${extraneous.map(f => f.rel).join(', ')}`;
    issues.push(msg);
    strictErrors.push(msg);
  }
  const refFiles = files.filter(f => f.rel.startsWith('references/') && f.rel.endsWith('.md'));
  if (bodyLines > 150 && refFiles.length === 0) {
    breakdown.disclosure -= 5;
    issues.push(`SKILL.md body is ${bodyLines} lines with no references/ split`);
  } else if (refFiles.length > 0) {
    const unlinked = refFiles.filter(f => !fm.body.includes(f.rel));
    if (unlinked.length) {
      breakdown.disclosure -= 3;
      issues.push(`Unlinked reference file(s) in SKILL.md: ${unlinked.map(f => f.rel).join(', ')}`);
    }
    const longRefsNoToc = refFiles.filter(f => {
      const txt = fs.readFileSync(f.full, 'utf8');
      return txt.split(/\r?\n/).length > 100 && !/table of contents|muc luc|mục lục|^## /im.test(txt);
    });
    if (longRefsNoToc.length) {
      breakdown.disclosure -= 2;
      issues.push(`Long reference (>100 lines) missing TOC/sections: ${longRefsNoToc.map(f => f.rel).join(', ')}`);
    }
  }
  breakdown.disclosure = Math.max(0, breakdown.disclosure);

  // 4) Executability & Portability (15)
  const hardPathHits = [];
  const personalPathRe = /(?:[A-Za-z]:\\Users\\[A-Za-z0-9._-]+|\/Users\/[A-Za-z0-9._-]+|\/home\/[A-Za-z0-9._-]+)/;
  for (const f of files) {
    if (!/\.(md|mjs|js|ts|py|json|txt)$/i.test(f.rel)) continue;
    const txt = fs.readFileSync(f.full, 'utf8');
    if (personalPathRe.test(txt)) hardPathHits.push(f.rel);
  }
  if (hardPathHits.length) {
    breakdown.executability -= 8;
    const msg = `Hardcoded machine home path found in: ${hardPathHits.join(', ')}`;
    issues.push(msg);
    strictErrors.push(msg);
  }
  const jsScripts = files.filter(f => f.rel.startsWith('scripts/') && /\.(mjs|js)$/.test(f.rel));
  const lintErrors = [];
  for (const s of jsScripts) {
    const chk = lintJsFile(s.full);
    if (!chk.ok) {
      breakdown.executability -= 7;
      const msg = `JS structural error in ${s.rel}: ${chk.error}`;
      issues.push(msg);
      lintErrors.push({ file: s.rel, error: chk.error });
    }
  }
  if (jsScripts.length === 0 && bodyLines > 200 && /```(?:bash|sh|powershell|pwsh)/i.test(fm.body)) {
    breakdown.executability -= 4;
    issues.push('Long procedural skill (>200 lines with shell blocks) has no deterministic scripts/ helper');
  }
  breakdown.executability = Math.max(0, breakdown.executability);

  // 5) Field Performance (15)
  const led = ledgerSummary(skillName, storeDir);
  if (led.total === 0) {
    breakdown.fieldPerf = 12;
  } else {
    const weightedFail = (led.struggle * 0.6 + led.fail * 1.0) / led.total;
    breakdown.fieldPerf = Math.max(0, Math.round(15 * (1 - weightedFail)));
    if (led.thresholdReached) {
      issues.push(`Field ledger crossed upgrade threshold (${led.fail} fail, ${led.struggle} struggle / ${led.total} runs)`);
    }
  }

  // 6) Basic Safety Hygiene (10)
  const blockedExt = files.filter(f => /\.(ps1|bat|cmd|exe|dll|sh)$/i.test(f.rel));
  if (blockedExt.length) {
    breakdown.safety -= 4;
    const msg = `Executable/shell script(s) may be rejected by Store: ${blockedExt.map(f => f.rel).join(', ')}`;
    issues.push(msg);
    strictErrors.push(msg);
  }
  if (!fm.fields.license && !files.some(f => /^LICENSE$/i.test(f.rel))) {
    breakdown.safety -= 3;
    issues.push('Missing license field in frontmatter or LICENSE file');
  }
  const emailRe = /[A-Za-z0-9._%+-]+@(?:gmail|yahoo|outlook|hotmail)\.[A-Za-z]{2,}/i;
  const emailHits = files.filter(f => /\.(md|mjs|js|json|txt)$/i.test(f.rel) && emailRe.test(fs.readFileSync(f.full, 'utf8')));
  if (emailHits.length) {
    breakdown.safety -= 3;
    issues.push(`Personal email address found in: ${emailHits.map(f => f.rel).join(', ')}`);
  }
  breakdown.safety = Math.max(0, breakdown.safety);

  const total = Object.values(breakdown).reduce((a, b) => a + b, 0);
  const grade = total >= 90 ? 'A' : total >= 75 ? 'B' : total >= 60 ? 'C' : 'D';
  const needsUpgrade = total < 75 || led.thresholdReached;

  return {
    skill: skillName, dir: absDir, total, grade, breakdown,
    bodyLines, filesCount: files.length, scriptsCount: jsScripts.length,
    issues, strictErrors, lintErrors, ledger: led, needsUpgrade,
  };
}

export function scanAllSkills(rootDir, storeDir) {
  const absRoot = path.resolve(rootDir);
  if (!fs.existsSync(absRoot)) return [];
  const results = [];
  for (const ent of fs.readdirSync(absRoot, { withFileTypes: true })) {
    if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
    const candidate = path.join(absRoot, ent.name);
    if (!fs.existsSync(path.join(candidate, 'SKILL.md'))) continue;
    results.push(scoreSkill(candidate, storeDir));
  }
  return results.sort((a, b) => a.total - b.total);
}

// ===== Insights & Prioritized Upgrade Blueprint (P0 / P1 / P2) =====
export function buildInsights(skillDir, storeDir) {
  const sc = scoreSkill(skillDir, storeDir);
  const rows = readLedger(sc.skill, storeDir);
  const clusters = { tool_error: [], user_correction: [], other_issue: [] };
  for (const r of rows) {
    if (r.outcome === 'pass') continue;
    const txt = (r.lesson || '') + ' ' + (r.evidence || '');
    if (/tool error|ENOENT|SyntaxError|TypeError|exited with code/i.test(txt)) clusters.tool_error.push(r);
    else if (/user reported|xấu quá|sai rồi|sửa lại|rejected|not working|wrong/i.test(txt)) clusters.user_correction.push(r);
    else clusters.other_issue.push(r);
  }

  const blueprint = { P0: [], P1: [], P2: [] };
  for (const err of sc.strictErrors) blueprint.P0.push(err);
  for (const le of sc.lintErrors) blueprint.P0.push(`Fix JS syntax in ${le.file}: ${le.error}`);

  if (clusters.user_correction.length) {
    blueprint.P1.push(`Address ${clusters.user_correction.length} user correction(s) — latest: "${clusters.user_correction[clusters.user_correction.length - 1].lesson}"`);
  }
  if (clusters.tool_error.length) {
    blueprint.P1.push(`Harden scripts/instructions against ${clusters.tool_error.length} tool error(s) — latest: "${clusters.tool_error[clusters.tool_error.length - 1].lesson}"`);
  }
  if (clusters.other_issue.length) {
    blueprint.P1.push(`Review ${clusters.other_issue.length} recorded struggle/fail lesson(s) in ledger.`);
  }

  const p0Set = new Set(sc.strictErrors);
  for (const iss of sc.issues) {
    if (!p0Set.has(iss) && !iss.startsWith('Field ledger crossed') && !iss.startsWith('JS structural error')) {
      blueprint.P2.push(iss);
    }
  }

  return {
    skill: sc.skill,
    score: sc.total,
    grade: sc.grade,
    needsUpgrade: sc.needsUpgrade,
    ledgerRuns: rows.length,
    clusters: {
      tool_error: clusters.tool_error.length,
      user_correction: clusters.user_correction.length,
      other_issue: clusters.other_issue.length,
    },
    blueprint,
  };
}

// ===== Trigger Accuracy Benchmark =====
function normFold(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'when', 'use', 'your', 'about',
  'what', 'how', 'can', 'will', 'only', 'any', 'all', 'not', 'but', 'are', 'was', 'have', 'has',
  'cua', 'cho', 'khi', 'hay', 'voi', 'mot', 'cac', 'nay', 'ban', 'anh', 'em', 'giup', 'toi',
]);

export function extractTriggerProfile(skillDir) {
  const mdPath = path.join(path.resolve(skillDir), 'SKILL.md');
  const raw = fs.readFileSync(mdPath, 'utf8');
  const fm = parseFrontmatter(raw);
  const name = normFold(fm.fields.name || path.basename(skillDir));
  const descRaw = fm.fields.description || '';
  const phrases = [];
  for (const m of descRaw.matchAll(/['"]([^'"]{3,60})['"]/g)) {
    const p = normFold(m[1]);
    if (p) phrases.push(p);
  }
  const tokens = new Set(
    normFold(name + ' ' + descRaw)
      .split(' ')
      .filter(w => w.length >= 3 && !STOPWORDS.has(w)),
  );
  return { name, desc: descRaw, phrases, tokens };
}

function promptMatchesSkill(prompt, profile) {
  const p = normFold(prompt);
  if (!p) return { matched: false, reason: 'empty' };
  if (profile.name && p.includes(profile.name.replace(/-/g, ' '))) return { matched: true, reason: 'name-hit' };
  if (profile.name && p.includes(profile.name)) return { matched: true, reason: 'slug-hit' };
  for (const ph of profile.phrases) {
    if (p.includes(ph)) return { matched: true, reason: `phrase:${ph}` };
  }
  const pToks = p.split(' ').filter(w => w.length >= 3 && !STOPWORDS.has(w));
  const hits = pToks.filter(w => profile.tokens.has(w));
  if (hits.length >= 2) return { matched: true, reason: `tokens:${hits.slice(0, 3).join(',')}` };
  return { matched: false, reason: `overlap:${hits.length}` };
}

export function benchmarkSkill(skillDir, casesPath = null) {
  const absDir = path.resolve(skillDir);
  const profile = extractTriggerProfile(absDir);
  const fileToRead = casesPath ? path.resolve(casesPath) : path.join(absDir, 'benchmarks.json');
  let cases;
  let source = 'auto';
  if (fs.existsSync(fileToRead)) {
    cases = JSON.parse(fs.readFileSync(fileToRead, 'utf8'));
    source = fileToRead;
  } else {
    const autoPos = [
      `Please use ${profile.name} on my workspace`,
      ...(profile.phrases.slice(0, 3).map(ph => `Can you help me ${ph}?`)),
    ];
    cases = {
      positive: autoPos,
      negative: [
        'What is the weather in Tokyo tomorrow?',
        'Convert 250 grams of flour to cups for a cake recipe',
        'Translate good morning into Japanese',
      ],
    };
  }

  let tp = 0, fn = 0, fp = 0, tn = 0;
  const missedPositives = [], falsePositives = [];
  for (const prompt of cases.positive || []) {
    const r = promptMatchesSkill(prompt, profile);
    if (r.matched) tp++;
    else { fn++; missedPositives.push({ prompt, reason: r.reason }); }
  }
  for (const prompt of cases.negative || []) {
    const r = promptMatchesSkill(prompt, profile);
    if (r.matched) { fp++; falsePositives.push({ prompt, reason: r.reason }); }
    else tn++;
  }
  const precision = tp + fp ? tp / (tp + fp) : 1;
  const recall = tp + fn ? tp / (tp + fn) : 1;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return {
    skill: profile.name, source,
    tp, fn, fp, tn,
    precision: Number(precision.toFixed(3)),
    recall: Number(recall.toFixed(3)),
    f1: Number(f1.toFixed(3)),
    missedPositives,
    falsePositives,
  };
}

// ===== Transcript Harvester =====
const NEG_USER_RE = /(xấu quá|sai rồi|không được|ko được|bỏ đi|lỗi rồi|sửa lại|chán quá|không ok|ko ok|thất bại|not working|doesn't work|broken|wrong|fix this|failed)/i;
const ERR_TOOL_RE = /("status"\s*:\s*"error"|exited with code [1-9]|ENOENT:|SyntaxError:|TypeError:|ReferenceError:|\(Command exited with code [1-9])/;

function extractText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map(p => (typeof p === 'string' ? p : (p && (p.text || p.content)) || '')).join(' ');
  }
  return '';
}

function cleanUserText(raw) {
  let t = String(raw || '');
  t = t.replace(/Sender \(untrusted metadata\):[\s\S]*?```\s*/gi, '');
  t = t.replace(/Untrusted context \(metadata[\s\S]*$/gi, '');
  t = t.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, '');
  t = t.replace(/^\[[A-Z][a-z]{2}\s+\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s+GMT[+-]\d+\]\s*/m, '');
  return t.replace(/\s+/g, ' ').trim();
}

function messageSkillsTouched(m) {
  const touched = new Set();
  if (!m || m.role !== 'assistant' || !Array.isArray(m.content)) return touched;
  for (const part of m.content) {
    if (!part || part.type !== 'toolCall') continue;
    if (part.name === 'skills_read' && part.arguments?.name) {
      touched.add(safeSlug(part.arguments.name));
    } else if (part.name === 'read') {
      const p = String(part.arguments?.path || part.arguments?.file_path || '');
      const mm = p.match(/[\\/]skills[\\/]([A-Za-z0-9_-]+)[\\/]SKILL\.md$/i);
      if (mm) touched.add(safeSlug(mm[1]));
    }
  }
  return touched;
}

export function harvestTranscripts({ sessionsDir = defaultSessionsDir(), days = 14, dryRun = false, storeDir }) {
  if (!fs.existsSync(sessionsDir)) {
    return { sessDir: sessionsDir, days, scannedSessions: 0, discovered: [], added: 0, skippedDup: 0, dryRun };
  }
  const since = Date.now() - days * 864e5;
  const existingIds = new Set();
  const ledgerDir = path.join(storeDir, 'ledger');
  if (fs.existsSync(ledgerDir)) {
    for (const f of fs.readdirSync(ledgerDir)) {
      if (!f.endsWith('.jsonl')) continue;
      for (const l of fs.readFileSync(path.join(ledgerDir, f), 'utf8').split(/\r?\n/)) {
        try { const o = JSON.parse(l); if (o.id) existingIds.add(o.id); } catch {}
      }
    }
  }

  let scannedSessions = 0, added = 0, skippedDup = 0;
  const discovered = [];
  for (const file of fs.readdirSync(sessionsDir)) {
    if (!file.endsWith('.jsonl')) continue;
    const full = path.join(sessionsDir, file);
    const stat = fs.statSync(full);
    if (stat.mtimeMs < since) continue;
    scannedSessions++;
    const msgs = [];
    for (const line of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
      if (!line.trim()) continue;
      try { msgs.push(JSON.parse(line)); } catch {}
    }

    const sessId = file.slice(0, 8);
    for (let i = 0; i < msgs.length; i++) {
      const o = msgs[i];
      const ts = Date.parse(o.timestamp || '');
      if (Number.isFinite(ts) && ts < since) continue;
      const m = o.message;
      const skillsTouched = messageSkillsTouched(m);
      if (!skillsTouched.size) continue;

      let outcome = 'pass';
      let lesson = 'Skill executed without detected errors or user corrections.';
      let evidence = '';
      for (let j = i + 1; j < Math.min(msgs.length, i + 9); j++) {
        const nm = msgs[j]?.message;
        if (!nm) continue;
        if (nm.role === 'assistant' && messageSkillsTouched(nm).size > 0) break;
        if (nm.role === 'user') {
          const txt = cleanUserText(extractText(nm.content));
          if (txt && !txt.startsWith('Your todo list') && NEG_USER_RE.test(txt)) {
            outcome = 'fail';
            evidence = txt.slice(0, 160);
            lesson = `User reported problem after skill load: "${txt.slice(0, 110)}"`;
            break;
          }
        }
        if (nm.role === 'toolResult' || nm.role === 'tool') {
          const tName = nm.toolName || nm.name || '';
          const txt = extractText(nm.content).replace(/\s+/g, ' ').trim();
          if (tName === 'skills_read' || txt.startsWith('# Skill:') || txt.startsWith('--- name:')) continue;
          if (nm.isError === true || ERR_TOOL_RE.test(txt)) {
            if (outcome === 'pass') {
              outcome = 'struggle';
              evidence = txt.slice(0, 160);
              lesson = `Tool error encountered during skill execution: ${txt.slice(0, 110)}`;
            }
          }
        }
      }

      for (const sk of skillsTouched) {
        const id = `hv-${sessId}-${i}-${sk}`;
        if (existingIds.has(id)) { skippedDup++; continue; }
        existingIds.add(id);
        const entry = {
          id, at: o.timestamp || new Date().toISOString(), skill: sk,
          outcome, lesson, evidence, source: 'harvest', session: sessId,
        };
        discovered.push(entry);
        if (!dryRun) appendLedger(sk, entry, storeDir);
        added++;
      }
    }
  }
  return { sessDir: sessionsDir, days, scannedSessions, discovered, added, skippedDup, dryRun };
}

// ===== Staging, Verification, Apply, Rollback =====
export function stagedPaths(skillDir, storeDir, stagedOpt = null) {
  const absDir = path.resolve(skillDir);
  const slug = safeSlug(path.basename(absDir));
  const stageSlot = path.join(storeDir, 'staged', slug + '-vNext');
  return {
    absDir, slug,
    stagedDir: stagedOpt ? path.resolve(stagedOpt) : path.join(stageSlot, slug),
    metaPath: path.join(stageSlot, 'meta.json'),
  };
}

function diffManifests(before, after) {
  const added = [], modified = [], removed = [];
  for (const rel of Object.keys(after.files)) {
    if (!before.files[rel]) added.push(rel);
    else if (before.files[rel].sha256 !== after.files[rel].sha256) {
      modified.push({ file: rel, linesBefore: before.files[rel].lines, linesAfter: after.files[rel].lines });
    }
  }
  for (const rel of Object.keys(before.files)) {
    if (!after.files[rel]) removed.push(rel);
  }
  return { added, modified, removed };
}

export function stageSkill(skillDir, storeDir, stagedOpt = null) {
  const { absDir, slug, stagedDir, metaPath } = stagedPaths(skillDir, storeDir, stagedOpt);
  if (!fs.existsSync(path.join(absDir, 'SKILL.md'))) {
    throw new Error(`No SKILL.md found in ${absDir}`);
  }
  const baselineScore = scoreSkill(absDir, storeDir);
  const baselineManifest = dirManifest(absDir);
  copyDirClean(absDir, stagedDir);
  ensureDir(path.dirname(metaPath));
  const meta = {
    skill: slug, sourceDir: absDir, stagedDir,
    stagedAt: new Date().toISOString(),
    baselineScore, baselineManifest, verified: null,
  };
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
  return meta;
}

export function verifyStaged(skillDir, storeDir, stagedOpt = null) {
  const { absDir, slug, stagedDir, metaPath } = stagedPaths(skillDir, storeDir, stagedOpt);
  if (!fs.existsSync(stagedDir)) throw new Error(`Staged folder not found: ${stagedDir}. Run 'stage' first.`);
  const meta = fs.existsSync(metaPath)
    ? JSON.parse(fs.readFileSync(metaPath, 'utf8'))
    : { skill: slug, sourceDir: absDir, stagedDir, baselineScore: scoreSkill(absDir, storeDir), baselineManifest: dirManifest(absDir) };

  const newScore = scoreSkill(stagedDir, storeDir);
  const newManifest = dirManifest(stagedDir);
  const diff = diffManifests(meta.baselineManifest, newManifest);
  const scoreDelta = newScore.total - meta.baselineScore.total;

  const builtInStrictOk = newScore.strictErrors.length === 0;
  const lintErrors = newScore.lintErrors || [];
  const changedCount = diff.added.length + diff.modified.length + diff.removed.length;
  const bench = benchmarkSkill(stagedDir);
  const pass = builtInStrictOk && lintErrors.length === 0 && newScore.total >= 60;

  const verified = {
    at: new Date().toISOString(),
    pass,
    stagedHash: newManifest.treeHash,
    baselineTotal: meta.baselineScore.total,
    newTotal: newScore.total,
    scoreDelta,
    changedCount,
    diff,
    strictFormat: { ok: builtInStrictOk, errors: newScore.strictErrors },
    scriptLint: { ok: lintErrors.length === 0, errors: lintErrors },
    benchmark: { precision: bench.precision, recall: bench.recall, f1: bench.f1 },
    newIssues: newScore.issues,
  };
  meta.verified = verified;
  ensureDir(path.dirname(metaPath));
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
  return verified;
}

export function applyUpgrade(skillDir, storeDir, { approve = false, force = false, stagedOpt = null } = {}) {
  const { absDir, slug, stagedDir, metaPath } = stagedPaths(skillDir, storeDir, stagedOpt);
  if (!approve) {
    throw new Error('REFUSED: --approve flag required. Show the verify report to the owner and get explicit approval first.');
  }
  if (!fs.existsSync(stagedDir) || !fs.existsSync(metaPath)) {
    throw new Error('REFUSED: No staged & verified upgrade found. Run stage -> edit -> verify first.');
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  const v = meta.verified;
  if (!v || !v.pass) {
    throw new Error('REFUSED: Staged upgrade did not pass verify. Fix issues and re-run verify first.');
  }
  const currentHash = dirManifest(stagedDir).treeHash;
  if (currentHash !== v.stagedHash) {
    throw new Error('REFUSED: Staged files changed after verify. Re-run verify before apply.');
  }
  if (v.scoreDelta < 0 && !force) {
    throw new Error(`REFUSED: Score decreased (${v.baselineTotal} -> ${v.newTotal}). Pass --force only if owner explicitly approved.`);
  }

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupDir = path.join(storeDir, 'backups', `${slug}-${ts}`);
  copyDirClean(absDir, backupDir);
  copyDirClean(stagedDir, absDir);

  const liveHash = dirManifest(absDir).treeHash;
  if (liveHash !== currentHash) {
    throw new Error('POST-APPLY HASH MISMATCH — restore from backup: ' + backupDir);
  }
  return { ok: true, skill: slug, liveDir: absDir, backupDir, scoreBefore: v.baselineTotal, scoreAfter: v.newTotal, treeHash: liveHash };
}

export function rollbackSkill(skillDir, storeDir, backupName = null) {
  const absDir = path.resolve(skillDir);
  const slug = safeSlug(path.basename(absDir));
  const backupsRoot = path.join(storeDir, 'backups');
  if (!fs.existsSync(backupsRoot)) throw new Error('No backups directory found: ' + backupsRoot);
  let chosen;
  if (backupName) {
    chosen = path.join(backupsRoot, backupName);
  } else {
    const matches = fs.readdirSync(backupsRoot).filter(n => n.startsWith(slug + '-')).sort().reverse();
    if (!matches.length) throw new Error(`No backups found for skill '${slug}' in ${backupsRoot}`);
    chosen = path.join(backupsRoot, matches[0]);
  }
  if (!fs.existsSync(chosen)) throw new Error('Backup not found: ' + chosen);
  copyDirClean(chosen, absDir);
  return { ok: true, skill: slug, restoredFrom: chosen, liveDir: absDir, treeHash: dirManifest(absDir).treeHash };
}

// ===== CLI Runner =====
function isMain() {
  return process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
}

if (isMain()) {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'help';
  const opt = (name, fallback = null) => { const i = args.indexOf('--' + name); return i > -1 && i + 1 < args.length ? args[i + 1] : fallback; };
  const hasFlag = name => args.includes('--' + name);
  const positional = (idx = 1) => {
    const pos = [];
    for (let i = 0; i < args.length; i++) {
      if (args[i].startsWith('--')) {
        const k = args[i].slice(2);
        if (!['json', 'dry-run', 'approve', 'force'].includes(k)) i++;
        continue;
      }
      pos.push(args[i]);
    }
    return pos[idx] || null;
  };
  const JSON_OUT = hasFlag('json');
  const storeDir = resolveStoreDir(opt('store'), opt('ws'));

  const printScore = r => {
    if (JSON_OUT) return console.log(JSON.stringify(r, null, 2));
    const b = r.breakdown;
    console.log(`# Skill Apotheosis score: ${r.skill} — ${r.total}/100 (Grade ${r.grade})${r.needsUpgrade ? ' [NEEDS UPGRADE]' : ''}`);
    console.log(`  Format/Load: ${b.format}/25 | Trigger: ${b.trigger}/20 | Disclosure: ${b.disclosure}/15 | Exec: ${b.executability}/15 | Field: ${b.fieldPerf}/15 | Safety: ${b.safety}/10`);
    console.log(`  Files: ${r.filesCount} (scripts: ${r.scriptsCount}), SKILL.md body: ${r.bodyLines} lines, Ledger: ${r.ledger.total} runs (${r.ledger.pass} pass / ${r.ledger.struggle} struggle / ${r.ledger.fail} fail)`);
    if (r.issues.length) { console.log('  Issues:'); r.issues.forEach(i => console.log('   - ' + i)); }
    else console.log('  Issues: none');
  };

  const printScanList = (title, list) => {
    if (JSON_OUT) return console.log(JSON.stringify(list, null, 2));
    console.log(`# ${title} (${list.length} skills)\n`);
    if (!list.length) return console.log('  (none)');
    for (const r of list) {
      const tag = r.needsUpgrade ? '[UPGRADE]' : '[OK]     ';
      const topIssue = r.issues[0] ? ` — ${r.issues[0]}` : '';
      console.log(`  ${String(r.total).padStart(3)}/100 (${r.grade}) ${tag} ${r.skill.padEnd(28)} ledger:${r.ledger.struggle}s/${r.ledger.fail}f${topIssue}`);
    }
  };

  try {
    if (cmd === 'score') {
      const target = positional(1);
      if (!target) throw new Error('Usage: apotheosis.mjs score <skill-dir>');
      printScore(scoreSkill(target, storeDir));
    } else if (cmd === 'scan-all') {
      const root = positional(1) || defaultSkillsRoot(opt('ws'));
      printScanList(`Skill Apotheosis scan-all (${root})`, scanAllSkills(root, storeDir));
    } else if (cmd === 'insights') {
      const target = positional(1);
      if (!target) throw new Error('Usage: apotheosis.mjs insights <skill-dir>');
      const ins = buildInsights(target, storeDir);
      if (JSON_OUT) console.log(JSON.stringify(ins, null, 2));
      else {
        console.log(`# Skill Apotheosis insights: ${ins.skill} (${ins.score}/100, Grade ${ins.grade}, ${ins.ledgerRuns} ledger runs)`);
        console.log(`  Failure clusters: tool_error=${ins.clusters.tool_error}, user_correction=${ins.clusters.user_correction}, other=${ins.clusters.other_issue}`);
        for (const p of ['P0', 'P1', 'P2']) {
          console.log(`  ${p}: ${ins.blueprint[p].length ? '' : 'none'}`);
          ins.blueprint[p].forEach(x => console.log('   - ' + x));
        }
      }
    } else if (cmd === 'benchmark') {
      const target = positional(1);
      if (!target) throw new Error('Usage: apotheosis.mjs benchmark <skill-dir> [--cases <file.json>]');
      const bm = benchmarkSkill(target, opt('cases'));
      if (JSON_OUT) console.log(JSON.stringify(bm, null, 2));
      else {
        console.log(`# Skill Apotheosis trigger benchmark: ${bm.skill} (source: ${bm.source})`);
        console.log(`  Precision: ${(bm.precision * 100).toFixed(1)}% | Recall: ${(bm.recall * 100).toFixed(1)}% | F1: ${(bm.f1 * 100).toFixed(1)}%  (TP=${bm.tp} FN=${bm.fn} FP=${bm.fp} TN=${bm.tn})`);
        if (bm.missedPositives.length) console.log('  Missed positives:', bm.missedPositives.map(x => x.prompt).join(' | '));
        if (bm.falsePositives.length) console.log('  False positives:', bm.falsePositives.map(x => x.prompt).join(' | '));
      }
    } else if (cmd === 'log') {
      const res = logLesson({ skill: opt('skill'), outcome: opt('outcome'), lesson: opt('lesson', ''), evidence: opt('evidence', ''), storeDir });
      if (JSON_OUT) console.log(JSON.stringify(res, null, 2));
      else {
        console.log(`Logged [${res.entry.outcome}] for '${res.entry.skill}' -> ${res.ledgerFile} (total=${res.summary.total}, struggle=${res.summary.struggle}, fail=${res.summary.fail})`);
        if (res.summary.thresholdReached) console.log(`UPGRADE_THRESHOLD_REACHED: '${res.entry.skill}' crossed threshold — consider proposing an upgrade to the owner.`);
      }
    } else if (cmd === 'harvest') {
      const res = harvestTranscripts({ sessionsDir: opt('sessions', defaultSessionsDir()), days: Number(opt('days', 14)), dryRun: hasFlag('dry-run'), storeDir });
      if (JSON_OUT) console.log(JSON.stringify(res, null, 2));
      else {
        console.log(`# Skill Apotheosis harvest (${res.days}d, ${res.scannedSessions} sessions${res.dryRun ? ', DRY-RUN' : ''})`);
        console.log(`  Added: ${res.added} new skill run(s) | Skipped duplicates: ${res.skippedDup}`);
        for (const d of res.discovered.slice(-15)) {
          console.log(`  - [${d.outcome.padEnd(8)}] ${d.skill.padEnd(24)} (${d.session}) ${d.lesson.slice(0, 90)}`);
        }
      }
    } else if (cmd === 'propose') {
      const root = positional(1) || defaultSkillsRoot(opt('ws'));
      printScanList(`Skill Apotheosis upgrade candidates (${root})`, scanAllSkills(root, storeDir).filter(r => r.needsUpgrade));
    } else if (cmd === 'stage') {
      const target = positional(1);
      if (!target) throw new Error('Usage: apotheosis.mjs stage <skill-dir>');
      const meta = stageSkill(target, storeDir, opt('staged'));
      if (JSON_OUT) console.log(JSON.stringify(meta, null, 2));
      else {
        console.log(`Staged '${meta.skill}' -> ${meta.stagedDir}`);
        console.log(`Baseline score: ${meta.baselineScore.total}/100 (Grade ${meta.baselineScore.grade})`);
        console.log('Next: research free improvements, edit ONLY the staged copy, then run: verify <skill-dir>');
      }
    } else if (cmd === 'verify') {
      const target = positional(1);
      if (!target) throw new Error('Usage: apotheosis.mjs verify <skill-dir>');
      const v = verifyStaged(target, storeDir, opt('staged'));
      if (JSON_OUT) console.log(JSON.stringify(v, null, 2));
      else {
        console.log(`# Skill Apotheosis verify — ${v.pass ? 'PASS' : 'FAIL'}`);
        console.log(`  Score: ${v.baselineTotal} -> ${v.newTotal} (${v.scoreDelta >= 0 ? '+' : ''}${v.scoreDelta})`);
        console.log(`  Changes: +${v.diff.added.length} added, ~${v.diff.modified.length} modified, -${v.diff.removed.length} removed`);
        console.log(`  Built-in strict format: ${v.strictFormat.ok ? 'VALID' : 'FAIL (' + v.strictFormat.errors.join('; ') + ')'}`);
        console.log(`  JS lexer lint: ${v.scriptLint.ok ? 'OK' : v.scriptLint.errors.length + ' error(s)'} | Trigger F1: ${(v.benchmark.f1 * 100).toFixed(1)}%`);
        if (v.newIssues.length) { console.log('  Remaining issues:'); v.newIssues.forEach(i => console.log('   - ' + i)); }
        if (v.pass) console.log('  Ready for owner review. Apply ONLY after owner approves: apply <skill-dir> --approve');
      }
      if (!v.pass) process.exit(1);
    } else if (cmd === 'apply') {
      const target = positional(1);
      if (!target) throw new Error('Usage: apotheosis.mjs apply <skill-dir> --approve');
      const res = applyUpgrade(target, storeDir, { approve: hasFlag('approve'), force: hasFlag('force'), stagedOpt: opt('staged') });
      if (JSON_OUT) console.log(JSON.stringify(res, null, 2));
      else {
        console.log(`APPLIED '${res.skill}' (${res.scoreBefore} -> ${res.scoreAfter})`);
        console.log(`Backup saved: ${res.backupDir}`);
        console.log('If this skill is protected by file-guard, ask the owner to review and re-sign the baseline.');
      }
    } else if (cmd === 'rollback') {
      const target = positional(1);
      if (!target) throw new Error('Usage: apotheosis.mjs rollback <skill-dir> [--backup <name>]');
      const res = rollbackSkill(target, storeDir, opt('backup'));
      if (JSON_OUT) console.log(JSON.stringify(res, null, 2));
      else console.log(`ROLLED BACK '${res.skill}' from ${res.restoredFrom}`);
    } else {
      console.log('Skill Apotheosis commands: score | scan-all | insights | benchmark | log | harvest | propose | stage | verify | apply --approve | rollback');
    }
  } catch (err) {
    if (JSON_OUT) console.log(JSON.stringify({ ok: false, error: err.message }));
    else console.error('ERROR:', err.message);
    process.exit(2);
  }
}
