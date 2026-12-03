import { readFileSync } from 'node:fs';
import { orderPlaceLinks, googlePlaceIdentity, resolveMapsIdentity, matchesPlaceName } from './place-identity.mjs';
import { CATEGORIES, proposeCategoryIds } from './standard-place-fields.mjs';

const [guideFile = 'data/places.json', cacheFile = 'data/google-maps-cache.json'] = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const items = read(guideFile).items, cache = read(cacheFile).items;
const metrics = { total: items.length, multi: 0, reordered: 0, multiUnresolved: 0, missingLink: 0, unconfirmedLink: 0, belowTwoPhotoRefs: 0, differentSnapshotPlace: 0, provisional: 0 };
const groups = Object.fromEntries(Object.values(CATEGORIES).map(name => [name, 0]));
for (const item of items) {
  const { links, confirmed, multi } = orderPlaceLinks(item);
  if (multi) metrics.multi++;
  if (multi && !confirmed) metrics.multiUnresolved++;
  if (!links.length) metrics.missingLink++;
  if (links.length && !confirmed) metrics.unconfirmedLink++;
  if (links[0] !== item.maps?.[0]) metrics.reordered++;
  const cached = cache[item.id], match = googlePlaceIdentity(links[0]), snapshot = googlePlaceIdentity(cached?.googleMapsUrl);
  const conflict = match && snapshot && match !== snapshot;
  if (conflict) metrics.differentSnapshotPlace++;
  const photos = new Set([item.cover, ...(item.images || []).map(photo => photo.src), ...(!conflict && !cached?.unavailable && !cached?.error ? cached?.photos || [] : [])].filter(Boolean));
  if (photos.size < 2) metrics.belowTwoPhotoRefs++;
  const ids = proposeCategoryIds(item);
  if (!ids.length) metrics.provisional++;
  for (const id of ids.length ? ids : ['daily_life']) groups[CATEGORIES[id]]++;
}
console.log(JSON.stringify({ metrics, groups }, null, 2));
if (process.argv.includes('--resolve') || process.argv.includes('--resolve-all')) {
  const targets = items.filter(item => process.argv.includes('--resolve-all') ? item.maps?.length : orderPlaceLinks(item).multi);
  const checks = { started: targets.length, uniqueMatch: 0, matchNotFirst: 0, noUniqueMatch: 0, unresolvedLinks: 0, multiple: { uniqueMatch: 0, noUniqueMatch: 0 } };
  for (let index = 0; index < targets.length; index += 6) {
    await Promise.all(targets.slice(index, index + 6).map(async item => {
      const { links } = orderPlaceLinks(item);
      const identities = await Promise.all(links.map(link => resolveMapsIdentity(link)));
      checks.unresolvedLinks += identities.filter(identity => !identity).length;
      const matches = identities.map((identity, index) => matchesPlaceName(item, identity) ? index : -1).filter(index => index >= 0);
      if (matches.length !== 1 || identities.some(identity => !identity)) {
        checks.noUniqueMatch++;
        if (links.length > 1) checks.multiple.noUniqueMatch++;
      }
      else {
        checks.uniqueMatch++;
        if (links.length > 1) checks.multiple.uniqueMatch++;
        if (matches[0] !== 0) checks.matchNotFirst++;
      }
    }));
  }
  console.log(JSON.stringify({ redirectChecks: checks }, null, 2));
}
