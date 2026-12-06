import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesPlaceQuery } from '../public/place-search.js';

test('Name and labels support case-insensitive token matching in any order', () => {
  const item = { linkName: 'Ping River Cafe', labels: ['河景', '停车方便'] };
  assert.ok(matchesPlaceQuery(item, '河景  RIVER   停车'));
  assert.ok(matchesPlaceQuery(item, 'Ｃａｆｅ　河景'));
  assert.ok(!matchesPlaceQuery(item, '河景 山景'));
});
