// Writes the synthetic ODPT fixtures in fixtures/odpt/. Output is hand-curated sample data
// shaped like ODPT API v4 responses (see docs/odpt-api-notes.md); it is NOT real ODPT data.
// Usage: node scripts/gen-fixtures.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "odpt");
const DATE = "2026-11-10T08:15:00+09:00";
const CONTEXT = "http://vocab.odpt.org/context_odpt.jsonld";

// Station names: id part -> [ja, en, ja-Hrkt, ko, zh-Hans, zh-Hant, lat, long]
const NAMES = {
  Shinjuku: ["新宿", "Shinjuku", "しんじゅく", "신주쿠", "新宿", "新宿", 35.6919, 139.7006],
  ShinjukuSanchome: ["新宿三丁目", "Shinjuku-sanchome", "しんじゅくさんちょうめ", "신주쿠산초메", "新宿三丁目", "新宿三丁目", 35.6907, 139.7066],
  ShinjukuGyoemmae: ["新宿御苑前", "Shinjuku-gyoemmae", "しんじゅくぎょえんまえ", "신주쿠교엔마에", "新宿御苑前", "新宿御苑前", 35.6885, 139.7105],
  YotsuyaSanchome: ["四谷三丁目", "Yotsuya-sanchome", "よつやさんちょうめ", "요쓰야산초메", "四谷三丁目", "四谷三丁目", 35.6880, 139.7203],
  Yotsuya: ["四ツ谷", "Yotsuya", "よつや", "요쓰야", "四谷", "四谷", 35.6847, 139.7302],
  AkasakaMitsuke: ["赤坂見附", "Akasaka-mitsuke", "あかさかみつけ", "아카사카미쓰케", "赤坂见附", "赤坂見附", 35.6770, 139.7371],
  KokkaiGijidomae: ["国会議事堂前", "Kokkai-gijidomae", "こっかいぎじどうまえ", "국회의사당앞", "国会议事堂前", "國會議事堂前", 35.6741, 139.7450],
  Kasumigaseki: ["霞ケ関", "Kasumigaseki", "かすみがせき", "가스미가세키", "霞关", "霞關", 35.6738, 139.7508],
  Ginza: ["銀座", "Ginza", "ぎんざ", "긴자", "银座", "銀座", 35.6717, 139.7650],
  Tokyo: ["東京", "Tokyo", "とうきょう", "도쿄", "东京", "東京", 35.6812, 139.7649],
  Otemachi: ["大手町", "Otemachi", "おおてまち", "오테마치", "大手町", "大手町", 35.6863, 139.7663],
  Awajicho: ["淡路町", "Awajicho", "あわじちょう", "아와지초", "淡路町", "淡路町", 35.6951, 139.7676],
  Ochanomizu: ["御茶ノ水", "Ochanomizu", "おちゃのみず", "오차노미즈", "御茶之水", "御茶之水", 35.7006, 139.7647],
  HongoSanchome: ["本郷三丁目", "Hongo-sanchome", "ほんごうさんちょうめ", "혼고산초메", "本乡三丁目", "本鄉三丁目", 35.7071, 139.7604],
  Korakuen: ["後楽園", "Korakuen", "こうらくえん", "고라쿠엔", "后乐园", "後樂園", 35.7080, 139.7518],
  Shibuya: ["渋谷", "Shibuya", "しぶや", "시부야", "涩谷", "澀谷", 35.6590, 139.7016],
  OmoteSando: ["表参道", "Omote-sando", "おもてさんどう", "오모테산도", "表参道", "表參道", 35.6652, 139.7123],
  Gaiemmae: ["外苑前", "Gaiemmae", "がいえんまえ", "가이엔마에", "外苑前", "外苑前", 35.6704, 139.7178],
  AoyamaItchome: ["青山一丁目", "Aoyama-itchome", "あおやまいっちょうめ", "아오야마잇초메", "青山一丁目", "青山一丁目", 35.6727, 139.7240],
  TameikeSanno: ["溜池山王", "Tameike-sanno", "ためいけさんのう", "다메이케산노", "溜池山王", "溜池山王", 35.6737, 139.7414],
  Toranomon: ["虎ノ門", "Toranomon", "とらのもん", "도라노몬", "虎之门", "虎之門", 35.6702, 139.7498],
  Shimbashi: ["新橋", "Shimbashi", "しんばし", "신바시", "新桥", "新橋", 35.6667, 139.7584],
  Kyobashi: ["京橋", "Kyobashi", "きょうばし", "교바시", "京桥", "京橋", 35.6767, 139.7701],
  Nihombashi: ["日本橋", "Nihombashi", "にほんばし", "니혼바시", "日本桥", "日本橋", 35.6820, 139.7740],
  Mitsukoshimae: ["三越前", "Mitsukoshimae", "みつこしまえ", "미쓰코시마에", "三越前", "三越前", 35.6871, 139.7731],
  Kanda: ["神田", "Kanda", "かんだ", "간다", "神田", "神田", 35.6930, 139.7710],
  Suehirocho: ["末広町", "Suehirocho", "すえひろちょう", "스에히로초", "末广町", "末廣町", 35.7027, 139.7717],
  UenoHirokoji: ["上野広小路", "Ueno-hirokoji", "うえのひろこうじ", "우에노히로코지", "上野广小路", "上野廣小路", 35.7078, 139.7726],
  Ueno: ["上野", "Ueno", "うえの", "우에노", "上野", "上野", 35.7114, 139.7766],
  MeijiJingumae: ["明治神宮前〈原宿〉", "Meiji-jingumae <Harajuku>", "めいじじんぐうまえ", "메이지진구마에〈하라주쿠〉", "明治神宫前〈原宿〉", "明治神宮前〈原宿〉", 35.6686, 139.7056],
  Nogizaka: ["乃木坂", "Nogizaka", "のぎざか", "노기자카", "乃木坂", "乃木坂", 35.6662, 139.7263],
  Akasaka: ["赤坂", "Akasaka", "あかさか", "아카사카", "赤坂", "赤坂", 35.6720, 139.7365],
  Hibiya: ["日比谷", "Hibiya", "ひびや", "히비야", "日比谷", "日比谷", 35.6748, 139.7598],
  Nijubashimae: ["二重橋前〈丸の内〉", "Nijubashimae <Marunouchi>", "にじゅうばしまえ", "니주바시마에〈마루노우치〉", "二重桥前〈丸之内〉", "二重橋前〈丸之內〉", 35.6804, 139.7620],
  ShinOchanomizu: ["新御茶ノ水", "Shin-ochanomizu", "しんおちゃのみず", "신오차노미즈", "新御茶之水", "新御茶之水", 35.6973, 139.7655],
  NagatachoZ: ["永田町", "Nagatacho", "ながたちょう", "나가타초", "永田町", "永田町", 35.6786, 139.7404],
  Hanzomon: ["半蔵門", "Hanzomon", "はんぞうもん", "한조몬", "半藏门", "半藏門", 35.6857, 139.7415],
  Kudanshita: ["九段下", "Kudanshita", "くだんした", "구단시타", "九段下", "九段下", 35.6955, 139.7514],
  Jimbocho: ["神保町", "Jimbocho", "じんぼうちょう", "진보초", "神保町", "神保町", 35.6959, 139.7577],
  Iidabashi: ["飯田橋", "Iidabashi", "いいだばし", "이다바시", "饭田桥", "飯田橋", 35.7020, 139.7449],
  Takebashi: ["竹橋", "Takebashi", "たけばし", "다케바시", "竹桥", "竹橋", 35.6904, 139.7576],
  Kayabacho: ["茅場町", "Kayabacho", "かやばちょう", "가야바초", "茅场町", "茅場町", 35.6797, 139.7800],
  Mita: ["三田", "Mita", "みた", "미타", "三田", "三田", 35.6481, 139.7480],
  Shibakoen: ["芝公園", "Shibakoen", "しばこうえん", "시바코엔", "芝公园", "芝公園", 35.6543, 139.7493],
  Onarimon: ["御成門", "Onarimon", "おなりもん", "오나리몬", "御成门", "御成門", 35.6614, 139.7513],
  Uchisaiwaicho: ["内幸町", "Uchisaiwaicho", "うちさいわいちょう", "우치사이와이초", "内幸町", "內幸町", 35.6697, 139.7556],
  Suidobashi: ["水道橋", "Suidobashi", "すいどうばし", "스이도바시", "水道桥", "水道橋", 35.7036, 139.7514],
  Kasuga: ["春日", "Kasuga", "かすが", "가스가", "春日", "春日", 35.7092, 139.7533],
  Akebonobashi: ["曙橋", "Akebonobashi", "あけぼのばし", "아케보노바시", "曙桥", "曙橋", 35.6924, 139.7230],
  Ichigaya: ["市ヶ谷", "Ichigaya", "いちがや", "이치가야", "市谷", "市谷", 35.6914, 139.7357],
  Ogawamachi: ["小川町", "Ogawamachi", "おがわまち", "오가와마치", "小川町", "小川町", 35.6950, 139.7666],
  Iwamotocho: ["岩本町", "Iwamotocho", "いわもとちょう", "이와모토초", "岩本町", "岩本町", 35.6956, 139.7759],
  Tochomae: ["都庁前", "Tochomae", "とちょうまえ", "도초마에", "都厅前", "都廳前", 35.6906, 139.6926],
  ShinjukuNishiguchi: ["新宿西口", "Shinjuku-nishiguchi", "しんじゅくにしぐち", "신주쿠니시구치", "新宿西口", "新宿西口", 35.6932, 139.6990],
  HigashiShinjuku: ["東新宿", "Higashi-shinjuku", "ひがししんじゅく", "히가시신주쿠", "东新宿", "東新宿", 35.6979, 139.7075],
  WakamatsuKawada: ["若松河田", "Wakamatsu-kawada", "わかまつかわだ", "와카마쓰카와다", "若松河田", "若松河田", 35.6990, 139.7187],
  UshigomeYanagicho: ["牛込柳町", "Ushigome-yanagicho", "うしごめやなぎちょう", "우시고메야나기초", "牛込柳町", "牛込柳町", 35.6996, 139.7246],
  UshigomeKagurazaka: ["牛込神楽坂", "Ushigome-kagurazaka", "うしごめかぐらざか", "우시고메카구라자카", "牛込神乐坂", "牛込神樂坂", 35.7004, 139.7353],
  UenoOkachimachi: ["上野御徒町", "Ueno-okachimachi", "うえのおかちまち", "우에노오카치마치", "上野御徒町", "上野御徒町", 35.7076, 139.7742],
  Yoyogi: ["代々木", "Yoyogi", "よよぎ", "요요기", "代代木", "代代木", 35.6830, 139.7020],
  KokuritsuKyogijo: ["国立競技場", "Kokuritsu-kyogijo", "こくりつきょうぎじょう", "고쿠리쓰쿄기조", "国立竞技场", "國立競技場", 35.6798, 139.7148],
  Roppongi: ["六本木", "Roppongi", "ろっぽんぎ", "롯폰기", "六本木", "六本木", 35.6634, 139.7316],
  Azabujuban: ["麻布十番", "Azabu-juban", "あざぶじゅうばん", "아자부주반", "麻布十番", "麻布十番", 35.6555, 139.7368],
  Daimon: ["大門", "Daimon", "だいもん", "다이몬", "大门", "大門", 35.6566, 139.7547],
};

// Railways: [operator, railway, title ja, title en, lineCode, color, stations [idPart, code, minutesToNext]]
const RAILWAYS = [
  ["TokyoMetro", "Marunouchi", "丸ノ内線", "Marunouchi Line", "M", "#F62E36", [
    ["Shinjuku", "M08", 2], ["ShinjukuSanchome", "M09", 1], ["ShinjukuGyoemmae", "M10", 2], ["YotsuyaSanchome", "M11", 2],
    ["Yotsuya", "M12", 2], ["AkasakaMitsuke", "M13", 2], ["KokkaiGijidomae", "M14", 1], ["Kasumigaseki", "M15", 2],
    ["Ginza", "M16", 2], ["Tokyo", "M17", 1], ["Otemachi", "M18", 2], ["Awajicho", "M19", 2], ["Ochanomizu", "M20", 2],
    ["HongoSanchome", "M21", 2], ["Korakuen", "M22", 0]]],
  ["TokyoMetro", "Ginza", "銀座線", "Ginza Line", "G", "#FF9500", [
    ["Shibuya", "G01", 2], ["OmoteSando", "G02", 1], ["Gaiemmae", "G03", 2], ["AoyamaItchome", "G04", 2],
    ["AkasakaMitsuke", "G05", 2], ["TameikeSanno", "G06", 1], ["Toranomon", "G07", 2], ["Shimbashi", "G08", 2],
    ["Ginza", "G09", 1], ["Kyobashi", "G10", 2], ["Nihombashi", "G11", 1], ["Mitsukoshimae", "G12", 2], ["Kanda", "G13", 2],
    ["Suehirocho", "G14", 1], ["UenoHirokoji", "G15", 2], ["Ueno", "G16", 0]]],
  ["TokyoMetro", "Chiyoda", "千代田線", "Chiyoda Line", "C", "#00BB85", [
    ["MeijiJingumae", "C03", 2], ["OmoteSando", "C04", 2], ["Nogizaka", "C05", 2], ["Akasaka", "C06", 2],
    ["KokkaiGijidomae", "C07", 1], ["Kasumigaseki", "C08", 2], ["Hibiya", "C09", 1], ["Nijubashimae", "C10", 1],
    ["Otemachi", "C11", 2], ["ShinOchanomizu", "C12", 0]]],
  ["TokyoMetro", "Hanzomon", "半蔵門線", "Hanzomon Line", "Z", "#8F76D6", [
    ["Shibuya", "Z01", 2], ["OmoteSando", "Z02", 2], ["AoyamaItchome", "Z03", 3], ["NagatachoZ", "Z04", 2],
    ["Hanzomon", "Z05", 3], ["Kudanshita", "Z06", 1], ["Jimbocho", "Z07", 2], ["Otemachi", "Z08", 2], ["Mitsukoshimae", "Z09", 0]]],
  ["TokyoMetro", "Tozai", "東西線", "Tozai Line", "T", "#009BBF", [
    ["Iidabashi", "T06", 2], ["Kudanshita", "T07", 2], ["Takebashi", "T08", 1], ["Otemachi", "T09", 2],
    ["Nihombashi", "T10", 1], ["Kayabacho", "T11", 0]]],
  ["Toei", "Mita", "都営三田線", "Toei Mita Line", "I", "#0079C2", [
    ["Mita", "I04", 2], ["Shibakoen", "I05", 1], ["Onarimon", "I06", 2], ["Uchisaiwaicho", "I07", 1], ["Hibiya", "I08", 2],
    ["Otemachi", "I09", 2], ["Jimbocho", "I10", 2], ["Suidobashi", "I11", 2], ["Kasuga", "I12", 0]]],
  ["Toei", "Shinjuku", "都営新宿線", "Toei Shinjuku Line", "S", "#6CBB5A", [
    ["Shinjuku", "S01", 2], ["ShinjukuSanchome", "S02", 2], ["Akebonobashi", "S03", 2], ["Ichigaya", "S04", 2],
    ["Kudanshita", "S05", 2], ["Jimbocho", "S06", 2], ["Ogawamachi", "S07", 2], ["Iwamotocho", "S08", 0]]],
  ["Toei", "Oedo", "都営大江戸線", "Toei Oedo Line", "E", "#B6007A", [
    ["Tochomae", "E28", 2], ["ShinjukuNishiguchi", "E01", 2], ["HigashiShinjuku", "E02", 2], ["WakamatsuKawada", "E03", 1],
    ["UshigomeYanagicho", "E04", 2], ["UshigomeKagurazaka", "E05", 2], ["Iidabashi", "E06", 2], ["Kasuga", "E07", 2],
    ["HongoSanchome", "E08", 2], ["UenoOkachimachi", "E09", 0]]],
  ["Toei", "Oedo", "都営大江戸線", "Toei Oedo Line", "E", "#B6007A", [
    ["Shinjuku", "E27", 2], ["Yoyogi", "E26", 2], ["KokuritsuKyogijo", "E25", 2], ["AoyamaItchome", "E24", 2],
    ["Roppongi", "E23", 2], ["Azabujuban", "E22", 3], ["Daimon", "E20", 0]]],
];

const ns = (op) => `odpt.Operator:${op}`;
const railId = (op, r) => `odpt.Railway:${op}.${r}`;
const stId = (op, r, s) => `odpt.Station:${op}.${r}.${s.replace(/Z$/, "")}`;
const uuid = (n) => `urn:ucode:_00001C000000000000010000030${String(n).padStart(5, "0")}`;
let seq = 0;

function title(idPart) {
  const n = NAMES[idPart];
  if (!n) throw new Error(`no name for ${idPart}`);
  return { ja: n[0], en: n[1], "ja-Hrkt": n[2], ko: n[3], "zh-Hans": n[4], "zh-Hant": n[5] };
}

// Merge the two Oedo segments (the fixture only covers part of the loop) into one railway entry.
const railways = new Map();
for (const [op, r, ja, en, code, color, stations] of RAILWAYS) {
  const key = `${op}.${r}`;
  const prev = railways.get(key);
  if (prev) prev.segments.push(stations);
  else railways.set(key, { op, r, ja, en, code, color, segments: [stations] });
}

const operators = [
  { op: "TokyoMetro", ja: "東京メトロ", en: "Tokyo Metro" },
  { op: "Toei", ja: "都営地下鉄", en: "Toei Subway" },
].map(({ op, ja, en }) => ({
  "@context": CONTEXT, "@id": uuid(++seq), "@type": "odpt:Operator", "dc:date": DATE,
  "owl:sameAs": ns(op), "dc:title": ja, "odpt:operatorTitle": { ja, en },
}));

const railwayDocs = [];
const stationDocs = [];
const travelTimes = [];
for (const { op, r, ja, en, code, color, segments } of railways.values()) {
  const order = [];
  for (const seg of segments) {
    seg.forEach(([s, sc, mins], i) => {
      order.push({ "odpt:index": order.length + 1, "odpt:station": stId(op, r, s), "odpt:stationTitle": { ja: title(s).ja, en: title(s).en } });
      const next = seg[i + 1];
      if (next) travelTimes.push({ railway: railId(op, r), from: stId(op, r, s), to: stId(op, r, next[0]), minutes: mins });
    });
  }
  railwayDocs.push({
    "@context": CONTEXT, "@id": uuid(++seq), "@type": "odpt:Railway", "dc:date": DATE,
    "owl:sameAs": railId(op, r), "dc:title": ja, "odpt:railwayTitle": { ja, en },
    "odpt:kana": "", "odpt:operator": ns(op), "odpt:lineCode": code, "odpt:color": color,
    "odpt:stationOrder": order,
  });
}

// Stations, with odpt:connectingRailway computed from shared names (same id part).
const byPart = new Map();
for (const { op, r, segments } of railways.values())
  for (const seg of segments) for (const [s, sc] of seg) {
    const part = s.replace(/Z$/, "");
    if (!byPart.has(part)) byPart.set(part, []);
    byPart.get(part).push({ op, r, s, sc });
  }
for (const [part, list] of byPart)
  for (const { op, r, s, sc } of list) {
    const n = NAMES[s];
    stationDocs.push({
      "@context": CONTEXT, "@id": uuid(++seq), "@type": "odpt:Station", "dc:date": DATE,
      "owl:sameAs": stId(op, r, s), "dc:title": n[0], "odpt:stationTitle": title(s),
      "odpt:operator": ns(op), "odpt:railway": railId(op, r), "odpt:stationCode": op === "Toei" ? sc.replace(/^([A-Z])/, "$1-") : sc,
      "geo:lat": n[6], "geo:long": n[7],
      "odpt:connectingRailway": list.filter((x) => x.r !== r || x.op !== op).map((x) => railId(x.op, x.r)),
    });
  }

// Barrier-free facilities for the transfer hubs the scenarios use (synthetic).
function elevator(op, station, n, place, area, opts = {}) {
  return {
    "@id": uuid(++seq), "@type": "ug:Elevator",
    "owl:sameAs": `odpt.StationFacility:${op}.${station}.${area === "改札外" ? "Outside" : "Inside"}.Elevator.${n}`,
    "odpt:categoryName": "エレベーター", "odpt:placeName": place, "odpt:locatedAreaName": area,
    "odpt:serviceDetail": [{ "odpt:serviceStartTime": "05:00", "odpt:serviceEndTime": "24:00" }],
    "spac:isAvailableTo": ["spac:Wheelchair", "spac:Stroller"],
    ...opts,
  };
}
function toilet(op, station, n, place) {
  return {
    "@id": uuid(++seq), "@type": "ug:Toilet",
    "owl:sameAs": `odpt.StationFacility:${op}.${station}.Inside.Toilet.${n}`,
    "odpt:categoryName": "トイレ", "odpt:placeName": place, "odpt:locatedAreaName": "改札内",
    "spac:hasAssistant": ["spac:WheelchairAssesible", "ug:BabyChangingTable", "ug:ToiletForOstomate"],
  };
}
function stairsOnlyTransfer(op, station, place) {
  return {
    "@id": uuid(++seq), "@type": "ug:Stairs",
    "owl:sameAs": `odpt.StationFacility:${op}.${station}.Inside.Stairs.1`,
    "odpt:categoryName": "階段", "odpt:placeName": place, "odpt:locatedAreaName": "改札内",
    "odpt:remark": "乗換通路は階段のみ",
  };
}
const facilities = [
  ["TokyoMetro", "Otemachi", [
    elevator("TokyoMetro", "Otemachi", 1, "C13b出入口付近", "改札外"),
    elevator("TokyoMetro", "Otemachi", 2, "丸ノ内線ホーム～千代田線ホーム乗換通路", "改札内"),
    elevator("TokyoMetro", "Otemachi", 3, "半蔵門線ホーム～東西線ホーム乗換通路", "改札内"),
    toilet("TokyoMetro", "Otemachi", 1, "丸ノ内線改札内"),
  ], [["Marunouchi", "Chiyoda", 6, true], ["Chiyoda", "Hanzomon", 7, true], ["Hanzomon", "Tozai", 5, true], ["Marunouchi", "Tozai", 6, true]]],
  ["TokyoMetro", "Kasumigaseki", [
    elevator("TokyoMetro", "Kasumigaseki", 1, "A11出入口付近", "改札外"),
    elevator("TokyoMetro", "Kasumigaseki", 2, "丸ノ内線ホーム～千代田線ホーム乗換通路", "改札内"),
  ], [["Marunouchi", "Chiyoda", 5, true]]],
  ["TokyoMetro", "AkasakaMitsuke", [
    stairsOnlyTransfer("TokyoMetro", "AkasakaMitsuke", "銀座線ホーム～丸ノ内線ホーム（同一ホーム乗換・一部階段）"),
    elevator("TokyoMetro", "AkasakaMitsuke", 1, "10番出入口付近", "改札外"),
  ], [["Ginza", "Marunouchi", 1, true]]],
  ["TokyoMetro", "Ginza", [
    elevator("TokyoMetro", "Ginza", 1, "A7出入口付近", "改札外"),
    elevator("TokyoMetro", "Ginza", 2, "銀座線ホーム～丸ノ内線ホーム乗換通路", "改札内"),
  ], [["Ginza", "Marunouchi", 4, true]]],
  ["TokyoMetro", "Kudanshita", [
    stairsOnlyTransfer("TokyoMetro", "Kudanshita", "東西線ホーム～半蔵門線ホーム乗換通路"),
  ], [["Tozai", "Hanzomon", 4, false]]],
  ["TokyoMetro", "OmoteSando", [
    elevator("TokyoMetro", "OmoteSando", 1, "B2出入口付近", "改札外"),
  ], [["Ginza", "Hanzomon", 1, true], ["Ginza", "Chiyoda", 4, true], ["Chiyoda", "Hanzomon", 4, true]]],
  ["TokyoMetro", "Shinjuku", [
    elevator("TokyoMetro", "Shinjuku", 1, "A17出入口付近", "改札外"),
  ], []],
  ["TokyoMetro", "Korakuen", [
    elevator("TokyoMetro", "Korakuen", 1, "2番出入口付近", "改札外"),
  ], []],
  ["Toei", "Otemachi", [
    elevator("Toei", "Otemachi", 1, "D2出入口付近", "改札外"),
  ], [["Mita", "TokyoMetro.Chiyoda", 6, true]]],
  ["Toei", "Jimbocho", [
    elevator("Toei", "Jimbocho", 1, "A9出入口付近", "改札外"),
    elevator("Toei", "Jimbocho", 2, "三田線ホーム～新宿線ホーム乗換通路", "改札内"),
  ], [["Mita", "Shinjuku", 4, true]]],
  ["Toei", "Kasuga", [
    elevator("Toei", "Kasuga", 1, "A6出入口付近", "改札外"),
  ], [["Mita", "Oedo", 5, true]]],
  ["Toei", "Shinjuku", [
    stairsOnlyTransfer("Toei", "Shinjuku", "新宿線ホーム～大江戸線ホーム乗換通路"),
  ], [["Shinjuku", "Oedo", 6, false]]],
];

const facilityDocs = facilities.map(([op, station, list, transfers]) => {
  const platformInformation = transfers.map(([from, to, mins, stepFree]) => {
    const toRail = to.includes(".") ? `odpt.Railway:${to}` : railId(op, to);
    return {
      "odpt:railway": railId(op, from),
      "odpt:transferInformation": [{ "odpt:railway": toRail, "odpt:necessaryTime": mins }],
      "odpt:barrierfreeFacility": list
        .filter((f) => f["@type"] === (stepFree ? "ug:Elevator" : "ug:Stairs") && f["odpt:locatedAreaName"] === "改札内")
        .map((f) => f["owl:sameAs"]),
    };
  });
  return {
    // odpt:StationFacility is not in API v4; this follows the legacy vocabulary (docs/odpt-api-notes.md 2.5).
    "@context": "http://vocab.odpt.org/context_odpt_StationFacility.jsonld", "@id": uuid(++seq), "@type": "odpt:StationFacility", "dc:date": DATE,
    "owl:sameAs": `odpt.StationFacility:${op}.${station}`, "odpt:operator": ns(op),
    "odpt:barrierfreeFacility": list, "odpt:platformInformation": platformInformation,
  };
});

// Train information: Marunouchi suspended (Ginza–Ochanomizu), Toei Mita delayed, normal elsewhere.
const normalText = { ja: "現在、平常どおり運転しています。", en: "Trains are operating normally." };
const trainInformation = [...railways.values()].map(({ op, r }) => {
  const base = {
    "@context": CONTEXT, "@id": uuid(++seq), "@type": "odpt:TrainInformation",
    "dc:date": DATE, "dct:valid": "2026-11-10T08:20:00+09:00",
    "owl:sameAs": `odpt.TrainInformation:${op}.${r}`, "odpt:operator": ns(op), "odpt:railway": railId(op, r),
    "odpt:timeOfOrigin": DATE,
  };
  if (op === "TokyoMetro" && r === "Marunouchi") {
    return {
      ...base,
      "odpt:timeOfOrigin": "2026-11-10T07:52:00+09:00",
      "odpt:trainInformationStatus": { ja: "運転見合わせ", en: "Operation suspended" },
      "odpt:trainInformationCause": { ja: "車両故障", en: "Vehicle malfunction" },
      "odpt:trainInformationRange": { ja: "銀座駅～御茶ノ水駅間", en: "Between Ginza and Ochanomizu" },
      "odpt:stationFrom": stId(op, r, "Ginza"), "odpt:stationTo": stId(op, r, "Ochanomizu"),
      "odpt:resumeEstimate": "2026-11-10T09:30:00+09:00",
      "odpt:transferRailways": [railId("TokyoMetro", "Chiyoda"), railId("Toei", "Mita")],
      "odpt:trainInformationText": {
        ja: "7時52分頃、東京駅で発生した車両故障の影響で、丸ノ内線は銀座駅～御茶ノ水駅間の運転を見合わせています。運転再開は9時30分頃を見込んでいます。千代田線、都営三田線への振替輸送を実施しています。",
        en: "Due to a vehicle malfunction at Tokyo Station at around 7:52, Marunouchi Line service between Ginza and Ochanomizu is suspended. Service is expected to resume at around 9:30. Transfer to the Chiyoda Line and Toei Mita Line is available.",
      },
    };
  }
  // Live Toei TrainInformation has only "ja", full-width digits and no status field (docs/odpt-api-notes.md 2.1).
  if (op === "Toei" && r === "Mita") {
    return {
      ...base,
      "odpt:timeOfOrigin": "2026-11-10T08:05:00+09:00",
      "odpt:trainInformationText": { ja: "８時０５分頃、混雑の影響で、三田線の一部列車に最大１５分程度の遅れが出ています。" },
    };
  }
  if (op === "Toei") return { ...base, "odpt:trainInformationText": { ja: "現在、１５分以上の遅延はありません。" } };
  return { ...base, "odpt:trainInformationText": normalText };
});

// A minimal station timetable (Marunouchi at Otemachi, weekday, towards Ogikubo) to exercise the parser.
const timetables = [{
  "@context": CONTEXT, "@id": uuid(++seq), "@type": "odpt:StationTimetable", "dc:date": DATE,
  "owl:sameAs": "odpt.StationTimetable:TokyoMetro.Marunouchi.Otemachi.TokyoMetro.Ogikubo.Weekday",
  "odpt:operator": ns("TokyoMetro"), "odpt:railway": railId("TokyoMetro", "Marunouchi"),
  "odpt:station": stId("TokyoMetro", "Marunouchi", "Otemachi"),
  "odpt:railDirection": "odpt.RailDirection:TokyoMetro.Ogikubo", "odpt:calendar": "odpt.Calendar:Weekday",
  "odpt:stationTimetableObject": ["08:00", "08:02", "08:04", "08:06", "08:08"].map((t, i) => ({
    "odpt:departureTime": t,
    "odpt:destinationStation": ["odpt.Station:TokyoMetro.Marunouchi.Ogikubo"],
    "odpt:train": `odpt.Train:TokyoMetro.Marunouchi.A08${String(i).padStart(2, "0")}`,
    "odpt:trainType": "odpt.TrainType:TokyoMetro.Local",
  })),
}];

// Travel minutes between adjacent stations (derived convenience file, not an ODPT type).
const files = {
  "operator.json": operators,
  "railway.json": railwayDocs,
  "station.json": stationDocs,
  "station-facility.json": facilityDocs,
  "train-information.json": trainInformation,
  "station-timetable.json": timetables,
  "travel-times.json": travelTimes,
};
mkdirSync(OUT, { recursive: true });
for (const [name, body] of Object.entries(files)) writeFileSync(join(OUT, name), JSON.stringify(body, null, 2) + "\n");
console.log(`wrote ${Object.keys(files).length} files, ${stationDocs.length} station entries, ${byPart.size} unique stations`);
