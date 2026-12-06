import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, normalizeLegacyTags, proposeCategoryIds, validateStandardFields } from '../scripts/standard-place-fields.mjs';

test('strict standard fields accept one to three categories and optional short labels', () => {
  assert.equal(Object.keys(CATEGORIES).length, 9);
  assert.deepEqual(validateStandardFields(['food', 'coffee'], ['  早餐 ', '', '早餐']), { categoryIds: ['food', 'coffee'], labels: ['早餐'] });
  assert.throws(() => validateStandardFields(['food', 'food']));
  assert.throws(() => validateStandardFields(['unknown']));
  assert.throws(() => validateStandardFields(['food'], ['六个字的标签']));
  assert.throws(() => validateStandardFields(['food'], ['一', '二', '三', '四', '五', '六']));
});

test('migration cleans and truncates tags without adding tags or guessing unmatched categories', () => {
  assert.deepEqual(normalizeLegacyTags(['  清迈大学后面', '', '清迈大学后', '冷浴', '🧊户外泳池', '第五', '舍弃']), ['清迈大学后', '冷浴', '🧊户外泳池', '第五', '舍弃']);
  assert.deepEqual(normalizeLegacyTags(undefined), []);
  assert.deepEqual(proposeCategoryIds({ name: 'Cold Plunge & Coffee' }), ['cold_bath', 'coffee']);
  assert.deepEqual(proposeCategoryIds({ name: '未命名地点' }), []);
});
