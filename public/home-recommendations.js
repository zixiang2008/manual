const themes = {
  eat: /美食|中餐|泰餐|日料|餐厅|火锅|烧烤|甜品|自助|减脂餐|肉食|素食|brunch|restaurant|buffet|bbq|อาหาร/i,
  play: /游玩|景点|大自然|落日|周边好玩|有趣的活动|瀑布|桌游|市集|文化|博物馆|寺庙|party|waterfall|board.?game|museum|temple/i,
  relax: /放松|保健|温泉|按摩|冷浴|养生|瑜伽|咖啡|spa\b|massage|sauna|cold.?plunge|yoga|coffee|café|นวด/i
};

export function recommendationBatch(items, theme, round = 0) {
  if (!Object.hasOwn(themes, theme)) return [];
  const pattern = themes[theme];
  const matches = items.filter(item => pattern.test([
    item.category, item.detailCategory, ...(item.categoryIds || []), item.name, item.memoryKeyword
  ].filter(Boolean).join(' ')));
  if (matches.length <= 5) return matches;
  const offset = (round * 5) % matches.length;
  return Array.from({ length: 5 }, (_, index) => matches[(offset + index) % matches.length]);
}
