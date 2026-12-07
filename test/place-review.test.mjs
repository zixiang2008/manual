import test from 'node:test';
import assert from 'node:assert/strict';
import { placeReviewQueue, reviewIdentity, reviewMapKey } from '../scripts/place-review.mjs';

test('identical store names at different addresses and multiple links are numbered for review', () => {
  const a = { id: 'a', name: 'Same Cafe', maps: ['https://maps.app.goo.gl/one', 'https://maps.app.goo.gl/two'] };
  const b = { id: 'b', name: 'Same Cafe', maps: ['https://maps.app.goo.gl/three'] };
  const queue = placeReviewQueue([a, b], {}, {}, () => 'unverified');
  assert.deepEqual(queue.map(row => row.name), ['Same Cafe 01', 'Same Cafe 03']);
  assert.deepEqual(queue[0].candidates.map(row => row.label), ['Same Cafe 01', 'Same Cafe 02']);
  assert.equal(queue[1].candidates[0].label, 'Same Cafe 03');
  assert.ok(queue[0].reasons.includes('一个名称有多个地图候选'));
  assert.ok(queue[1].reasons.includes('同名记录对应不同地址'));
});

test('confirmation is invalidated by a change of shop identity or links, while photo issues remain', () => {
  const item = { id: 'one', name: 'Fixture', maps: ['https://maps.app.goo.gl/alpha'] };
  const confirmed = { one: { fingerprint: reviewIdentity(item) } };
  const before = placeReviewQueue([item], {}, confirmed, () => 'unverified')[0];
  assert.equal(before.confirmed, true);
  assert.ok(before.reasons.includes('不足两张已验证照片'));
  const after = placeReviewQueue([{ ...item, maps: ['https://maps.app.goo.gl/beta'] }], {}, confirmed, () => 'unverified')[0];
  assert.equal(after.confirmed, false);
  assert.ok(after.reasons.includes('店名与地图待确认'));
});

test('verified remote photos count once per image and articles skip venue checks', () => {
  const place = { id: 'a', name: 'Cafe', photoOrder: ['https://example.test/a', 'https://example.test/b'] };
  const article = { id: 'b', name: 'Reading guide', recordKind: 'article' };
  const same = placeReviewQueue([place, article], {}, {}, () => 'remote_ok:same');
  assert.deepEqual(same.map(row => row.id), ['a']);
  assert.ok(same[0].reasons.includes('不足两张已验证照片'));
  const different = placeReviewQueue([place], {}, {}, src => 'remote_ok:' + src);
  assert.ok(!different[0].reasons.includes('不足两张已验证照片'));
});

test('different Google Maps search queries have distinct review keys', () => {
  const base = 'https://www.google.com/maps/search/?api=1&query=';
  assert.notEqual(reviewMapKey(base + 'Chiang+Mai+Cafe'), reviewMapKey(base + 'Chiang+Mai+Gym'));
  assert.equal(reviewMapKey(base + 'Chiang+Mai+Cafe'), reviewMapKey(base + 'Chiang%20Mai%20Cafe'));
});
