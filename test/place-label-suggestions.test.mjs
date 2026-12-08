import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestPlaceLabels } from '../scripts/place-label-suggestions.mjs';

test('suggestions come from the current place and retain maintained labels', () => {
  const item = { name: 'Example Swimming Pool', address: 'Nimman, Chiang Mai',
    labels: ['恒温'], categoryIds: ['sports'], description: '旁边还有温泉' };
  assert.deepEqual(suggestPlaceLabels(item), ['恒温', '游泳', '宁曼']);
  assert.deepEqual(suggestPlaceLabels({ ...item, labels: ['一', '二', '三', '四'] }), ['一', '二', '三', '四']);
  assert.deepEqual(suggestPlaceLabels({ name: '未知', categoryIds: [] }), []);
});
