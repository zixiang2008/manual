import test from 'node:test';
import assert from 'node:assert/strict';
import { recentPlaces } from '../public/recent-places.js';

test('recent places use first addition, exclude unknown and expired records, and sort newest first', () => {
  const items = [
    { id: 'unknown', lastEdited: '2026-12-02' },
    { id: 'manual', contributedAt: '2026-11-25T12:00:00Z' },
    { id: 'notion', firstAddedAt: '2026-12-01T12:00:00Z' },
    { id: 'expired', firstAddedAt: '2026-11-02T12:00:00Z', lastEdited: '2026-12-02' },
    { id: 'future', firstAddedAt: '2026-12-03T00:00:00Z' }
  ];
  assert.deepEqual(recentPlaces(items, Date.parse('2026-12-02T12:00:00Z')).map(item => item.id), ['notion', 'manual']);
});
