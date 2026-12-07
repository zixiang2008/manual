import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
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
    const home = await page.evaluate(() => ({
      order: Array.from(document.querySelectorAll('[data-view]'), button => button.dataset.view).join(','),
      list: !document.querySelector('#listView').hidden,
      recent: document.querySelector('#recentPlaces').open,
      categories: document.querySelector('#categoryPanel').open
    }));
    if (home.order !== 'list,globe' || !home.list || home.recent || home.categories) throw new Error('Wrong default home layout');
    if (process.argv.includes('--home')) {
      for (const theme of ['eat', 'play', 'relax']) {
        const button = `[data-recommend="${theme}"]`;
        await page.click(button);
        const before = await page.$$eval('#recommendationList button', rows => rows.map(row => row.dataset.openPlace));
        await page.click(button);
        const after = await page.$$eval('#recommendationList button', rows => rows.map(row => row.dataset.openPlace));
        if (before.length !== 5 || after.length !== 5 || JSON.stringify(before) === JSON.stringify(after)) throw new Error('Recommendation batch did not refresh: ' + theme);
      }
      await page.click('#categoryPanel summary');
      if (!(await page.$eval('#categoryPanel', panel => panel.open))) throw new Error('Category panel did not open');
      if (await page.$$eval('#categories [data-cat] svg', icons => icons.length) !== 9) throw new Error('Expected nine standard categories');
      await page.click('#categoryPanel summary');
      if (await page.$eval('#categoryPanel', panel => panel.open)) throw new Error('Category panel did not collapse');
      await page.evaluate(async () => {
        const write = (url, data) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
        for (let index = 0; index < 12; index++) {
          const response = await write('/api/contributions', { mapsUrl: `https://www.google.com/maps/place/Home+Smoke+${index}/@18.78,98.99,17z`, placeName: `Home Smoke ${index}`, reasonTag: '朋友推荐', category: '咖啡' });
          if (!response.ok) throw new Error('Could not add recent items fixture: ' + response.status);
        }
      });
      await page.waitForFunction(() => document.querySelector('#recentPlaceCount').textContent === '12');
      await page.click('#recentPlaces summary');
      if (await page.$$eval('#recentPlaceList button', rows => rows.length) !== 10) throw new Error('Initial recent places should show 10 items');
      await page.click('#recentPlacesToggle');
      if (await page.$$eval('#recentPlaceList button', rows => rows.length) !== 12) throw new Error('More should reveal remaining items');
      await page.click('#recentPlaces summary');
      console.log({ defaultList: true, recommendations: '3 themes × 5', recentPagination: '10 → 12', categoriesToggle: true });
    }
    if (!process.argv.includes('--photos') && !process.argv.includes('--review')) {
    requests.length = 0;
    await page.click('[data-view="globe"]');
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
    }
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
      await page.click('#recentPlaces summary');
      await page.click('#recentPlaceList button');
      await page.waitForSelector('#detail[open]');
      if (!(await page.$eval('#detail', node => node.textContent.includes('Browser Updated Fixture')))) throw new Error('Detail failed to show updated name');
      console.log({ botUpdated: true, detailMatches: true, milliseconds: Date.now() - updatedAt });
    }
    if (process.argv.includes('--manual')) {
      const viewer = page;
      if (!(await viewer.$eval('#snapCoffee', node => node.getClientRects().length))) {
        await viewer.click('[data-view="globe"]');
      }
      await viewer.waitForSelector('#snapCoffee', { visible: true });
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
      for (const [index, label] of ['周末聚餐', '安静好聊', '朋友推荐', '停车方便', '适合带娃'].entries()) {
        await writer.type(`#shareForm [data-place-label]:nth-child(${index + 1})`, label);
      }
      await writer.setRequestInterception(true);
      writer.on('request', request => request.url().startsWith('https://example.test/')
        ? request.respond({contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64')})
        : request.continue());
      for (const [index, name] of ['first', 'second'].entries()) {
        await writer.type('#shareEditPhotoUrl', `https://example.test/${name}.jpg`);
        await writer.click('#shareEditPhotoAddUrl');
        await writer.waitForFunction(count => document.querySelectorAll('#shareEditPhotoList img').length === count, {}, index + 1);
      }
      await writer.click('#shareEditPhotoList [data-photo-action="up"][data-index="1"]');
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
      const shareData = await viewer.evaluate(async () => (await (await fetch('/api/places')).json()).items.find(item => item.name === 'Manual Search Outside Fixture'));
      if (shareData.labels.length !== 5 || !shareData.photoOrder[0].endsWith('/second.jpg')) throw new Error('Share labels or photo order did not persist');
      await viewer.click('#cards [data-place-tag="周末聚餐"]');
      await viewer.waitForFunction(() => document.querySelector('#search').value === '周末聚餐' && document.querySelector('#count').textContent === '1');
      await viewer.$eval('#search', field => {
        field.value = '周末聚餐   Outside';
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await viewer.waitForFunction(() => document.querySelector('#count').textContent === '1');
      await viewer.click('#cards [data-edit-place]');
      viewer.once('dialog', dialog => dialog.accept());
      await viewer.click('#removePlaceButton');
      await viewer.waitForFunction(() => !document.querySelector('#detail').open && document.querySelector('#count').textContent === '0');
      console.log({ manualSubmission: true, searchOnWriter: true, searchOnExistingViewer: true, milliseconds: Date.now() - started });
    }
    if (process.argv.includes('--photos')) {
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lN0AAAAASUVORK5CYII=', 'base64');
      await page.setRequestInterception(true);
      page.on('request', request => {
        if (request.url() === 'https://lh3.googleusercontent.com/geougc/PhotoFixture=w1200-h900-no') return request.respond({ contentType: 'image/png', body: png });
        return request.continue();
      });
      const placeId = await page.evaluate(async () => {
        const response = await fetch('/api/contributions', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ mapsUrl: 'https://www.google.com/maps/place/Photo+Editor+Fixture/@18.79,98.99,17z', placeName: 'Photo Editor Fixture', reasonTag: '朋友推荐', category: '咖啡' }) });
        if (!response.ok) throw new Error('Cannot create photo fixture: ' + response.status);
        return (await response.json()).item.id;
      });
      await page.$eval('#search', field => {
        field.value = 'Photo Editor Fixture';
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.click('#searchSubmit');
      await page.waitForSelector(`#cards [data-open-place="${placeId}"]`);
      await page.click(`#cards [data-edit-place="${placeId}"]`);
      await page.waitForSelector('#editPhotoFiles');
      await page.type('#editPhotoUrl', 'https://www.google.com/maps/place/PhotoFixture');
      await page.click('#editPhotoAddUrl');
      await page.waitForFunction(() => document.querySelector('#editPhotoError').textContent.includes('复制图片地址'));
      await page.$eval('#editPhotoUrl', input => { input.value = ''; });
      const embedded = encodeURIComponent('https://lh3.googleusercontent.com/geougc/PhotoFixture=w300-h200-no-rw');
      await page.type('#editPhotoUrl', 'https://www.google.com/maps/place/PhotoFixture/data=!6s' + embedded + '!7i300!8i200');
      await page.click('#editPhotoAddUrl');
      await page.waitForFunction(() => document.querySelector('#editPhotoList img')?.naturalWidth > 0);
      const fixture = path.join(runtime, 'fixture.png');
      writeFileSync(fixture, png);
      await (await page.$('#editPhotoFiles')).uploadFile(fixture);
      await page.waitForFunction(() => document.querySelectorAll('#editPhotoList img').length === 2);
      await page.click('[data-photo-action="cover"][data-index="1"]');
      await page.click('[data-photo-action="up"][data-index="1"]');
      await page.click('[data-photo-action="down"][data-index="0"]');
      await page.click('#savePlaceEdit');
      await page.waitForSelector('#detail .gallery img');
      const result = await page.evaluate(id => {
        const current = [...document.querySelectorAll('#detail .gallery img')].map(image => image.getAttribute('src'));
        const cover = document.querySelector(`#cards [data-open-place="${id}"] img`)?.getAttribute('src');
        return { gallery: current.length === 2 && current[0].endsWith('/geougc/PhotoFixture=w1200-h900-no') && current[1].startsWith('/media/community/'), cover: cover === current[1] };
      }, placeId);
      if (!result.gallery || !result.cover) throw new Error('Gallery order or list cover did not persist');
      console.log({ photoUpload: true, galleryOrder: true, independentCover: true });
    }
    if (process.argv.includes('--review')) {
      page.on('dialog', dialog => dialog.accept());
      await page.click('#userMenuButton');
      await page.click('#adminButton');
      await page.waitForSelector('#placeReviewPanel summary', { visible: true });
      await page.click('#placeReviewPanel summary');
      await page.waitForSelector('[data-review-candidate]', { visible: true });
      const candidate = await page.$eval('[data-review-candidate]', button => button.dataset.reviewCandidate);
      await page.click('[data-review-candidate]');
      await page.waitForSelector('#detail[open] #editMaps', { visible: true });
      if (await page.$eval('#editMaps', field => field.value) !== candidate) throw new Error('Selected Google Maps candidate did not carry over');
      if (!(await page.$eval('#editStoreName', field => field.value))) throw new Error('Google shop name should be editable');
      const save = page.waitForResponse(response => response.request().method() === 'PATCH' && new URL(response.url()).pathname.startsWith('/api/places/'));
      await page.click('#savePlaceEdit');
      if (!(await save).ok()) throw new Error('Reviewed location did not save');
      await page.waitForFunction(() => !document.querySelector('#placeEditForm'));
      console.log({ reviewQueue: true, candidateHandoff: true, editableShopName: true });
    }
  } finally { await browser.close(); }
} finally { server.kill(); }
