import { CATEGORIES, normalizeLegacyTags } from './standard-place-fields.mjs';

const activities = [
  ['冷浴', /冷浴|冰浴|ice bath|cold plunge/iu],
  ['桑拿', /桑拿|sauna|herbal steam/iu],
  ['温泉', /温泉|onsen|hot springs?/iu],
  ['游泳', /游泳|swimming pool|สระว่ายน้ำ/iu],
  ['健身房', /健身|fitness|\bgym\b|muscular lair/iu],
  ['瑜伽', /瑜伽|yoga/iu], ['网球', /网球|tennis/iu], ['高尔夫', /高尔夫|golf/iu],
  ['桌球', /桌球|台球|snooker|pool hall|billiard/iu], ['攀岩', /攀岩|climbing/iu],
  ['咖啡馆', /咖啡|coffee|café|\bcafe\b|คาเฟ่/iu],
  ['面包', /面包|bakery|sourdough/iu], ['茶饮', /茶饮|tea and|tea house/iu],
  ['牛肉面', /牛肉面|beef noodles?/iu], ['麻辣烫', /麻辣烫|malatang/iu],
  ['素食', /素食|vegan|vegetarian/iu], ['海鲜', /海鲜|seafood/iu],
  ['按摩', /按摩|massage|นวด/iu], ['青旅', /青旅|hostel/iu], ['酒店', /酒店|\bhotel\b/iu],
  ['寺庙', /寺庙|\btemple\b|^wat\s/iu], ['瀑布', /瀑布|waterfall/iu],
  ['购物中心', /商场|购物中心|shopping cent[er]+|^one nimman$/iu],
  ['市集', /市集|夜市|\bmarket\b/iu], ['电影院', /电影院|cineplex|cinema/iu],
  ['换汇', /换汇|money exchange/iu], ['办公', /办公|co[ -]?working/iu]
];
const areas = [
  ['宁曼', /宁曼|nimman(?:a|h|ha)?/iu], ['古城', /古城|old\s*(?:city|town)|si phum|phra sing/iu],
  ['杭东', /杭东|hang dong/iu], ['湄林', /湄林|mae rim/iu], ['清道', /清道|chiang dao/iu],
  ['南奔', /南奔|lamphun/iu], ['长康路', /长康|chang ?khl?an/iu], ['塔佩门', /塔佩|tha ?phae/iu],
  ['昌普', /chang phueak|chang phuak|ช้างเผือก/iu], ['海牙区', /hai ?ya|หายยา/iu],
];

export function suggestPlaceLabels(item) {
  const labels = normalizeLegacyTags(item.labels);
  const name = [item.name, item.linkName, item.memoryKeyword].filter(Boolean).join(' ');
  const location = [item.address, item.name].filter(Boolean).join(' ');
  const existing = new Set(labels);
  const signals = [
    ...(item.recordKind === 'article' ? ['攻略'] : []),
    ...activities.filter(([, pattern]) => pattern.test(name)).map(([label]) => label),
    ...areas.filter(([, pattern]) => pattern.test(location)).map(([label]) => label),
    ...(item.categoryIds || []).map(id => CATEGORIES[id]).filter(Boolean)
  ];
  for (const signal of signals) {
    if (labels.length >= 3) break;
    if (!existing.has(signal)) { labels.push(signal); existing.add(signal); }
  }
  return labels;
}
