import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendationBatch } from '../public/home-recommendations.js';

test('recommendation themes select related places and rotate sets of five', () => {
  const options = Array.from({ length: 12 }, (_, id) => ({ id, category: '泰餐' }));
  options.push({ id: 12, category: '温泉' }, { id: 13, category: '桌游' });
  assert.deepEqual(recommendationBatch(options, 'eat', 0).map(item => item.id), [0, 1, 2, 3, 4]);
  assert.deepEqual(recommendationBatch(options, 'eat', 1).map(item => item.id), [5, 6, 7, 8, 9]);
  assert.deepEqual(recommendationBatch(options, 'eat', 2).map(item => item.id), [10, 11, 0, 1, 2]);
  assert.deepEqual(recommendationBatch(options, 'relax').map(item => item.id), [12]);
  assert.deepEqual(recommendationBatch(options, 'play').map(item => item.id), [13]);
});
