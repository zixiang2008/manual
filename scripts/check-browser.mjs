import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');

const root = path.resolve(import.meta.dirname, '..');
const port = Number(process.env.CM_BROWSER_TEST_PORT || 31992);
const base = `http://127.0.0.1:${port}`;
const runtime = mkdtempSync(path.join(tmpdir(), 'cm-vector-smoke-'));
const pinHash = 'scrypt:c047ea85505a288e348fc8be58ef1e2a:063ac9dc71947687a07919a78e1726a9b0907a624170b64d9c2d5c532360a1b43796996c8c3d9f412565ed42f7326259049e63a30b8d97f6c840ff50c175da8e';
const server = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), NOTION_TOKEN: '', SYNC_INTERVAL_MINUTES: '0', SESSION_SECRET: 'mobile-smoke-secret', RUNTIME_DIR: runtime, PIN_USERS_JSON: JSON.stringify([{ id: 'admin', name: '管理员', pinHash, admin: true }]) }, stdio: 'ignore' });

try {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(`${base}/healthz`)).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    const width = Number(process.argv[2] || 390);
    await page.setViewport({ width, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const requests = [];
    const errors = [];
    page.on('request', request => requests.push({ url: request.url(), type: request.resourceType() }));
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base, { waitUntil: 'networkidle0' });
    await page.type('#loginUser', 'admin');
    await page.type('#loginPin', '1234');
    await Promise.all([page.click('#loginForm button[type=submit]'), page.waitForSelector('#globe svg')]);
    await new Promise(r => setTimeout(r, 900));
    await page.$eval('#recenterGlobe', node => node.click());
    await page.$eval('#globe', node => node.scrollIntoView({ block: 'center' }));
    await new Promise(r => setTimeout(r, 450));
    const before = await page.$eval('#globe svg', node => node.getAttribute('viewBox'));
    const target = await page.evaluate(() => [...document.querySelectorAll('.vector-cluster')].map(node => {
      const circle = node.querySelector('circle').getBoundingClientRect();
      return { x: circle.x + circle.width / 2, y: circle.y + circle.height / 2, node };
    }).filter(({ x, y, node }) => node.contains(document.elementFromPoint(x, y))).map(({ x, y }) => ({ x, y }))[0]);
    if (!target) throw new Error('no cluster reachable by touch');
    await page.touchscreen.tap(target.x, target.y);
    const tapped = await page.$eval('#globe svg', node => node.getAttribute('viewBox'));
    if (tapped === before) throw new Error('touch tap did not expand cluster');
    await page.$eval('#globe svg', node => { const r = node.getBoundingClientRect(); node.dispatchEvent(new WheelEvent('wheel', { deltaY: -320, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true })); });
    await new Promise(r => setTimeout(r, 120));
    const after = await page.$eval('#globe svg', node => node.getAttribute('viewBox'));
    const state = await page.evaluate(() => ({ renderer: document.querySelector('#globe')?.dataset.renderer, svg: !!document.querySelector('#globe svg'), clusters: document.querySelectorAll('.vector-cluster').length, pins: document.querySelectorAll('.vector-pin').length, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth }));
    const forbidden = requests.filter(request => /\.(png|jpe?g|webp|gif|mp4)(?:\?|$)/i.test(request.url) || /tile\.openstreetmap|maplibre/i.test(request.url));
    console.log(JSON.stringify({ viewport: `${width}x844@3`, state, touchClusterExpanded: tapped !== before, zoomChanged: tapped !== after, forbiddenRequests: forbidden, pageErrors: errors }, null, 2));
    if (!state.svg || state.renderer !== 'svg-code-only' || !(state.clusters + state.pins) || state.overflow || tapped === after || forbidden.length || errors.length) throw new Error('mobile smoke verification failed');
    if (process.argv.includes('--recent')) {
      const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'admin', pin: '1234' }) });
      const client = await fetch(base + '/api/admin/bot/clients', { method: 'POST', headers: { cookie: login.headers.get('set-cookie'), 'content-type': 'application/json' }, body: JSON.stringify({ label: 'Isolated smoke fixture' }) });
      const { bundle } = await client.json();
      const token = bundle.match(/Authorization: Bearer ([a-f0-9]{64})/)[1];
      const added = await fetch(base + '/api/bot/places', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ mapsUrl: 'https://www.google.com/maps/place/Browser+Refresh+Fixture/@18.7871,98.9859,17z', title: 'Browser Refresh Fixture', category: '咖啡' }) });
      if (added.status !== 201) throw new Error('Bot create failed');
      const started = Date.now();
      await page.waitForFunction(() => document.querySelector('#recentPlaceList').textContent.includes('Browser Refresh Fixture'));
      console.log({ botCreated: true, visibleWithoutReload: true, milliseconds: Date.now() - started });
      const { importId } = await added.json();
      const update = await fetch(base + '/api/bot/places/' + importId, { method: 'PATCH', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ displayName: 'Browser Updated Fixture' }) });
      if (update.status !== 200) throw new Error('Bot update failed');
      const updatedAt = Date.now();
      await page.waitForFunction(() => document.querySelector('#recentPlaceList').textContent.includes('Browser Updated Fixture'));
      await page.click('#recentPlaceList button');
      await page.waitForSelector('#detail[open]');
      if (!(await page.$eval('#detail', node => node.textContent.includes('Browser Updated Fixture')))) throw new Error('Detail failed to show updated name');
      console.log({ botUpdated: true, detailMatches: true, milliseconds: Date.now() - updatedAt });
    }
    if (process.argv.includes('--manual')) {
      const viewer = page;
      await viewer.click('#snapCoffee');
      await viewer.type('#search', 'Manual Search Outside Fixture');
      const writerContext = await browser.createBrowserContext();
      const writer = await writerContext.newPage();
      await writer.goto(base);
      await writer.type('#loginUser', 'admin');
      await writer.type('#loginPin', '1234');
      await writer.click('#loginForm button[type=submit]');
      await writer.waitForSelector('#userMenuButton', { visible: true });
      await writer.click('#userMenuButton');
      await writer.click('#shareButton');
      await writer.type('#shareMaps', 'https://www.google.com/maps/place/Manual+Outside/@18.95,99.15,17z');
      await writer.type('#sharePlaceName', 'Manual Search Outside Fixture');
      await writer.click('#submitShare');
      await writer.waitForSelector('#shareResult', { visible: true });
      await writer.click('#closeShare');
      await writer.type('#search', 'Manual Search Outside Fixture');
      await writer.waitForFunction(() => document.querySelector('#cards').textContent.includes('Manual Search Outside Fixture'), { timeout: 2500 });
      await viewer.bringToFront();
      const started = Date.now();
      await viewer.waitForFunction(() => document.querySelector('#count').textContent === '1', { timeout: 7000 });
      await viewer.click('#searchSubmit');
      await viewer.waitForFunction(() => !document.querySelector('#listView').hidden && document.querySelector('#cards').textContent.includes('Manual Search Outside Fixture'));
      console.log({ manualSubmission: true, searchOnWriter: true, searchOnExistingViewer: true, milliseconds: Date.now() - started });
    }
  } finally { await browser.close(); }
} finally { server.kill(); }
