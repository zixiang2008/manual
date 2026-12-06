export function matchesPlaceQuery(item, query) {
  const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase();
  const tokens = normalize(query).trim().split(/\s+/u).filter(Boolean);
  const fields = [item.linkName || item.name, item.name, ...(item.labels || [])].map(normalize);
  return tokens.every(token => fields.some(field => field.includes(token)));
}
