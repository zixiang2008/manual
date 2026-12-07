import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const port = 31991, base = `http://127.0.0.1:${port}`;
const pinHash = 'scrypt:c047ea85505a288e348fc8be58ef1e2a:063ac9dc71947687a07919a78e1726a9b0907a624170b64d9c2d5c532360a1b43796996c8c3d9f412565ed42f7326259049e63a30b8d97f6c840ff50c175da8e';
const runtime = mkdtempSync(path.join(tmpdir(), 'cm-life-test-'));
let processHandle, adminCookie, friendCookie;

async function post(url, body, cookie = '') { return fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }); }
async function startServer() { processHandle = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(port), SESSION_SECRET: 'test-secret-long-enough', RUNTIME_DIR: runtime, AUDIT_LOG: path.join(runtime, 'audit.ndjson'), PIN_USERS_JSON: JSON.stringify([{ id: 'admin', name: '管理员', pinHash, admin: true }]) }, stdio: 'ignore' }); for (let i = 0; i < 30; i++) { try { if ((await fetch(base + '/healthz')).ok) return; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error('server did not start'); }
test.before(startServer);
test.after(() => processHandle?.kill());

test('protected data requires a session', async () => { assert.equal((await fetch(base + '/api/places')).status, 401); });
test('login validates PIN and creates a secure session', async () => { assert.equal((await post('/api/login', { user: 'admin', pin: '9999' })).status, 401); const response = await post('/api/login', { user: 'admin', pin: '1234' }); assert.equal(response.status, 200); adminCookie = response.headers.get('set-cookie'); assert.match(adminCookie, /HttpOnly/); });
test('administrators can configure and inspect bot import settings', async () => { const response = await post('/api/admin/bot/token', { token: 'bot-test-token-123' }, adminCookie); assert.equal(response.status, 200); const body = await response.json(); assert.equal(body.configured, true); assert.equal(body.token, 'bot-test-token-123'); assert.equal(body.endpoint, '/api/bot/places'); assert.ok(body.authHeaders.some(header => header.includes('X-Bot-Token'))); const overview = await fetch(base + '/api/admin/overview', { headers: { cookie: adminCookie } }); assert.equal((await overview.json()).bot.token, 'bot-test-token-123'); });
test('a cached place permalink fills a missing map while failed snapshots do not', async () => {
  const response = await fetch(base + '/api/places', { headers: { cookie: adminCookie } });
  const { items } = await response.json();
  assert.match(items.find(item => item.id === '309be1e3471d80edbf33fa19cc499166').maps[0], /^https:\/\/www\.google\.com\/maps\/place\//);
  assert.deepEqual(items.find(item => item.id === '2d1be1e3471d8075a96ae4668d6271c2').maps, []);
});
test('public share links remain readable without a session', async () => {
  const response = await fetch(base + '/api/places/309be1e3471d80edbf33fa19cc499166/share', {
    method: 'POST', headers: { cookie: adminCookie }
  });
  assert.equal(response.status, 200);
  const { url } = await response.json();
  const shared = await fetch(base + new URL(url).pathname);
  assert.equal(shared.status, 200);
  assert.match(await shared.text(), /og:title/);
});
test('bot adds searchable places, rejects duplicates, and validates tokens', async () => { const headers = { 'content-type': 'application/json', 'x-bot-token': 'bot-test-token-123' }; const payload = { mapsUrl: 'https://www.google.com/maps/place/Bot+Cafe/@18.8,98.9,17z', title: 'Bot 测试咖啡', placeName: 'Bot 测试咖啡', reasonTag: '自动添加', category: '咖啡', address: '宁曼路', sourceUrl: 'https://www.xiaohongshu.com/explore/abc', externalId: 'xhs-abc', description: '来自 MausBot 的测试' }; const response = await fetch(base + '/api/bot/places', { method: 'POST', headers, body: JSON.stringify(payload) }); assert.equal(response.status, 201); const body = await response.json(); assert.equal(body.item.name, 'Bot 测试咖啡'); const places = await fetch(base + '/api/places', { headers: { cookie: adminCookie } }); const item = (await places.json()).items.find(x => x.id === body.importId); assert.ok(item); assert.ok(item.searchText.includes('Bot 测试咖啡')); const duplicate = await fetch(base + '/api/bot/places', { method: 'POST', headers, body: JSON.stringify(payload) }); assert.equal(duplicate.status, 409); const status = await fetch(base + '/api/bot/status', { headers: { 'x-bot-token': 'bot-test-token-123' } }); assert.equal(status.status, 200); const unauthorized = await fetch(base + '/api/bot/places', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); assert.equal(unauthorized.status, 401); });
test('live place endpoint serves browser snapshots and fails softly for unavailable rows', async () => { const places = await fetch(base + '/api/places', { headers: { cookie: adminCookie } }); const items = (await places.json()).items; const guideItem = items.find(x => !x.community); const available = await fetch(base + `/api/places/${guideItem.id}/live`, { headers: { cookie: adminCookie } }); assert.equal(available.status, 200); const availableBody = await available.json(); assert.equal(availableBody.available, true); assert.equal(availableBody.provider, 'Google Maps browser snapshot'); const missing = items.find(item => item.id === '2d1be1e3471d8075a96ae4668d6271c2'); const unavailable = await fetch(base + `/api/places/${missing.id}/live`, { headers: { cookie: adminCookie } }); assert.equal(unavailable.status, 200); assert.deepEqual(await unavailable.json(), { available: false, reason: 'google_maps_link_missing' }); });
test('administrators can update displayed place data without rewriting source data', async () => { const before = await fetch(base + '/api/places', { headers: { cookie: adminCookie } }); const target = (await before.json()).items.find(x => !x.community); const update = await fetch(base + `/api/places/${encodeURIComponent(target.id)}`, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: adminCookie }, body: JSON.stringify({ displayName: '社区维护 // 测试店 // 咖啡', memoryKeyword: '社区维护', category: '古城咖啡', tags: ['咖啡', '安静'], description: '由管理员共同维护的展示说明。', phone: '081-234-5678', website: 'https://example.com', openingHours: ['星期一：08:00–18:00', '星期三：休息'], mapsUrl: 'https://www.google.com/maps/place/Community+Maintained', photos: ['https://example.com/photo.jpg'] }) }); assert.equal(update.status, 200); const body = await update.json(); assert.equal(body.item.contact.phone, '081-234-5678'); assert.equal(body.item.maintainedBy, '管理员'); const after = await fetch(base + '/api/places', { headers: { cookie: adminCookie } }); const edited = (await after.json()).items.find(item => item.id === target.id); assert.equal(edited.displayName, '社区维护 // 测试店 // 咖啡'); assert.equal(edited.detailCategory, '古城咖啡'); assert.deepEqual(edited.contact.openingHours, ['星期一：08:00–18:00', '星期三：休息']); });
test('admin creates an authorization code and a friend registers', async () => { const codeResponse = await post('/api/admin/codes', { label: '测试邀请', maxUses: 1 }, adminCookie); assert.equal(codeResponse.status, 201); const code = (await codeResponse.json()).code; const register = await post('/api/register', { user: '小明', name: '小明', pin: '5678', code }); assert.equal(register.status, 201); friendCookie = register.headers.get('set-cookie'); const reused = await post('/api/register', { user: '小红', name: '小红', pin: '5678', code }); assert.equal(reused.status, 403); });
test('ordinary members cannot view bot settings', async () => { assert.equal((await fetch(base + '/api/admin/bot/settings', { headers: { cookie: friendCookie } })).status, 403); });
test('ordinary members cannot edit displayed place data', async () => { const places = await fetch(base + '/api/places', { headers: { cookie: friendCookie } }); const target = (await places.json()).items.find(x => !x.community); const response = await fetch(base + `/api/places/${encodeURIComponent(target.id)}`, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: friendCookie }, body: JSON.stringify({ displayName: '不应保存', category: '咖啡' }) }); assert.equal(response.status, 403); });
test('members can share unique places, earn stars, and become co-administrators', async () => { const codeResponse = await post('/api/admin/codes', { label: '分享测试', maxUses: 1 }, adminCookie); const code = (await codeResponse.json()).code; const registration = await post('/api/register', { user: '分享者', name: '分享者', pin: '2468', code }); assert.equal(registration.status, 201); const cookie = registration.headers.get('set-cookie'); let lastBody; for (let i = 1; i <= 6; i++) { const response = await post('/api/contributions', { mapsUrl: `https://www.google.com/maps/place/Test+Place+${i}/@18.${7000 + i},98.${9000 + i},17z`, reasonTag: i === 1 ? '环境好' : `推荐${i}`, category: '咖啡', showSharer: i === 1, description: '适合朋友见面。', photos: i === 1 ? ['data:image/png;base64,iVBORw0KGgo='] : [] }, cookie); assert.equal(response.status, 201); lastBody = await response.json(); assert.equal(lastBody.user.stars, i * 5); } assert.equal(lastBody.user.admin, true); assert.equal(lastBody.user.coAdmin, true); assert.equal(lastBody.promoted, true); const duplicate = await post('/api/contributions', { mapsUrl: 'https://www.google.com/maps/place/Test+Place+1/@18.7001,98.9001,17z', reasonTag: '重复', category: '咖啡', showSharer: false }, cookie); assert.equal(duplicate.status, 409); const invalidCategory = await post('/api/contributions', { mapsUrl: 'https://www.google.com/maps/place/Another+Place/@18.8,98.8,17z', reasonTag: '很好', category: '超过四个字', showSharer: false }, cookie); assert.equal(invalidCategory.status, 400); const places = await fetch(base + '/api/places', { headers: { cookie } }); const items = (await places.json()).items; const shared = items.find(item => item.id === lastBody.item.id); assert.ok(shared); assert.equal(shared.contributor, null); assert.equal(shared.name, 'Test Place 6'); assert.ok(shared.searchText.includes('Test Place 6')); assert.ok(shared.location && Number.isFinite(shared.location.lat)); assert.ok(items.some(item => item.contributor?.name === '分享者')); const media = await fetch(base + items.find(item => item.community && item.cover)?.cover, { headers: { cookie } }); assert.equal(media.status, 200); });
test('short-link shares stay searchable when a place name is supplied', async () => { const response = await post('/api/contributions', { mapsUrl: 'https://maps.app.goo.gl/SearchableShortLink', placeName: '总统府咖啡', reasonTag: '必吃', category: '咖啡', showSharer: false, description: '短链接分享测试' }, adminCookie); assert.equal(response.status, 201); const body = await response.json(); const places = await fetch(base + '/api/places', { headers: { cookie: adminCookie } }); const item = (await places.json()).items.find(x => x.id === body.item.id); assert.ok(item); assert.equal(item.name, '总统府咖啡'); assert.ok(item.searchText.includes('总统府咖啡')); });
test('authorization codes are memorable and remaining uses can be revoked', async () => { const zhResponse = await post('/api/admin/codes', { label: '中文码', maxUses: 3, style: 'zh' }, adminCookie); assert.equal(zhResponse.status, 201); const zh = await zhResponse.json(); assert.match(zh.code, /^[\u4e00-\u9fff]{2}\d{3}$/); const enResponse = await post('/api/admin/codes', { label: '英文码', maxUses: 2, style: 'en' }, adminCookie); assert.equal(enResponse.status, 201); const en = await enResponse.json(); assert.match(en.code, /^[A-Z]{6}$/); const revoked = await fetch(base + `/api/admin/codes/${en.item.id}`, { method: 'DELETE', headers: { cookie: adminCookie } }); assert.equal(revoked.status, 200); const item = (await revoked.json()).item; assert.equal(item.active, false); assert.equal(item.maxUses, 0); const register = await post('/api/register', { user: 'revoke-test', name: 'revoke-test', pin: '5678', code: en.code }); assert.equal(register.status, 403); });
test('admin can manually restore a historical authorization code', async () => { const restored = await post('/api/admin/codes/manual', { code: '老朋友2024', label: '历史邀请', maxUses: 2 }, adminCookie); assert.equal(restored.status, 201); const body = await restored.json(); assert.equal(body.code, '老朋友2024'); assert.equal(body.item.source, 'manual'); const duplicate = await post('/api/admin/codes/manual', { code: '老朋友2024', maxUses: 1 }, adminCookie); assert.equal(duplicate.status, 409); const register = await post('/api/register', { user: '老用户', name: '老用户', pin: '5678', code: '老朋友2024' }); assert.equal(register.status, 201); const overview = await fetch(base + '/api/admin/overview', { headers: { cookie: adminCookie } }); const restoredCode = (await overview.json()).codes.find(item => item.label === '历史邀请'); assert.equal(restoredCode.code, '老朋友2024'); assert.equal(restoredCode.maxUses - restoredCode.used, 1); });
test('admin can view reusable codes and grant another administrator', async () => { const created = await post('/api/admin/codes', { label: '可查看邀请', maxUses: 4, style: 'zh' }, adminCookie); assert.equal(created.status, 201); const code = (await created.json()).code; const overview = await fetch(base + '/api/admin/overview', { headers: { cookie: adminCookie } }); const overviewBody = await overview.json(); assert.ok(overviewBody.codes.some(item => item.label === '可查看邀请' && item.code === code && item.maxUses - item.used === 4)); const promoted = await fetch(base + '/api/admin/users/' + encodeURIComponent('小明') + '/admin', { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: adminCookie }, body: JSON.stringify({ admin: true }) }); assert.equal(promoted.status, 200); assert.equal((await promoted.json()).user.admin, true); const selfDemote = await fetch(base + '/api/admin/users/admin/admin', { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: adminCookie }, body: JSON.stringify({ admin: false }) }); assert.equal(selfDemote.status, 400); });
test('a second administrator can view bot settings', async () => { const login = await post('/api/login', { user: '小明', pin: '5678' }); assert.equal(login.status, 200); const cookie = login.headers.get('set-cookie'); const response = await fetch(base + '/api/admin/bot/settings', { headers: { cookie } }); assert.equal(response.status, 200); assert.equal((await response.json()).token, 'bot-test-token-123'); });
test('admin can restrict and disable a user', async () => { let response = await fetch(base + '/api/admin/users/' + encodeURIComponent('小明') + '/status', { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: adminCookie }, body: JSON.stringify({ status: 'restricted' }) }); assert.equal(response.status, 200); const places = await fetch(base + '/api/places', { headers: { cookie: friendCookie } }); assert.equal(places.status, 200); const body = await places.json(); assert.ok(body.items.length > 100); assert.ok(body.items.every(item => item.maps.length === 0)); response = await fetch(base + '/api/admin/users/' + encodeURIComponent('小明') + '/status', { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: adminCookie }, body: JSON.stringify({ status: 'disabled' }) }); assert.equal(response.status, 200); assert.equal((await fetch(base + '/api/places', { headers: { cookie: friendCookie } })).status, 401); });
test('admin overview defers activity until queried', async () => {
  const headers = { cookie: adminCookie };
  const panel = await (await fetch(base + '/api/admin/overview?panel=1', { headers })).json();
  assert.ok(panel.users.some(user => user.id === '小明'));
  assert.deepEqual(panel.audit, []);
  assert.equal(panel.bot, undefined);
  const activity = await (await fetch(base + '/api/admin/activity', { headers })).json();
  assert.ok(activity.audit.some(row => row.event === 'register_success'));
});

test('admins configure 1-3 name prefixes while members are blocked', async () => {
  const response = await post('/api/admin/name-prefixes', { prefixes: ['杰瑞推荐', '宁曼', '办公'] }, adminCookie);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.prefixes, ['杰瑞推荐', '宁曼', '办公']);
  assert.equal(body.max, 3);
  const code = (await (await post('/api/admin/codes', { label: '前缀权限测试', maxUses: 1 }, adminCookie)).json()).code;
  const registration = await post('/api/register', { user: '前缀普通用户', name: '前缀普通用户', pin: '1111', code });
  assert.equal(registration.status, 201);
  assert.equal((await post('/api/admin/name-prefixes', { prefixes: ['非法'] }, registration.headers.get('set-cookie'))).status, 403);
  const overview = await (await fetch(base + '/api/admin/overview', { headers: { cookie: adminCookie } })).json();
  assert.deepEqual(overview.namePrefixes.prefixes, ['杰瑞推荐', '宁曼', '办公']);
});

test('prefixes merge with Google place names into a fast search index', async () => {
  await post('/api/admin/name-prefixes', { prefixes: ['杰瑞推荐', '宁曼'] }, adminCookie);
  const response = await post('/api/contributions', { mapsUrl: 'https://www.google.com/maps/place/Prefix+Cafe/@18.7967,98.9676,17z', reasonTag: '必吃', category: '咖啡', showSharer: false }, adminCookie);
  assert.equal(response.status, 201);
  const item = (await response.json()).item;
  assert.equal(item.name, 'Prefix Cafe');
  assert.equal(item.displayName, '杰瑞推荐 宁曼 // Prefix Cafe // 宁曼咖啡');
  assert.ok(item.searchText.includes('杰瑞推荐') && item.searchText.includes('Prefix Cafe'));
  const places = await (await fetch(base + '/api/places', { headers: { cookie: adminCookie } })).json();
  assert.ok(places.items.some(x => x.id === item.id && x.searchText.includes('宁曼')));
  await post('/api/admin/name-prefixes', { prefixes: [] }, adminCookie);
});

test('legacy shared records are normalized and searchable again', async () => {
  const fs = await import('node:fs');
  const file = path.join(runtime, 'place-contributions.json');
  const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
  rows.push({ id: 'legacy001', mapsUrl: 'https://www.google.com/maps/place/Legacy+Bistro/@18.7883,98.9853,17z', placeName: '必吃 // Legacy Bistro // 古城咖啡', reasonTag: '必吃', category: '咖啡', description: '', showSharer: false, sharerId: 'admin', status: 'active', createdAt: new Date().toISOString(), provider: 'user' });
  rows.push({ id: 'legacy002', mapsUrl: 'https://www.google.com/maps/place/Repaired+Shop/@18.7883,98.9853,17z', placeName: '朋友推荐', reasonTag: '推荐', category: '咖啡', description: '', showSharer: false, sharerId: 'admin', status: 'active', createdAt: new Date().toISOString(), provider: 'user' });
  fs.writeFileSync(file, JSON.stringify(rows));
  const places = await (await fetch(base + '/api/places', { headers: { cookie: adminCookie } })).json();
  const legacy = places.items.find(x => x.id === 'community-legacy001');
  assert.ok(legacy);
  assert.equal(legacy.name, 'Legacy Bistro');
  assert.equal(legacy.displayName, '必吃 // Legacy Bistro // 宁曼咖啡');
  assert.ok(legacy.searchText.includes('Legacy Bistro'));
  const repair = await post('/api/admin/contributions/repair', {}, adminCookie);
  assert.equal(repair.status, 200);
  const result = await repair.json();
  assert.ok(result.repaired >= 2);
  const after = await (await fetch(base + '/api/places', { headers: { cookie: adminCookie } })).json();
  assert.equal(after.items.find(x => x.id === 'community-legacy002').name, 'Repaired Shop');
});

test('custom names join with ‖ and prefix the Google place name', async () => {
  const response = await post('/api/admin/name-prefixes', { nameOne: 'Jerry汗蒸馆', nameTwo: '杭东' }, adminCookie);
  assert.equal(response.status, 200);
  const config = await response.json();
  assert.equal(config.customPrefix, 'Jerry汗蒸馆‖杭东');
  const shared = await post('/api/contributions', { mapsUrl: 'https://www.google.com/maps/place/Custom+Bistro/@18.8,98.9,17z', reasonTag: '必吃', category: '咖啡', showSharer: false }, adminCookie);
  assert.equal(shared.status, 201);
  const item = (await shared.json()).item;
  assert.equal(item.displayName, 'Jerry汗蒸馆‖杭东@Custom Bistro');
  assert.ok(item.searchText.includes('Jerry汗蒸馆') && item.searchText.includes('杭东'));
  await post('/api/admin/name-prefixes', { nameOne: '', nameTwo: '' }, adminCookie);
});

test('duplicate check endpoint finds existing places before submit', async () => {
  const fresh = await fetch(base + '/api/places/duplicate?mapsUrl=' + encodeURIComponent('https://www.google.com/maps/place/Unique+Check+Place/@18.9,98.8,17z'), { headers: { cookie: adminCookie } });
  assert.equal(fresh.status, 200);
  assert.equal((await fresh.json()).duplicate, false);
  const existing = await fetch(base + '/api/places/duplicate?mapsUrl=' + encodeURIComponent('https://www.google.com/maps/place/Prefix+Cafe/@18.7967,98.9676,17z'), { headers: { cookie: adminCookie } });
  assert.equal(existing.status, 200);
  const body = await existing.json();
  assert.equal(body.duplicate, true);
  assert.ok(body.item && body.item.id);
});

test('contribution duplicate returns the original item for direct editing', async () => {
  const response = await post('/api/contributions', { mapsUrl: 'https://www.google.com/maps/place/Prefix+Cafe/@18.7967,98.9676,17z', reasonTag: '重复', category: '咖啡', showSharer: false }, adminCookie);
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.duplicate, true);
  assert.ok(body.item && body.item.id);
});

test('co-founders can maintain the guide and issue invites without managing users or revoking codes', async () => {
  const invitation = await post('/api/admin/codes', { maxUses: 2 }, adminCookie);
  const { code, item } = await invitation.json();
  const registration = await post('/api/register', { user: '联合创始人测试', name: '联合创始人测试', pin: '6321', code });
  assert.equal(registration.status, 201);
  const { user } = await registration.json();
  const cookie = registration.headers.get('set-cookie');
  const patch = (route, body, sessionCookie) => fetch(base + route, {
    method: 'PATCH', headers: { 'content-type': 'application/json', cookie: sessionCookie }, body: JSON.stringify(body)
  });
  const role = '/api/admin/users/' + encodeURIComponent(user.id) + '/admin';
  const changed = await patch(role, { role: 'coFounder' }, adminCookie);
  assert.equal(changed.status, 200);
  const assigned = (await changed.json()).user;
  assert.equal(assigned.coFounder, true);
  assert.equal(assigned.admin, false);
  const overview = await fetch(base + '/api/admin/overview', { headers: { cookie } });
  assert.equal(overview.status, 200);
  const view = await overview.json();
  assert.equal(view.canManageUsers, false);
  assert.equal(view.canRevokeCodes, false);
  assert.deepEqual(view.users, []);
  assert.deepEqual(view.audit, []);
  assert.equal((await fetch(base + '/api/admin/activity', { headers: { cookie } })).status, 403);
  assert.deepEqual(view.contributions, []);
  assert.ok(view.codes.some(row => row.id === item.id && row.code === code));
  assert.equal((await post('/api/admin/codes', { maxUses: 1 }, cookie)).status, 201);
  assert.equal((await post('/api/admin/name-prefixes', { prefixes: ['联合维护'] }, cookie)).status, 200);
  assert.equal((await fetch(base + '/api/admin/bot/settings', { headers: { cookie } })).status, 200);
  assert.equal((await patch('/api/places/309be1e3471d80edbf33fa19cc499166', { displayName: '联合维护测试', category: '咖啡' }, cookie)).status, 200);
  assert.equal((await patch(role, { role: 'admin' }, cookie)).status, 403);
  assert.equal((await patch('/api/admin/users/admin/status', { status: 'disabled' }, cookie)).status, 403);
  const revoke = () => fetch(base + '/api/admin/codes/' + item.id, { method: 'DELETE', headers: { cookie } });
  assert.equal((await revoke()).status, 403);
  const adminView = await (await fetch(base + '/api/admin/overview', { headers: { cookie: adminCookie } })).json();
  assert.ok(adminView.users.some(row => row.id === user.id && row.coFounder));
  assert.equal(adminView.codes.find(row => row.id === item.id).maxUses, 2);
});

test('host-specific bot credentials support lookup, import, partial edit, rename and independent revocation', async () => {
  const create = label => post('/api/admin/bot/clients', { label }, adminCookie);
  const res = await create('NAS Bot');
  assert.equal(res.status, 201);
  const { client, bundle } = await res.json();
  const token = bundle.match(/Authorization: Bearer ([a-f0-9]{64})/)[1];
  for (const address of ['https://cm.caishen.today', 'https://cm.caishen2049.us', 'http://127.0.0.1:3010']) assert.ok(bundle.includes(address));
  const other = await (await create('Second host')).json();
  const second = other.bundle.match(/Authorization: Bearer ([a-f0-9]{64})/)[1];
  const auth = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
  const managed = route => fetch(base + route, { headers: auth });
  assert.equal((await managed('/api/bot/status')).status, 200);
  assert.equal((await managed('/api/admin/overview')).status, 401);
  const named = await fetch(base + '/api/bot/name-prefixes', { method: 'POST', headers: auth, body: JSON.stringify({ prefixes: ['朋友'], nameOne: '甲', nameTwo: '乙' }) });
  assert.equal(named.status, 200);
  assert.equal((await named.json()).customPrefix, '甲‖乙');
  const nameOnly = await fetch(base + '/api/bot/name-prefixes', { method: 'POST', headers: auth, body: JSON.stringify({ nameTwo: '丙' }) });
  assert.deepEqual((await nameOnly.json()).prefixes, ['朋友']);
  assert.equal((await fetch(base + '/api/bot/contributions/repair', { method: 'POST', headers: auth })).status, 200);
  const added = await fetch(base + '/api/bot/places', { method: 'POST', headers: auth, body: JSON.stringify({ mapsUrl: 'https://www.google.com/maps/place/Managed+Bot+Test/@18.81,98.91,17z', title: 'Managed Bot Test', category: '咖啡' }) });
  assert.equal(added.status, 201);
  const { item } = await added.json();
  const persisted = JSON.parse((await import('node:fs')).readFileSync(path.join(runtime, 'place-contributions.json'), 'utf8'));
  assert.ok(persisted.some(row => 'community-' + row.id === item.id && row.status === 'active' && row.createdAt === item.contributedAt));
  const edit = await fetch(base + '/api/bot/places/' + item.id, { method: 'PATCH', headers: auth, body: JSON.stringify({ phone: '+66 80 000 0100' }) });
  assert.equal(edit.status, 200);
  const lookup = await (await managed('/api/bot/places?q=Managed+Bot+Test')).json();
  assert.equal(lookup.items[0].contact.phone, '+66 80 000 0100');
  assert.deepEqual(lookup.items[0].maps, item.maps);
  assert.equal(lookup.items[0].category, item.category);
  const clientPath = base + '/api/admin/bot/clients/' + client.id;
  const adminHeaders = { cookie: adminCookie, 'content-type': 'application/json' };
  assert.equal((await fetch(clientPath, { method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ label: 'Renamed host' }) })).status, 200);
  const copied = await (await fetch(clientPath + '/bundle', { headers: adminHeaders })).json();
  assert.match(copied.bundle, /Renamed host/);
  assert.ok(copied.bundle.includes(token));
  const panel = await (await fetch(base + '/api/admin/overview?panel=1', { headers: adminHeaders })).json();
  assert.ok(panel.botClients.some(row => row.label === 'Renamed host'));
  assert.ok(!JSON.stringify(panel).includes(token));
  assert.equal((await fetch(clientPath, { method: 'DELETE', headers: adminHeaders })).status, 200);
  assert.equal((await managed('/api/bot/status')).status, 401);
  assert.equal((await fetch(clientPath + '/bundle', { headers: adminHeaders })).status, 404);
  assert.equal((await fetch(base + '/api/bot/status', { headers: { authorization: 'Bearer ' + second } })).status, 200);
});

test('two sessions see revision changes and a Bot record survives service restart', async () => {
  const headers = { cookie: adminCookie };
  const before = await fetch(base + '/api/places', { headers });
  assert.equal(before.status, 200);
  const revision = before.headers.get('etag');
  assert.ok(revision);
  await before.json();
  const check = { ...headers, 'if-none-match': revision };
  assert.equal((await fetch(base + '/api/places', { headers: check })).status, 304);
  assert.equal((await fetch(base + '/api/places', { headers: { 'if-none-match': revision } })).status, 401);
  const other = await post('/api/login', { user: 'admin', pin: '1234' });
  const otherHeaders = { cookie: other.headers.get('set-cookie') };
  const record = await fetch(base + '/api/bot/places', { method: 'POST', headers: { authorization: 'Bearer bot-test-token-123', 'content-type': 'application/json' }, body: JSON.stringify({ mapsUrl: 'https://www.google.com/maps/place/Restart+Probe/@18.78,98.99,17z', title: 'Restart Probe', category: '咖啡' }) });
  assert.equal(record.status, 201);
  const { importId } = await record.json();
  const after = await fetch(base + '/api/places', { headers: check });
  assert.equal(after.status, 200);
  assert.notEqual(after.headers.get('etag'), revision);
  const afterCreateRevision = after.headers.get('etag');
  assert.ok((await after.json()).items.some(item => item.id === importId));
  const edited = await fetch(base + '/api/places/' + importId, {
    method: 'PATCH',
    headers: { ...otherHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({ displayName: 'Restart Probe Updated', category: '咖啡', phone: '+66 80 000 0101' })
  });
  assert.equal(edited.status, 200);
  const fromFirstTerminal = await fetch(base + '/api/places', { headers: { ...headers, 'if-none-match': afterCreateRevision } });
  assert.equal(fromFirstTerminal.status, 200);
  assert.ok((await fromFirstTerminal.json()).items.some(item => item.id === importId && item.displayName === 'Restart Probe Updated'));
  const stopped = new Promise(resolve => processHandle.once('exit', resolve));
  processHandle.kill();
  await stopped;
  await startServer();
  const restarted = await fetch(base + '/api/places', { headers: otherHeaders });
  assert.equal(restarted.status, 200);
  assert.ok((await restarted.json()).items.some(item => item.id === importId && item.name === 'Restart Probe' && item.displayName === 'Restart Probe Updated' && item.contact.phone === '+66 80 000 0101'));
});

test('administration stores up to five ordered photos and keeps the cover independent', async () => {
  const id = '309be1e3471d80edbf33fa19cc499166';
  const url = base + '/api/places/' + id;
  const fields = { displayName: 'Photo Order Fixture', category: '咖啡' };
  const upload = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVQImWNgAAAAAgABXSKh0wAAAABJRU5ErkJggg==';
  const photos = ['https://example.test/one.jpg', 'https://example.test/two.jpg', 'https://example.test/three.jpg', 'https://example.test/four.jpg', upload];
  const patch = body => fetch(url, { method: 'PATCH', headers: { cookie: adminCookie, 'content-type': 'application/json' }, body: JSON.stringify({ ...fields, ...body }) });
  assert.equal((await patch({ photos: [...photos, 'https://example.test/six.jpg'] })).status, 400);
  assert.equal((await patch({ photos, coverIndex: 5 })).status, 400);
  const saved = await patch({ photos, coverIndex: 2 });
  assert.equal(saved.status, 200);
  const { item } = await saved.json();
  assert.deepEqual(item.photoOrder.slice(0, 4), photos.slice(0, 4));
  assert.equal(item.cover, photos[2]);
  assert.match(item.photoOrder[4], /-5\.png$/);
  const media = await fetch(base + item.photoOrder[4], { headers: { cookie: adminCookie } });
  assert.equal(media.status, 200);
  assert.equal(media.headers.get('content-type'), 'image/png');
  assert.equal((await patch({ phone: '+66 123' })).status, 200);
  const read = await (await fetch(base + '/api/places', { headers: { cookie: adminCookie } })).json();
  const reopened = read.items.find(place => place.id === id);
  assert.deepEqual(reopened.photoOrder, item.photoOrder);
  assert.equal(reopened.cover, item.cover);
});

test('Bot and contribution validate the same label and photo limits', async () => {
  const labels = ['适合带小孩', '周末聚餐', '停车方便', '安静好聊', '周末推荐'];
  const photos = Array.from({ length: 5 }, (_, index) => `https://example.test/${index}.jpg`);
  const write = (route, name, fields, headers) => fetch(base + route, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ mapsUrl: `https://www.google.com/maps/place/${name}`, title: name, placeName: name, reasonTag: '推荐', category: '咖啡', ...fields })
  });
  const user = { cookie: adminCookie }, bot = { authorization: 'Bearer bot-test-token-123' };
  assert.equal((await write('/api/contributions', 'TooManyLabels', { labels: [...labels, '第六个'] }, user)).status, 400);
  assert.equal((await write('/api/bot/places', 'TooManyPhotos', { photos: [...photos, 'https://example.test/six.jpg'] }, bot)).status, 400);
  for (const [route, name, headers] of [['/api/contributions', 'SharingLabelsFixture', user], ['/api/bot/places', 'BotLabelsFixture', bot]]) {
    const response = await write(route, name, { labels, photos, coverIndex: 3 }, headers);
    assert.equal(response.status, 201);
    const { item } = await response.json();
    assert.deepEqual(item.labels, labels);
    assert.deepEqual(item.photoOrder, photos);
    assert.equal(item.cover, photos[3]);
  }
});

test('place review exposes candidate links and rejects confirmation of stale data', async () => {
  const headers = { cookie: adminCookie, 'content-type': 'application/json' };
  const anonymous = await fetch(base + '/api/admin/place-review');
  assert.equal(anonymous.status, 401);
  const response = await fetch(base + '/api/admin/place-review', { headers });
  assert.equal(response.status, 200);
  const { pending } = await response.json();
  const row = pending.find(item => item.primary && !item.confirmed);
  assert.ok(row?.candidates.length);
  const endpoint = base + '/api/admin/place-review/' + encodeURIComponent(row.id) + '/confirm';
  assert.equal((await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ fingerprint: 'stale' }) })).status, 409);
  assert.equal((await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ fingerprint: row.fingerprint }) })).status, 200);
});

test('only administrators can remove duplicates and the original submission remains recoverable', async () => {
  const mapsUrl = 'https://www.google.com/maps/place/Remove+Fixture';
  const created = await post('/api/contributions', { mapsUrl, placeName: 'Remove Fixture', reasonTag: '推荐', category: '咖啡', labels: ['安静好聊'] }, adminCookie);
  assert.equal(created.status, 201);
  const { item } = await created.json();
  const url = base + '/api/places/' + item.id;
  const share = await post('/api/places/' + item.id + '/share', {}, adminCookie);
  const publicPath = new URL((await share.json()).url).pathname;
  assert.equal((await fetch(url, { method: 'DELETE' })).status, 401);
  assert.equal((await fetch(url, { method: 'DELETE', headers: { cookie: adminCookie } })).status, 200);
  assert.equal((await fetch(base + publicPath)).status, 404);
  const list = await (await fetch(base + '/api/places', { headers: { cookie: adminCookie } })).json();
  assert.ok(!list.items.some(place => place.id === item.id));
  const duplicate = await (await fetch(base + '/api/places/duplicate?mapsUrl=' + encodeURIComponent(mapsUrl), { headers: { cookie: adminCookie } })).json();
  assert.equal(duplicate.duplicate, false);
  const fs = await import('node:fs');
  const source = JSON.parse(fs.readFileSync(path.join(runtime, 'place-contributions.json')));
  assert.ok(source.some(row => 'community-' + row.id === item.id));
});

test('extracted map places appear independently and the previous share is retained', async () => {
  const fs = await import('node:fs');
  const headers = { cookie: adminCookie, 'content-type': 'application/json' };
  const primary = 'https://www.google.com/maps/place/Original+Split';
  const maps = 'https://maps.app.goo.gl/ExtractFixture?g_st=ic';
  const create = await post('/api/contributions', {
    mapsUrl: primary, placeName: 'Original Split', reasonTag: '推荐', category: '咖啡',
    description: '附记：' + maps
  }, adminCookie);
  assert.equal(create.status, 201);
  const { item: original } = await create.json();
  const shared = await post('/api/places/' + original.id + '/share', {}, adminCookie);
  const publicPath = new URL((await shared.json()).url).pathname;
  const id = 'map-extract-fixture';
  fs.writeFileSync(path.join(runtime, 'place-map-splits.json'), JSON.stringify({
    records: { [original.id]: { primary, links: [primary, maps], related: [id] } },
    aliases: { [maps]: id },
    items: [{ id, name: 'Extract Fixture', category: '咖啡', title: 'Extract Fixture', maps: [maps] }]
  }));
  const places = await (await fetch(base + '/api/places', { headers })).json();
  const parent = places.items.find(place => place.id === original.id);
  assert.equal(parent.description, '附记：');
  assert.deepEqual(parent.relatedPlaceIds, [id]);
  assert.ok(places.items.find(place => place.id === id));
  const duplicate = await (await fetch(base + '/api/places/duplicate?mapsUrl=' + encodeURIComponent(maps), { headers })).json();
  assert.equal(duplicate.item.id, id);
  assert.equal((await fetch(base + publicPath)).status, 200);
  const updated = await fetch(base + '/api/places/' + id, { method: 'PATCH', headers,
    body: JSON.stringify({ displayName: '更新地点', category: '咖啡', phone: '1234567' }) });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).item.contact.phone, '1234567');
});
