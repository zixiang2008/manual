import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesGoogleResult, orderPlaceLinks } from '../scripts/place-identity.mjs';

test('a single exact Notion name match becomes the primary Maps URL', () => {
  const wrong = 'https://www.google.com/maps/place/Another+Cafe';
  const correct = 'https://www.google.com/maps/place/Ping+River+Cafe';
  assert.deepEqual(orderPlaceLinks({ name: 'Ping River Cafe', sourceTitle: '安静 // Ping River Cafe // 咖啡', maps: [wrong, correct] }), {
    links: [correct, wrong], multi: true, confirmed: true
  });
});

test('Google photos are eligible only after the upstream place identity matches', () => {
  const item = { name: 'Ping River Cafe', placeId: 'fixture-ping' };
  assert.equal(matchesGoogleResult(item, { id: 'fixture-other', displayName: { text: 'Ping River Cafe' } }), false);
  assert.equal(matchesGoogleResult(item, { id: 'fixture-ping' }), true);
  assert.equal(matchesGoogleResult({ name: item.name }, { displayName: { text: 'Another Cafe' } }), false);
});

test('ambiguous or conflicting map links keep their original order for review', () => {
  const links = ['https://maps.app.goo.gl/ShortLink', 'https://www.google.com/maps/place/Other+Cafe'];
  assert.deepEqual(orderPlaceLinks({ name: 'Other Cafe', sourceTitle: '安静 // Different Cafe // 咖啡', maps: links }), {
    links, multi: true, confirmed: false
  });
});
