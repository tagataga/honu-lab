import { language } from "./i18n.js";
import messages from "./messages.json" with { type: "json" };
import { tones, gmNames, programs } from "./instruments.js";

// UI names describe the bundled sounds. Keep the original GM names for
// import and search, and the stable preset keys for storage and playback.
const label = (zh, ja, en) => ({ zh, ja, en });
const byNumber = {
  1: label("三角钢琴", "グランドピアノ", "Grand piano"),
  2: label("明亮三角钢琴", "ブライトグランド", "Bright grand piano"),
  3: label("电声三角钢琴", "エレクトリックグランド", "Electric grand piano"),
  4: label("酒吧钢琴", "ホンキートンクピアノ", "Honky-tonk piano"),
  5: label("电钢琴（金属音棒）", "タイン式エレピ", "Tine electric piano"),
  6: label("电钢琴（FM 合成）", "FM エレピ", "FM electric piano"),
  8: label("电击弦琴", "クラビネット", "Clavinet"),
  13: label("马林巴琴", "マリンバ", "Marimba"),
  16: label("扬琴", "ダルシマー", "Hammered dulcimer"),
  18: label("风琴（打击音）", "パーカッシブオルガン", "Percussive organ"),
  24: label("班多钮手风琴", "バンドネオン", "Bandoneon"),
  25: label("尼龙弦吉他", "ナイロン弦ギター", "Nylon-string guitar"),
  26: label("钢弦吉他", "スチール弦ギター", "Steel-string guitar"),
  34: label("指弹电贝司", "指弾きベース", "Fingerstyle bass"),
  35: label("拨片电贝司", "ピック弾きベース", "Picked bass"),
  41: label("小提琴独奏", "ソロバイオリン", "Solo violin"),
  42: label("中提琴独奏", "ソロビオラ", "Solo viola"),
  43: label("大提琴独奏", "ソロチェロ", "Solo cello"),
  44: label("低音提琴独奏", "ソロコントラバス", "Solo double bass"),
  45: label("弦乐震弓", "弦楽トレモロ", "Tremolo strings"),
  46: label("弦乐拨奏", "弦楽ピッツィカート", "Pizzicato strings"),
  49: label(
    "弦乐合奏（快速起音）",
    "弦楽合奏（速い立ち上がり）",
    "Strings (fast attack)",
  ),
  50: label(
    "弦乐合奏（缓慢起音）",
    "弦楽合奏（緩やかな立ち上がり）",
    "Strings (slow attack)",
  ),
  53: label("合唱（啊）", "合唱（アー）", "Choir (ah)"),
  54: label("合唱（呜）", "合唱（ウー）", "Choir (ooh)"),
  56: label("管弦乐强奏短音", "オーケストラヒット", "Orchestra hit"),
  60: label("小号（加弱音器）", "ミュートトランペット", "Muted trumpet"),
  62: label("铜管合奏", "金管アンサンブル", "Brass ensemble"),
  77: label("吹瓶声", "瓶を吹く音", "Blown bottle"),
  79: label("爱尔兰哨笛", "ティンホイッスル", "Tin whistle"),
  81: label("方波主音", "矩形波リード", "Square wave lead"),
  82: label("锯齿波主音", "ノコギリ波リード", "Sawtooth lead"),
  83: label("汽笛风琴主音", "カリオペリード", "Calliope lead"),
  84: label("气声主音", "チフリード", "Chiff lead"),
  85: label("吉他式主音", "チャランゴリード", "Charang lead"),
  86: label("人声主音", "ボイスリード", "Vocal lead"),
  87: label("五度叠奏主音", "フィフスリード", "Fifths lead"),
  88: label("贝司与主音", "ベース＆リード", "Bass and lead"),
  89: label("幻想音垫", "ファンタジアパッド", "Fantasia pad"),
  90: label("温暖音垫", "ウォームパッド", "Warm pad"),
  91: label("复音合成音垫", "ポリシンセパッド", "Polysynth pad"),
  92: label("合唱音垫", "クワイアパッド", "Choir pad"),
  93: label("玻璃弓奏音垫", "グラスパッド", "Bowed glass pad"),
  94: label("金属音垫", "メタリックパッド", "Metallic pad"),
  95: label("光环音垫", "ハローパッド", "Halo pad"),
  96: label("扫频音垫", "スイープパッド", "Sweep pad"),
  97: label("冰雨音效", "アイスレイン", "Ice rain"),
  98: label("电影配乐音效", "サウンドトラック", "Soundtrack"),
  99: label("水晶音效", "クリスタル", "Crystal"),
  100: label("氛围音效", "アトモスフィア", "Atmosphere"),
  101: label("明亮音效", "ブライトネス", "Brightness"),
  102: label("精灵音效", "ゴブリン", "Goblins"),
  103: label("回声音效", "エコー", "Echoes"),
  104: label("科幻音效", "サイエンスフィクション", "Sci-fi"),
  110: label("风笛", "バグパイプ", "Bagpipes"),
  112: label("印度唢呐", "シャーナイ", "Shehnai"),
  114: label("阿戈戈铃", "アゴゴベル", "Agogô bells"),
  116: label("木鱼", "ウッドブロック", "Woodblock"),
  118: label("定音通鼓", "メロディックタム", "Melodic tom"),
  120: label("反向镲声", "リバースシンバル", "Reverse cymbal"),
  121: label("吉他滑弦声", "ギターのフレットノイズ", "Guitar fret noise"),
  129: label("标准鼓组", "スタンダードドラムキット", "Standard drum kit"),
};
export const sounds = Object.entries(tones).map(([key, original]) => {
  const number = programs[key] + 1;
  const gm = gmNames[number - 1] || original;
  const names = byNumber[number] || { zh: gm, ...messages[gm] };
  const search = [
    ...Object.values(names),
    original,
    gm,
    ...Object.values(messages[gm]),
    number === 129 ? "drums" : "GM " + number,
  ]
    .join(" ")
    .toLowerCase();
  return { key, names, search, number: number === 129 ? null : number };
});
const index = new Map(sounds.map((s) => [s.key, s]));
export const soundName = (key) => index.get(key).names[language];
export const soundSearch = (key) => index.get(key).search;
