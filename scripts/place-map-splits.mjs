const webLinks = /https?:\/\/[^\s<>"'，。；、）】]+/giu;

export function extractMapLinks(text) {
  if (typeof text !== 'string') return [];
  return [...text.matchAll(webLinks)].map(match => match[0].replace(/[)\].,;]+$/, '')).filter(value => {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
      if (url.hostname === 'maps.app.goo.gl' || url.hostname === 'maps.google.com') return true;
      return ['goo.gl', 'google.com', 'www.google.com'].includes(url.hostname) && /^\/maps(?:\/|$)/.test(url.pathname);
    } catch {
      return false;
    }
  });
}

function stripMovedLinks(text, moved) {
  if (typeof text !== 'string') return text;
  return text.replace(webLinks, match => {
    const url = match.replace(/[)\].,;]+$/, '');
    return moved.has(url) ? '' : match;
  }).replace(/\n(?:[ \t]*\n){2,}/g, '\n\n').trim();
}

export function applyMapSplit(item, split) {
  if (!split || !Array.isArray(split.links)) return item;
  const moved = new Set(split.links);
  const retained = [...new Set(item.maps || [])].filter(url => url === split.primary || !moved.has(url));
  const maps = split.primary && !item.suppressMap && !retained.includes(split.primary) && !retained.length ? [split.primary] : retained;
  const blocks = (item.blocks || []).flatMap(block => {
    if (['code', 'image', 'divider'].includes(block.type)) return [block];
    const { url, ...rest } = block;
    const text = stripMovedLinks(block.text, moved);
    const keepUrl = url && !moved.has(url);
    if (url && !keepUrl && (!text || text === '相关链接')) return [];
    return text || keepUrl ? [{ ...rest, ...(text === undefined ? {} : { text }), ...(keepUrl ? { url } : {}) }] : [];
  });
  return {
    ...item, maps, blocks,
    hint: stripMovedLinks(item.hint, moved),
    description: stripMovedLinks(item.description, moved),
    links: (item.links || []).filter(link => !moved.has(typeof link === 'string' ? link : link.url)),
    relatedPlaceIds: [...new Set(split.related || [])].filter(id => id !== item.id)
  };
}
