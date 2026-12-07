import test from 'node:test';
import assert from 'node:assert/strict';
import { simplifyPlaceContent, mergeNotionPlace } from '../scripts/simplify-place-content.mjs';

test('converts visible text and preserves links, code, IDs and timestamps', () => {
  const item = { id: '繁體', title: '寧曼咖啡', description: '營業資訊 https://example.test/繁體',
    labels: ['適合聚會'], blocks: [{ type: 'code', text: '繁體' }], createdAt: '2026-12-06' };
  const result = simplifyPlaceContent(item);
  assert.deepEqual(result, { ...item, title: '宁曼咖啡', description: '营业资讯 https://example.test/繁體', labels: ['适合聚会'] });
});

test('Notion refresh keeps verified facts only when primary map has not changed', () => {
  const existing = { maps: ['old'], address: '清迈', contact: { phone: '123' } };
  assert.deepEqual(mergeNotionPlace({ maps: ['old'], name: '寧曼' }, existing, 'today'),
    { maps: ['old'], name: '宁曼', address: '清迈', contact: { phone: '123' } });
  assert.deepEqual(mergeNotionPlace({ maps: ['new'] }, existing, 'today'), { maps: ['new'] });
  assert.equal(mergeNotionPlace({ maps: ['new'] }, undefined, 'today').firstAddedAt, 'today');
});
