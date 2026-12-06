export const CATEGORIES = Object.freeze({
  food: '美食', coffee: '咖啡', cold_bath: '冷浴', wellness: '保健',
  sports: '运动', recreation: '游玩', culture: '文化', shopping: '购物', daily_life: '生活'
});

const classify = [
  ['cold_bath', /冷浴|冰浴|ice\s*bath|cold\s*plunge|แช่น้ำแข็ง/i],
  ['coffee', /咖啡|coffee|คาเฟ่|กาแฟ|\bcaf[eé]\b/i],
  ['food', /美食|火锅|中餐|泰餐|日料|餐厅|牛肉|素食|烧烤|甜品|早茶|蛋白质|Brunch|BBQ|buffet|restaurant|อาหาร/i],
  ['wellness', /保健|按摩|温泉|养生|医院|spa\b|massage|hospital|sauna|นวด/i],
  ['sports', /运动|健身|游泳|瑜伽|\bgym\b|fitness|yoga|swimming/i],
  ['culture', /文化|寺庙|博物馆|展览|museum|gallery|temple|\bwat\b/i],
  ['shopping', /购物|市集|ตลาด|\bmarket\b|shopping|mall/i],
  ['recreation', /游玩|景点|大自然|瀑布|落日|桌游|酒吧|party|board\s*game|waterfall|nightlife/i],
  ['daily_life', /生活|租车|住宿|客栈|换汇|维修|电影院|紧急|hostel|hotel|repair|rental|laundry/i]
];

export function proposeCategoryIds(item) {
  const idList = item.categoryIds;
  if (Array.isArray(idList) && idList.length >= 1 && idList.length <= 3 &&
      new Set(idList).size === idList.length && idList.every(id => Object.hasOwn(CATEGORIES, id))) return [...idList];
  const selected = Object.entries(CATEGORIES).find(([, label]) => label === item.category);
  if (selected) return [selected[0]];
  const name = [item.name, item.placeName, item.title, item.detailCategory].filter(Boolean).join(' ');
  const group = [item.category, item.reasonTag].filter(Boolean).join(' ');
  const matches = text => classify.filter(([, pattern]) => pattern.test(text)).map(([id]) => id);
  const primary = matches(name);
  if (primary.length) return primary.slice(0, 3);
  return matches(group).slice(0, 3);
}

export function normalizeLegacyTags(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter(value => typeof value === 'string')
    .map(value => Array.from(value.trim()).slice(0, 5).join(''))
    .filter(Boolean))].slice(0, 5);
}

export function validateLabels(labels = []) {
  if (!Array.isArray(labels) || labels.length > 5 ||
      labels.some(label => typeof label !== 'string' || Array.from(label.trim()).length > 5)) {
    throw new Error('最多五个标签，每个最多五个字');
  }
  return normalizeLegacyTags(labels);
}

export function validateStandardFields(categoryIds, labels = []) {
  if (!Array.isArray(categoryIds) || categoryIds.length < 1 || categoryIds.length > 3 ||
      new Set(categoryIds).size !== categoryIds.length || categoryIds.some(id => !Object.hasOwn(CATEGORIES, id))) {
    throw new Error('请选择 1–3 个有效且不重复的标准类别');
  }
  return { categoryIds: [...categoryIds], labels: validateLabels(labels) };
}
