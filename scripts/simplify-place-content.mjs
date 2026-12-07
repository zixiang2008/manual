import OpenCC from 'opencc-js';

const convert = OpenCC.Converter({ from: 't', to: 'cn' });
const textFields = new Set([
  'title', 'sourceTitle', 'hint', 'name', 'placeName', 'displayName', 'description',
  'memoryKeyword', 'memoryLabel', 'category', 'detailCategory', 'reasonTag', 'customPrefix',
  'address', 'openingHours', 'tags', 'labels', 'categories', 'caption', 'text', 'content'
]);

export function simplifyPlaceContent(value, field = '') {
  if (Array.isArray(value)) return value.map(entry => simplifyPlaceContent(entry, field));
  if (value && typeof value === 'object') {
    if (value.type === 'code') return value;
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, simplifyPlaceContent(entry, key)]));
  }
  if (typeof value !== 'string' || !textFields.has(field) || !/\p{Script=Han}/u.test(value)) return value;
  return value.split(/(https?:\/\/[^\s<>]+)/iu).map((part, index) => index % 2 ? part : convert(part)).join('');
}

export function mergeNotionPlace(incoming, previous, now) {
  const item = simplifyPlaceContent(incoming);
  const firstAddedAt = previous ? previous.firstAddedAt : now;
  if (previous && item.maps?.[0] && item.maps[0] === previous.maps?.[0]) {
    if (previous.address && !item.address) item.address = previous.address;
    const contact = { ...item.contact };
    for (const field of ['phone', 'website', 'openingHours']) {
      if (!contact[field]?.length && previous.contact?.[field]?.length) contact[field] = previous.contact[field];
    }
    if (Object.keys(contact).length) item.contact = contact;
    if (previous.location && !item.location) item.location = previous.location;
  }
  return firstAddedAt ? { ...item, firstAddedAt } : item;
}
