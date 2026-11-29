#!/usr/bin/env node
// 历史贡献记录补齐：用 wget 跟随 Google 短链解析真实店名，写回 NAS 标准库。
// 容器内有 wget、没有 curl；node fetch 对 Google 短链不稳定，因此优先用 wget。
// 用法：node scripts/repair-contributions.mjs [--runtime-dir <path>] [--dry-run]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { shortPlaceName } from './place-taxonomy.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const argValue = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
const runtimeDir = argValue('--runtime-dir') || process.env.RUNTIME_DIR || path.join(root, 'runtime');
const dryRun = args.includes('--dry-run');
const file = path.join(runtimeDir, 'place-contributions.json');
const reasons = /^(朋友推荐|推荐|环境好|性价比|必吃|温泉|桌游|冷浴\+游泳|隐藏宝藏|适合办公|亲子|看日落|自然)$/;
const clean = value => String(value || '').replace(/\s+/g, ' ').trim();

// 用 wget -S 抓取重定向链，从 stderr 的 Location 行取最后一个地址。
function resolveUrl(url) {
  try {
    execFileSync('wget', ['-S', '-O', '/dev/null', '-T', '20', url], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    const stderr = String(error.stderr || ''), locations = [...stderr.matchAll(/Location:\s*(\S+)/gi)].map(m => m[1]);
    if (locations.length) return locations.at(-1);
  }
  return url;
}

function nameFromQuery(raw) {
  const parts = clean(raw).split(',').map(clean).filter(Boolean), head = parts[0] || '';
  const thai = head.match(/[\p{Script=Thai}][\p{Script=Thai}\d\s]*[\p{Script=Thai}\d]/gu) || [];
  const meaningful = thai.map(x => clean(x)).filter(x => Array.from(x).length >= 3 && !/^(เชียงใหม่|จังหวัด|อำเภอ|ตำบล|ถนน|หมู่)/u.test(x));
  if (meaningful.length) return shortPlaceName(meaningful.join(' ').slice(0, 40));
  const candidate = parts.find(x => /[\p{L}]/u.test(x) && !/^[\d\s]+$/.test(x)) || head;
  return shortPlaceName(candidate.replace(/^[A-Z0-9]{3,5}\s+\d[A-Z0-9]\s+/i, ''));
}

function queryFromResolved(url) {
  try { return new URL(url).searchParams.get('q') || ''; } catch { return ''; }
}

function needsRepair(row) {
  const raw = clean(row.placeName), reason = clean(row.reasonTag);
  return !raw || raw === reason || reasons.test(raw);
}

const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
let resolved = 0, unresolved = 0, kept = 0;
for (const row of rows) {
  if (row.status === 'removed') continue;
  if (!needsRepair(row)) { kept++; continue; }
  const finalUrl = resolveUrl(row.mapsUrl);
  let q = queryFromResolved(finalUrl);
  let found = nameFromQuery(q);
  if (!found) {
    try { found = nameFromQuery(decodeURIComponent(new URL(finalUrl).pathname).match(/\/place\/([^/]+)/)?.[1]?.replaceAll('+', ' ') || ''); } catch {}
  }
  if (found && found !== '未命名地点') {
    row.placeName = found;
    row.repairedAt = new Date().toISOString();
    row.repairSource = 'nas-wget';
    resolved++;
    console.log(`FIX ${row.id.slice(0, 8)} => ${found}`);
  } else { unresolved++; console.log(`SKIP ${row.id.slice(0, 8)} (无法解析)`); }
}
if (!dryRun) {
  const backup = `${file}.bak-${Date.now()}`;
  fs.copyFileSync(file, backup);
  fs.writeFileSync(file, JSON.stringify(rows, null, 2));
}
console.log(`完成：总 ${rows.length} 条，解析 ${resolved} 条，跳过 ${unresolved} 条，保留 ${kept} 条${dryRun ? '（dry-run 未写回）' : ''}`);
