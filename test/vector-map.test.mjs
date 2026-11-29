import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('map mode loads only the local pure SVG renderer', () => {
  const html = read('public/index.html');
  const sw = read('public/sw.js');
  assert.match(html, /vector-map\.js/);
  assert.doesNotMatch(html, /maplibre|chiang-mai-basemap|<img[^>]+map/i);
  assert.doesNotMatch(sw, /maplibre|chiang-mai-basemap|\.(png|jpe?g|webp|gif|mp4)/i);
});

test('map implementation makes no raster or external tile request', () => {
  const renderer = read('public/vector-map.js');
  const css = read('public/styles.css');
  assert.doesNotMatch(renderer, /tile\.openstreetmap|type:\s*['"](?:raster|image|video)['"]|new\s+Image\s*\(|<canvas/i);
  assert.doesNotMatch(css, /chiang-mai-basemap|url\(['"]?\/assets\/.*(?:png|jpe?g|webp|gif)/i);
  assert.match(renderer, /createElementNS/);
  assert.match(renderer, /pointermove/);
  assert.match(renderer, /vector-cluster/);
});

test('static content policy blocks map tile connections', () => {
  const server = read('server.mjs');
  assert.match(server, /connect-src 'self'/);
  assert.doesNotMatch(server, /tile\.openstreetmap\.org/);
});
