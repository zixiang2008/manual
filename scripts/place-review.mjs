import { createHash } from 'node:crypto';
import { matchesPlaceName, googlePlaceIdentity } from './place-identity.mjs';

export function reviewMapKey(link) {
  try {
    const url = new URL(link);
    const identity = url.searchParams.get('ftid') || decodeURIComponent(url.pathname).match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1];
    const cid = identity?.match(/:0x([0-9a-f]+)$/i)?.[1];
    if (cid) return 'cid:' + BigInt('0x' + cid);
    if (/^\d+$/.test(url.searchParams.get('cid') || '')) return 'cid:' + BigInt(url.searchParams.get('cid'));
    if (url.searchParams.has('query_place_id')) return 'place:' + url.searchParams.get('query_place_id');
    const query = url.searchParams.get('q') || url.searchParams.get('query');
    return url.hostname.replace(/^www\./, '') + url.pathname.replace(/\/$/, '') +
      (query ? '?q=' + query.trim().normalize('NFKC').toLowerCase() : '');
  } catch { return ''; }
}

export function reviewIdentity(item) {
  return createHash('sha256').update(JSON.stringify([item.name, item.displayName, item.address || '', item.maps || [], item.mapCandidates || []])).digest('hex');
}

export function reviewPhotos(item) {
  return [...new Set((item.photoOrder || [item.cover, ...(item.images || []).map(photo => photo.src)]).filter(Boolean))].slice(0, 5);
}

export function placeReviewQueue(items, snapshots, confirmations, photoStatus) {
  items = items.filter(item => item.recordKind !== 'article');
  const mapCounts = new Map();
  const nameGroups = new Map();
  const nameKey = item => String(item.name || item.displayName || item.title || '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, '');
  for (const item of items) {
    const key = reviewMapKey(item.maps?.[0]);
    if (key) mapCounts.set(key, (mapCounts.get(key) || 0) + 1);
    const name = nameKey(item);
    if (name) {
      if (!nameGroups.has(name)) nameGroups.set(name, []);
      nameGroups.get(name).push(item);
    }
  }
  return items.map(item => {
    const reasons = [];
    const fingerprint = reviewIdentity(item);
    const confirmed = confirmations[item.id]?.fingerprint === fingerprint;
    const primary = item.maps?.[0], identity = googlePlaceIdentity(primary);
    const links = [...new Set([...(item.maps || []), ...(item.mapCandidates || [])].filter(link => /^https:\/\//i.test(link)))];
    const sameName = [...(nameGroups.get(nameKey(item)) || [])].sort((a, b) => a.id.localeCompare(b.id));
    const sameNameAddresses = [...new Set(sameName.flatMap(row => [...(row.maps || []), ...(row.mapCandidates || [])].map(reviewMapKey).filter(Boolean)))];
    const sameNameDifferentMaps = sameName.length > 1 && sameNameAddresses.length > 1;
    const numbered = (label, index) => `${label} ${String(index + 1).padStart(2, '0')}`;
    const storeName = item.name || item.displayName || item.title || '未命名地点';
    if (!primary) reasons.push('缺地图');
    else {
      if (!confirmed && (item.mapNeedsReview || !matchesPlaceName(item, identity))) reasons.push('店名与地图待确认');
      if ((mapCounts.get(reviewMapKey(primary)) || 0) > 1) reasons.push('主地图与其他记录重复');
    }
    if (!confirmed && links.length > 1) reasons.push('一个名称有多个地图候选');
    if (!confirmed && sameNameDifferentMaps) reasons.push('同名记录对应不同地址');
    const snapshot = snapshots[item.id] || {};
    const snapshotIdentity = googlePlaceIdentity(snapshot.googleMapsUrl);
    const trusted = !snapshot.error && !snapshot.unavailable && identity && snapshotIdentity === identity;
    if (!item.address && !(trusted && snapshot.address)) reasons.push('缺地址');
    if (!item.contact?.openingHours?.length && !(trusted && snapshot.openingHours?.length)) reasons.push('缺营业时间');
    if (!item.contact?.phone && !(trusted && snapshot.phone)) reasons.push('缺电话');
    if (!item.contact?.website && !(trusted && snapshot.website)) reasons.push('缺官网');
    if (!Number.isFinite(item.location?.lat) || !Number.isFinite(item.location?.lng)) reasons.push('缺坐标');
    const photos = reviewPhotos(item);
    const states = photos.map(src => ({ src, status: photoStatus(src, item.id) }));
    const verified = new Set(states.flatMap(({ src, status }) =>
      status === 'local_ok' ? [src] : status?.startsWith('remote_ok:') ? [status] : []));
    if (verified.size < 2) reasons.push('不足两张已验证照片');
    if (states.some(({ status }) => status === 'invalid_local')) reasons.push('存在无效或不兼容的本地照片');
    const indexFor = (url, fallback) => {
      const index = sameNameAddresses.indexOf(reviewMapKey(url));
      return sameNameDifferentMaps && index >= 0 ? index : fallback;
    };
    const name = sameNameDifferentMaps ? numbered(storeName, indexFor(primary, sameName.findIndex(row => row.id === item.id))) : storeName;
    const needsIdentityReview = reasons.some(reason => ['缺地图', '店名与地图待确认', '主地图与其他记录重复', '一个名称有多个地图候选', '同名记录对应不同地址'].includes(reason));
    return {
      id: item.id, name, storeName, primary: primary || '', reasons, needsIdentityReview, confirmed, fingerprint,
      candidates: links.map((url, index) => ({ url, label: numbered(storeName, indexFor(url, index)) }))
    };
  }).filter(row => row.reasons.length);
}
