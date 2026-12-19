import names from "./gm.json" with { type: "json" };
export const gmNames = names;
export const programs = {
  piano: 0,
  celesta: 8,
  bells: 9,
  vibes: 11,
  marimba: 12,
  xylophone: 13,
  tubular: 14,
  organ: 19,
  guitar: 24,
  bass: 32,
  violin: 40,
  viola: 41,
  cello: 42,
  contrabass: 43,
  tremolo: 44,
  pizz: 45,
  harp: 46,
  timpani: 47,
  strings: 48,
  choir: 52,
  trumpet: 56,
  trombone: 57,
  tuba: 58,
  muted: 59,
  horn: 60,
  brass: 61,
  sopranoSax: 64,
  sax: 65,
  tenorSax: 66,
  baritoneSax: 67,
  oboe: 68,
  englishHorn: 69,
  bassoon: 70,
  clarinet: 71,
  piccolo: 72,
  flute: 73,
  recorder: 74,
  drum: 128,
};
// Keep the common orchestral choices first, then expose the remaining GM presets.
const assigned = new Set(Object.values(programs));
for (let i = 0; i < names.length; i++)
  if (!assigned.has(i)) programs["gm" + i] = i;
export const tones = Object.fromEntries(
  Object.entries(programs).map(([key, n]) => [
    key,
    { 0: "钢琴", 24: "吉他", 128: "打击乐" }[n] || names[n],
  ]),
);
const byProgram = Object.fromEntries(
  Object.entries(programs).map(([k, v]) => [v, k]),
);
export function gm(n) {
  return byProgram[n] ?? "piano";
}
const patterns = {
  bells: /glockenspiel|钟琴|グロッケン/i,
  vibes: /vibraphone|颤音琴|ビブラフォン/i,
  xylophone: /xylophone|木琴|シロフォン/i,
  marimba: /marimba|马林巴|マリンバ/i,
  celesta: /celesta|钢片琴|チェレスタ/i,
  tubular: /tubular bells|管钟|チューブラーベル/i,
  contrabass: /contrabass(?!oon)|double bass|低音提琴|コントラバス/i,
  pizz: /pizz|拨奏|ピチカート/i,
  tremolo: /tremolo|颤音弦/i,
  cello: /cello|\bvc\b|大提琴|チェロ/i,
  viola: /viola|\bvla\b|中提琴|[ヴビ]ィ?オラ/i,
  violin: /violin|\bvln?\.?\s*\d*\b|小提琴|ヴァイオリン|バイオリン/i,
  strings: /strings?|弦乐|ストリングス/i,
  englishHorn: /english horn|cor anglais|英国管|イングリッシュホルン/i,
  oboe: /oboe|双簧|オーボエ/i,
  bassoon: /bassoon|fagott|巴松|大管|ファゴット/i,
  clarinet: /clarinet|单簧|黑管|クラリネット/i,
  piccolo: /piccolo|短笛|ピッコロ/i,
  flute: /fl[uû]te|flauto|长笛|フルート/i,
  recorder: /recorder|竖笛|リコーダー/i,
  sopranoSax: /soprano sax|高音萨克斯|ソプラノサックス/i,
  tenorSax: /tenor sax|次中音萨克斯|テナーサックス/i,
  baritoneSax: /baritone sax|上低音萨克斯|バリトンサックス/i,
  sax: /sax|萨克斯|サックス/i,
  horn: /\bhorns?\b|corno|圆号|法国号|ホルン/i,
  trombone: /trombone|长号|トロンボーン/i,
  tuba: /tuba|大号|チューバ/i,
  trumpet: /trumpet|tromba|小号|トランペット/i,
  brass: /brass|铜管|ブラス/i,
  harp: /\bharp\b|竖琴|ハープ/i,
  guitar: /guitar|吉他|ギター/i,
  piano: /piano|钢琴|ピアノ/i,
  organ: /organ|风琴|オルガン/i,
  timpani: /timpani|定音鼓|ティ[ンム]パニ/i,
  drum: /drum|percussion|打击|ドラム|打楽器/i,
  choir: /choir|chorus|soprano|alto|tenor|合唱|人声|合唱団/i,
  bass: /bass|贝司|ベース/i,
};
export function matchTone(name) {
  const index = names.indexOf(name);
  return (
    byProgram[index] ||
    Object.keys(patterns).find((key) => patterns[key].test(name))
  );
}
export function tone(name, program) {
  if (Number.isInteger(program) && program >= 0 && program < 128)
    return gm(program);
  return matchTone(name) || gm(program);
}
export const families = {
  木管: "flute piccolo recorder oboe englishHorn clarinet bassoon sax sopranoSax tenorSax baritoneSax",
  铜管: "trumpet muted trombone tuba horn brass",
  打击乐: "drum timpani bells vibes marimba xylophone tubular",
  键盘与拨弦: "piano celesta organ harp guitar bass",
  弦乐: "violin viola cello contrabass pizz tremolo strings",
  人声: "choir",
  其他: "",
};
export function family(p) {
  const n = programs[p.original];
  if (n <= 8 || n === 10 || (n >= 15 && n < 40) || (n >= 104 && n <= 108))
    return "键盘与拨弦";
  if (n >= 112 && n <= 119) return "打击乐";
  if ((n >= 48 && n <= 51) || n === 110) return "弦乐";
  if (n >= 52 && n <= 54) return "人声";
  if (n >= 56 && n < 64) return "铜管";
  if (n >= 64 && n < 80) return "木管";
  return (
    Object.keys(families).find((k) =>
      families[k].split(" ").includes(p.original),
    ) || "其他"
  );
}
