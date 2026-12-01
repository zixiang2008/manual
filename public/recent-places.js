const windowMs = 30 * 24 * 60 * 60 * 1000;

export function recentPlaces(items, now = Date.now()) {
  return items.map(item => ({ item, created: Date.parse(item.firstAddedAt || item.contributedAt || '') }))
    .filter(({ created }) => Number.isFinite(created) && created <= now && created > now - windowMs)
    .sort((a, b) => b.created - a.created || a.item.id.localeCompare(b.item.id))
    .map(({ item }) => item);
}
