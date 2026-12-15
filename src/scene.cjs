const { createCanvas } = require("@napi-rs/canvas");
const fs = require("fs");
let seed = 79321;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const w = 1440,
  h = 200,
  s = 2,
  canvas = createCanvas(w * s, h * s),
  c = canvas.getContext("2d");
c.scale(s, s);
function grad(g, stops) {
  stops.forEach((v, i) => g.addColorStop(i / (stops.length - 1), v));
  return g;
}
function rect(color, x = 0, y = 0, width = w, height = h) {
  c.fillStyle = color;
  c.fillRect(x, y, width, height);
}
function dot(x, y, r, color) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fill();
}
const mx = 1070,
  my = 80;
rect(
  grad(c.createLinearGradient(0, 0, 0, 165), [
    "#282447",
    "#575089",
    "#9384d3",
    "#ddbbeb",
  ]),
);
c.save();
c.translate(mx, my + 42);
c.scale(1, 0.51);
rect(
  grad(c.createRadialGradient(0, 0, 1, 0, 0, 540), [
    "#ffdfc8",
    "#ffa7ed70",
    "#795cf222",
    "#32247900",
  ]),
  -1080,
  -300,
  1600,
  500,
);
c.restore();
for (let i = 0; i < 460; i++) {
  let x = rnd() * w,
    y = rnd() * 124,
    r = rnd() ** 4 * 0.95 + 0.24;
  dot(x, y, r, "rgba(250,240,255," + (0.24 + rnd() * 0.65) + ")");
  if (r > 1.13) {
    rect("#ffeefd66", x - 0.3, y - 3, 0.6, 6);
    rect("#ffedff66", x - 2.6, y - 0.3, 5.2, 0.6);
  }
}
for (let [x, y, l] of [
  [870, 37, 96],
  [1278, 43, 59],
  [712, 78, 52],
]) {
  c.save();
  c.translate(x, y);
  c.rotate(-0.32);
  rect(
    grad(c.createLinearGradient(0, 0, l, 0), ["#fffaffd9", "#e1c9ff00"]),
    0,
    0,
    l,
    0.85,
  );
  dot(0, 0, 1, "#fff");
  c.restore();
}
c.shadowColor = "#ffdfce";
c.shadowBlur = 45;
dot(mx, my, 39, "#fff0dc");
c.shadowBlur = 0;
function ridge(points, color, rough, tree = 0) {
  let heights = [];
  function split(x, a, z, b, n) {
    if (z - x <= 1) {
      heights[x] = a;
      return;
    }
    let m = Math.floor((x + z) / 2),
      y = (a + b) * 0.5 + (rnd() - 0.5) * n;
    split(x, a, m, y, n * 0.62);
    split(m, y, z, b, n * 0.62);
  }
  for (let i = 1; i < points.length; i++)
    split(...points[i - 1], ...points[i], rough);
  c.beginPath();
  c.moveTo(0, h);
  for (let x = 0; x < w; x++) c.lineTo(x, heights[x]);
  c.lineTo(w, h);
  c.fillStyle = color;
  c.fill();
  if (tree)
    for (let x = 0; x < w; x += 0.7 + rnd() * tree * 0.08) {
      let y = heights[x | 0] + 3,
        th = (0.08 + rnd() ** 3) * tree * (0.85 + 0.35 * Math.sin(0.06 * x));
      if (y > 193 || th < 2) continue;
      c.beginPath();
      c.moveTo(x, y - th);
      for (let side of [1, -1]) {
        c.moveTo(x, y - th);
        for (let i = 1; i <= 16; i++) {
          let t = i / 16;
          c.lineTo(x + side * t * th * (0.08 + 0.14 * rnd()), y - th * (1 - t));
          c.lineTo(x + side * t * th * 0.042, y - th * (1.04 - t));
        }
        c.lineTo(x, y + 2);
        c.closePath();
      }
      c.fill();
    }
}
ridge(
  [
    [0, 88],
    [690, 72],
    [790, 101],
    [822, 93],
    [890, 108],
    [950, 83],
    [1010, 113],
    [1052, 102],
    [1108, 128],
    [1190, 89],
    [1250, 105],
    [1440, 72],
  ],
  "#9678b7",
  14,
);
ridge(
  [
    [0, 100],
    [695, 121],
    [824, 73],
    [871, 91],
    [931, 128],
    [1002, 117],
    [1055, 137],
    [1150, 112],
    [1190, 85],
    [1250, 64],
    [1336, 97],
    [1440, 76],
  ],
  "#69549c",
  15,
  3,
);
ridge(
  [
    [0, 120],
    [660, 52],
    [728, 64],
    [843, 120],
    [955, 139],
    [1015, 143],
    [1100, 149],
    [1220, 114],
    [1370, 60],
    [1440, 94],
  ],
  "#433977",
  12,
  7,
);
ridge(
  [
    [0, 100],
    [761, 103],
    [886, 142],
    [992, 154],
    [1070, 161],
    [1142, 145],
    [1258, 131],
    [1440, 47],
  ],
  "#302958",
  9,
  10,
);
rect(
  grad(c.createLinearGradient(0, 151, 0, 200), [
    "#ab8bce",
    "#675595",
    "#322957",
  ]),
  0,
  151,
  w,
  49,
);
for (let i = 0; i < 1400; i++) {
  let x = mx + (rnd() - 0.5) * 560,
    y = rnd() * 49,
    len = rnd() * (6 + y * 0.4);
  rect(
    Math.abs(x - mx) < rnd() * (55 + y * 0.6)
      ? "#ffe4d489"
      : rnd() > 0.5
        ? "#43296940"
        : "#dacaf139",
    x - len * 0.5,
    151 + y,
    len,
    0.15 + rnd() * 0.8,
  );
}
ridge(
  [
    [0, 40],
    [580, 75],
    [714, 112],
    [807, 134],
    [890, 152],
    [995, 163],
    [1015, 200],
    [1140, 201],
    [1165, 174],
    [1238, 152],
    [1340, 93],
    [1440, 63],
  ],
  "#211d43",
  9,
  18,
);
ridge(
  [
    [0, 35],
    [610, 78],
    [745, 139],
    [858, 169],
    [950, 185],
    [990, 203],
    [1180, 212],
    [1295, 156],
    [1370, 144],
    [1440, 101],
  ],
  "#15162d",
  10,
  44,
);
ridge(
  [
    [0, 97],
    [640, 132],
    [798, 179],
    [930, 210],
    [1275, 215],
    [1388, 161],
    [1440, 140],
  ],
  "#10111f",
  8,
  62,
);
for (const [x, y, r] of [
  [941, 63, 5],
  [959, 58, 3.6],
  [972, 68, 3],
  [930, 76, 2.8],
  [988, 57, 2.1],
]) {
  c.fillStyle = "#2f274d";
  c.beginPath();
  c.moveTo(x - r * 1.45, y - r * 0.6);
  c.quadraticCurveTo(x - r * 0.3, y - r * 0.5, x, y);
  c.quadraticCurveTo(x + r * 0.24, y - r * 0.8, x + r * 1.3, y - r * 1.1);
  c.quadraticCurveTo(x + r * 0.4, y - r * 0.45, x, y + r * 0.5);
  c.closePath();
  c.fill();
}
rect(
  grad(c.createLinearGradient(200, 0, 920, 0), [
    "#181923",
    "#191928f8",
    "#211d36dc",
    "#271f4555",
    "#21174000",
  ]),
);
let img = c.getImageData(0, 0, w * s, h * s);
for (let i = 0; i < img.data.length; i += 4) {
  let n = (rnd() + rnd() - 1) * 12;
  for (let j = 0; j < 3; j++) img.data[i + j] += n;
}
c.putImageData(img, 0, 0);
fs.writeFileSync("scene.webp", canvas.toBuffer("image/webp", 94));
