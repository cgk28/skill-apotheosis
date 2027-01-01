#!/usr/bin/env node
// Pure in-process end-to-end self-test for Skill Apotheosis (HOAN THAN) v1.1.1.
// Zero subprocesses, zero env reads, zero writes outside the skill directory.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  lintJsSource, lintJsFile, scoreSkill, scanAllSkills, buildInsights,
  benchmarkSkill, logLesson, harvestTranscripts, stageSkill, verifyStaged,
  applyUpgrade, rollbackSkill,
} from './hoan-than.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.resolve(here, '..');
const tmp = path.join(skillRoot, '.test-tmp-' + Date.now().toString(36));
const store = path.join(tmp, 'store');
const skillsRoot = path.join(tmp, 'skills');
const weakDir = path.join(skillsRoot, 'demo-weak');
const sessionsDir = path.join(tmp, 'sessions');

let fail = 0, total = 0;
function check(name, cond, summary = '') {
  total++;
  if (!cond) { fail++; console.log(`FAIL ${name}: ${summary}`); }
  else console.log(`PASS ${name}${summary ? ' — ' + summary : ''}`);
}

try {
  fs.mkdirSync(weakDir, { recursive: true });
  fs.mkdirSync(sessionsDir, { recursive: true });

  // 1) Regex + nested template literal JS lexer accuracy (zero false positives on self + catches broken JS)
  const selfLint = lintJsFile(path.join(here, 'hoan-than.mjs'));
  const complexJs = [
    'const re = /[)\\]}]/g;',
    'const x = 10 / 2;',
    'const msg = `val=${({ a: [1, 2] }).a.length}`;',
    'if (re.test(msg)) { console.log(x / 2); }',
  ].join('\n');
  const complexOk = lintJsSource(complexJs).ok;
  const brokenCaught = !lintJsSource('function bad() { const a = [1, 2; }').ok;
  check('lexer-regex-and-templates', selfLint.ok && complexOk && brokenCaught, `selfLint=${selfLint.ok}, regex+tpl=${complexOk}, catchesBroken=${brokenCaught}`);

  // 2) score weak skill
  const fakeHomePath = ['C:', 'Users', 'demo-user', 'work'].join('\\');
  const weakSkillMd = [
    '---',
    'name: demo-weak',
    'description: Bad: unquoted colon short',
    '---',
    '# Demo Weak',
    '## When to use',
    'Use this sometimes.',
    'Run from ' + fakeHomePath,
  ].join('\n') + '\n';
  fs.writeFileSync(path.join(weakDir, 'SKILL.md'), weakSkillMd, 'utf8');
  fs.writeFileSync(path.join(weakDir, 'README.md'), '# Extraneous readme\n', 'utf8');

  const sc1 = scoreSkill(weakDir, store);
  check('score-weak-skill', sc1.total < 60 && sc1.needsUpgrade === true && sc1.issues.length >= 4, `score=${sc1.total}/100 (Grade ${sc1.grade}), issues=${sc1.issues.length}`);

  // 3) log lessons + threshold + propose + insights P0/P1/P2
  logLesson({ skill: 'demo-weak', outcome: 'pass', lesson: 'Worked on trivial input', storeDir: store });
  logLesson({ skill: 'demo-weak', outcome: 'struggle', lesson: 'Tool error ENOENT on missing file', storeDir: store });
  logLesson({ skill: 'demo-weak', outcome: 'fail', lesson: 'User reported output was wrong', storeDir: store });
  const log4 = logLesson({ skill: 'demo-weak', outcome: 'fail', lesson: 'Output rejected by user', storeDir: store });
  check('log-threshold', log4.summary.thresholdReached === true && log4.summary.fail === 2, `runs=${log4.summary.total}, fail=${log4.summary.fail}, thresholdReached=true`);

  const prop = scanAllSkills(skillsRoot, store).filter(r => r.needsUpgrade);
  check('propose-flags-weak', prop.length === 1 && prop[0].skill === 'demo-weak', `flagged=${prop.length} (${prop[0]?.skill})`);

  const ins = buildInsights(weakDir, store);
  check(
    'insights-blueprint',
    ins.blueprint.P0.length >= 2 && ins.blueprint.P1.length >= 2 && ins.clusters.tool_error === 1 && ins.clusters.user_correction === 2,
    `P0=${ins.blueprint.P0.length}, P1=${ins.blueprint.P1.length}, P2=${ins.blueprint.P2.length}`,
  );

  // 4) harvest + deduplication
  const now = new Date().toISOString();
  const transcript = [
    { timestamp: now, message: { role: 'assistant', content: [{ type: 'toolCall', name: 'skills_read', arguments: { name: 'demo-alpha' } }] } },
    { timestamp: now, message: { role: 'toolResult', content: '{"status":"error","error":"ENOENT: file missing"}' } },
    { timestamp: now, message: { role: 'assistant', content: [{ type: 'toolCall', name: 'skills_read', arguments: { name: 'demo-beta' } }] } },
    { timestamp: now, message: { role: 'user', content: 'xấu quá sửa lại giúp anh' } },
  ].map(x => JSON.stringify(x)).join('\n') + '\n';
  fs.writeFileSync(path.join(sessionsDir, 'test1234.jsonl'), transcript, 'utf8');

  const hv1 = harvestTranscripts({ sessionsDir, days: 7, dryRun: false, storeDir: store });
  const hv2 = harvestTranscripts({ sessionsDir, days: 7, dryRun: false, storeDir: store });
  const hvOk =
    hv1.added === 2 &&
    hv1.discovered.some(d => d.skill === 'demo-alpha' && d.outcome === 'struggle') &&
    hv1.discovered.some(d => d.skill === 'demo-beta' && d.outcome === 'fail') &&
    hv2.added === 0 && hv2.skippedDup === 2;
  check('harvest-and-dedup', hvOk, `run1 added=${hv1.added} (struggle+fail), run2 skippedDup=${hv2.skippedDup}`);

  // 5) stage + refuse apply without --approve
  const st = stageSkill(weakDir, store);
  check('stage-isolates', fs.existsSync(path.join(st.stagedDir, 'SKILL.md')) && fs.readFileSync(path.join(weakDir, 'SKILL.md'), 'utf8') === weakSkillMd, `staged in ${path.basename(path.dirname(st.stagedDir))}/${path.basename(st.stagedDir)}`);

  let noApproveErr = '';
  try { applyUpgrade(weakDir, store, { approve: false }); } catch (e) { noApproveErr = e.message; }
  check('apply-refuses-without-approve', /--approve/.test(noApproveErr), 'refused missing --approve');

  // 6) rewrite staged skill cleanly -> benchmark trigger accuracy -> verify -> tamper guard -> re-verify -> apply -> rollback
  fs.unlinkSync(path.join(st.stagedDir, 'README.md'));
  const strongSkillMd = [
    '---',
    'name: demo-weak',
    'description: "Clean, verified demo skill that runs a deterministic helper script for invoice reconciliation. Use when asked to \'reconcile invoices\', \'demo-weak\', or verify ledger totals."',
    'license: MIT',
    'metadata:',
    '  version: "2.0.0"',
    '---',
    '',
    '# Demo Upgraded',
    '',
    'Run `node scripts/helper.mjs` for deterministic output.',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(st.stagedDir, 'SKILL.md'), strongSkillMd, 'utf8');
  fs.mkdirSync(path.join(st.stagedDir, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(st.stagedDir, 'scripts', 'helper.mjs'), 'const re = /[)\\]}]/; console.log(re.test("ok"));\n', 'utf8');

  const casesFile = path.join(tmp, 'bench.json');
  fs.writeFileSync(casesFile, JSON.stringify({
    positive: ['Please reconcile invoices for Q4', 'Run demo-weak on this ledger'],
    negative: ['What is the weather in Hanoi?', 'Cook a bowl of pho'],
  }), 'utf8');
  const bm = benchmarkSkill(st.stagedDir, casesFile);
  check('trigger-benchmark', bm.precision === 1 && bm.recall === 1 && bm.f1 === 1, `precision=${bm.precision}, recall=${bm.recall}, f1=${bm.f1}`);

  const vf1 = verifyStaged(weakDir, store);
  check('verify-pass-and-improves', vf1.pass === true && vf1.scoreDelta >= 30 && vf1.strictFormat.ok && vf1.scriptLint.ok, `score ${vf1.baselineTotal} -> ${vf1.newTotal} (+${vf1.scoreDelta}), strict=VALID, f1=${vf1.benchmark.f1}`);

  fs.appendFileSync(path.join(st.stagedDir, 'scripts', 'helper.mjs'), '// edit after verify\n');
  let tamperErr = '';
  try { applyUpgrade(weakDir, store, { approve: true }); } catch (e) { tamperErr = e.message; }
  check('apply-refuses-post-verify-tamper', /changed after verify/i.test(tamperErr), 'refused post-verify tamper');

  const vf2 = verifyStaged(weakDir, store);
  check('reverify-pass', vf2.pass === true, `re-verified hash=${vf2.stagedHash.slice(0, 10)}`);

  const ap = applyUpgrade(weakDir, store, { approve: true });
  const liveUpgraded = fs.readFileSync(path.join(weakDir, 'SKILL.md'), 'utf8') === strongSkillMd && !fs.existsSync(path.join(weakDir, 'README.md'));
  check('apply-swaps-and-backs-up', ap.ok === true && liveUpgraded && fs.existsSync(ap.backupDir), `applied + backup=${path.basename(ap.backupDir)}`);

  const rb = rollbackSkill(weakDir, store);
  const liveRestored = fs.readFileSync(path.join(weakDir, 'SKILL.md'), 'utf8') === weakSkillMd && fs.existsSync(path.join(weakDir, 'README.md'));
  check('rollback-restores-original', rb.ok === true && liveRestored, 'restored original byte-for-byte');

  // 15) Self-grade check on this repo itself (allows repo README.md at GitHub root, zero lint/safety errors)
  const selfScore = scoreSkill(skillRoot, store);
  check('self-score-healthy', selfScore.total >= 85 && selfScore.lintErrors.length === 0, `selfScore=${selfScore.total}/100 (Grade ${selfScore.grade}), lintErrors=${selfScore.lintErrors.length}`);

  console.log(`\nSUMMARY: ${total - fail}/${total} checks PASSED (in-process, zero child_process).`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

process.exit(fail ? 1 : 0);
