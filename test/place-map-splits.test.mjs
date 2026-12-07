import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMapSplit, extractMapLinks } from '../scripts/place-map-splits.mjs';

test('split moves map links out of the note and preserves content, unrelated URLs and source objects', () => {
  const first = 'https://maps.app.goo.gl/first';
  const second = 'https://www.google.com/maps/place/second';
  const next = 'https://maps.app.goo.gl/new-notion-link';
  const unrelated = 'https://example.test/article';
  const item = { id: 'original', maps: [first, second, next],
    description: `首站 ${first}，第二站 ${second}\n资料 ${unrelated}`,
    blocks: [{ type: 'paragraph', text: '原留言 ' + second }, { type: 'code', text: first }],
    links: [{ url: second, text: '地图' }, { url: unrelated, text: '资料' }] };
  const result = applyMapSplit(item, { links: [first, second], primary: first, related: ['child', 'original', 'child'] });
  assert.deepEqual(result.maps, [first, next]);
  assert.deepEqual(result.relatedPlaceIds, ['child']);
  assert.deepEqual(extractMapLinks(result.description), []);
  assert.match(result.description, /首站.*第二站/s);
  assert.equal(result.blocks[0].text, '原留言');
  assert.equal(result.blocks[1].text, first);
  assert.deepEqual(result.links, [item.links[1]]);
  assert.deepEqual(extractMapLinks(item.description), [first, second]);
});
