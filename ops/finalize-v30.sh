#!/usr/bin/env bash
# v30 一键收尾：语法检查 → 测试 → 提交推送 → 部署 → 线上验证。
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$HERE")"
cd "$ROOT"

step() { printf '\n===== [%s] %s =====\n' "$1" "$2"; }

step 1/6 '语法检查'
node --check server.mjs
node --check public/app.js
node --check public/sw.js
node --check scripts/sync-notion.mjs
node --check scripts/import-from-xhs.mjs
bash -n ops/deploy.sh
echo '语法检查通过'

step 2/6 '运行测试'
npm test

step 3/6 'git 提交并推送'
git add -A
if git diff --cached --quiet; then echo '没有待提交的改动'; else
  git commit -m "fix(v30): repair legacy shares, custom dual names, instant duplicate check

- auto-resolve real place names for all legacy short-link contributions on startup
- add admin-configured name1/name2 joined with ‖ and @ place name
- add edit entry on list cards for admins/co-admins
- add GET /api/places/duplicate and return original item on 409"
fi
git push origin main

step 4/6 '准备 NAS sudo 凭据'
if [ -n "${N150P_PW:-}" ]; then echo '使用已设置的 N150P_PW';
elif [ -f "/Users/elvis/Documents/New OpenCode Project/AGENTS.md" ]; then
  export N150P_PW="$(sed -n '365s/.*sudo 密码 `\([^`]*\)`.*/\1/p' '/Users/elvis/Documents/New OpenCode Project/AGENTS.md')"
  [ -n "$N150P_PW" ] || { echo '未能读取 sudo 密码'; exit 1; }
else echo '请 export N150P_PW'; exit 1; fi

step 5/6 '部署到 NAS'
bash ops/deploy.sh

step 6/6 '线上验证'
echo '--- 版本号（应为 ?v=30）---'
curl -s -m 20 https://cm.caishen.today/ | grep -o '?v=[0-9]*' | sort -u || echo '(缓存中，稍后重试)'
echo '--- healthz ---'
curl -s -m 20 https://cm.caishen.today/healthz; echo
echo '--- 查重接口（未登录应为 401）---'
curl -s -o /dev/null -w '%{http_code}\n' -m 20 'https://cm.caishen.today/api/places/duplicate?mapsUrl=https%3A%2F%2Fmaps.app.goo.gl%2Ftest'

printf '\n===== 收尾完成 =====\n'
