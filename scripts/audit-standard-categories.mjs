import { readFileSync } from 'node:fs';
import { CATEGORIES, normalizeLegacyTags, proposeCategoryIds } from './standard-place-fields.mjs';

const [guidePath = 'data/places.json', contributionsPath] = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const guide = read(guidePath).items;
const contributions = contributionsPath ? read(contributionsPath) : [];
const placeRows = [...guide, ...contributions.filter(row => row.status !== 'removed').map(row => ({ ...row, id: 'community-' + row.id }))];
const counts = Object.fromEntries(Object.keys(CATEGORIES).map(id => [id, 0]));
const needsReview = [];
let changedTags = 0;
for (const row of placeRows) {
  const proposed = proposeCategoryIds(row);
  for (const id of proposed) counts[id]++;
  if (!proposed.length) needsReview.push(row.id);
  if (JSON.stringify(normalizeLegacyTags(row.labels ?? row.tags)) !== JSON.stringify(row.labels ?? row.tags ?? [])) changedTags++;
}
console.log(JSON.stringify({ guide: guide.length, submissions: contributions.length, active: placeRows.length, provisionalCategoryCounts: counts, changedTags, needsReview }, null, 2));
