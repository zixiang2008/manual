const key = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, '');

export function googlePlaceIdentity(value) {
  try {
    const url = new URL(value);
    if (!['www.google.com', 'google.com', 'maps.google.com'].includes(url.hostname) || url.protocol !== 'https:') return '';
    const slug = url.pathname.match(/^\/maps\/place\/([^/]+)/)?.[1];
    return slug ? key(decodeURIComponent(slug.replaceAll('+', ' '))) : '';
  } catch { return ''; }
}

export function orderPlaceLinks(item) {
  const links = [...new Set(Array.isArray(item.maps) ? item.maps.filter(Boolean) : [])];
  const sourceParts = String(item.sourceTitle || '').split(/\s*\/\/\s*/);
  const sourceName = sourceParts.length >= 3 ? sourceParts[1] : '';
  const aliases = new Set([item.name, item.placeName, sourceName].map(key).filter(value => value.length >= 3));
  const matches = links.filter(link => aliases.has(googlePlaceIdentity(link)));
  const confirmed = matches.length === 1 && (!sourceName || googlePlaceIdentity(matches[0]) === key(sourceName));
  return { links: confirmed ? [matches[0], ...links.filter(link => link !== matches[0])] : links, confirmed, multi: links.length > 1 };
}

export async function resolveMapsIdentity(link, fetcher = fetch) {
  const direct = googlePlaceIdentity(link);
  if (direct) return direct;
  try {
    let url = new URL(link);
    for (let hop = 0; hop < 4; hop++) {
      if (url.protocol !== 'https:' || url.username || url.password || url.port ||
          !['maps.app.goo.gl', 'goo.gl', 'maps.google.com', 'www.google.com', 'google.com'].includes(url.hostname)) return '';
      if (url.hostname === 'maps.google.com' && url.searchParams.has('ftid')) {
        return key(url.searchParams.get('q')?.split(',')[0]);
      }
      const match = googlePlaceIdentity(url.href);
      if (match) return match;
      const response = await fetcher(url, { redirect: 'manual', signal: AbortSignal.timeout(4000) });
      const next = response.headers.get('location');
      await response.body?.cancel();
      if (!next) return '';
      url = new URL(next, url);
    }
  } catch {}
  return '';
}

export function matchesPlaceName(item, identity) {
  const original = String(item.sourceTitle || '').split(/\s*\/\/\s*/);
  const expected = original.length >= 3 ? [original[1]] : [item.name, item.placeName];
  return identity.length >= 3 && expected.some(name => key(name) === identity);
}

export function matchesGoogleResult(item, result) {
  if (!result) return false;
  if (item.placeId && result.id) return item.placeId === result.id;
  const known = googlePlaceIdentity(item.maps?.[0]);
  const actual = googlePlaceIdentity(result.googleMapsUri);
  if (known && actual) return known === actual;
  return matchesPlaceName(item, key(result.displayName?.text));
}
