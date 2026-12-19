const { writeMidi } = require("midi-file"),
  assert = require("node:assert/strict");
const event = (type, props = {}, deltaTime = 0) => ({
  type,
  deltaTime,
  ...props,
});
const name = (text) => event("trackName", { text });
const play = (channel, programNumber) => [
  event("programChange", { channel, programNumber }),
  event("noteOn", { channel, noteNumber: 60, velocity: 90 }),
  event("noteOff", { channel, noteNumber: 60, velocity: 0 }, 480),
];
function midi(tracks) {
  return Buffer.from(
    writeMidi({
      header: { format: tracks.length === 1 ? 0 : 1, ticksPerBeat: 480 },
      tracks: tracks.map((t) => [...t, event("endOfTrack")]),
    }),
  );
}
const orchestra = midi([
  [name("Suite")],
  ...[
    ["Violin I", 40],
    ["Violin II", 48],
    ["Horn in F", 60],
    ["Track 4", 57],
    ["Suite", 43],
    ["Untitled", 47],
    ["Harp", 46],
    ["Flute", 73],
    ["Choir", 52],
    ["Oboe", 68],
  ].map(([n, p], i) => [name(n), ...play(i === 9 ? 10 : i, p)]),
]);
module.exports = { orchestra };
if (require.main === module)
  (async () => {
    const { readScore } = await import("./scores.js");
    const score = (buf) => readScore(new File([buf], "test.mid"));
    const parts = async (buf) => (await score(buf)).parts;
    const tempo = (microsecondsPerBeat) =>
      event("setTempo", { microsecondsPerBeat });
    assert.equal((await score(orchestra)).initialBpm, 100);
    const late = await score(
      midi([[...play(0, 0), tempo(500000), ...play(0, 0)]]),
    );
    assert.equal(late.initialBpm, 100);
    assert.equal(late.seconds(2), 1.1);
    const marked = await score(
      midi([[tempo(500000), tempo(750000), ...play(0, 0)]]),
    );
    assert.equal(marked.initialBpm, 80);
    assert.equal(marked.seconds(1), 0.75);
    const mixed = await parts(
      midi([
        [
          name("test"),
          ...play(1, 40),
          ...play(2, 56),
          ...play(9, 40),
          ...play(1, 45),
          ...play(1, 40),
        ],
      ]),
    );
    assert.deepEqual(
      mixed.map((p) => p.name),
      ["小提琴", "小号", "打击乐", "弦乐拨奏"],
    );
    assert(mixed[0].switched);
    assert.equal(mixed[0].notes.length, 2);
    const [one] = await parts(
      midi([
        [
          name("test.mid"),
          event("instrumentName", { text: "Alto Saxophone" }),
          ...play(0, 65),
        ],
      ]),
    );
    assert.equal(one.name, "Alto Saxophone");
    assert.equal(one.tone, "sax");

    const scoped = await parts(
      midi([
        [
          event("channelPrefix", { channel: 0 }),
          event("instrumentName", { text: "Flute" }),
          event("channelPrefix", { channel: 1 }),
          event("instrumentName", { text: "Oboe" }),
          ...play(0, 0),
          ...play(1, 0),
        ],
      ]),
    );
    assert.deepEqual(
      scoped.map((p) => p.tone),
      ["flute", "oboe"],
    );
    const unusual = await parts(midi([[name("Track 1"), ...play(0, 126)]]));
    assert.equal(unusual[0].tone, "gm126");
    const multi = await parts(orchestra);
    assert.deepEqual(
      multi.slice(0, 6).map((p) => p.name),
      ["Violin I", "Violin II", "Horn in F", "长号", "低音提琴", "定音鼓"],
    );
    assert.deepEqual(
      multi.slice(0, 4).map((p) => p.tone),
      ["violin", "strings", "horn", "trombone"],
    );
    const cc = (controllerType, value, d = 0) =>
      event("controller", { channel: 0, controllerType, value }, d);
    const [sustained] = await parts(
      midi([
        [
          name("test"),
          cc(7, 60),
          cc(64, 127),
          ...play(0, 0),
          cc(11, 80),
          cc(64, 0, 480),
        ],
      ]),
    );
    assert.equal(sustained.notes[0].d, 2);
    assert.equal(sustained.controls[1].volume, 60 / 127);
    assert.equal(sustained.controls[1].expression, 80 / 127);
    const gm = require("./gm.json"),
      messages = require("./messages.json");
    assert.equal(new Set(gm).size, 128);
    for (const key of gm) assert(messages[key].ja && messages[key].en);
    console.log(
      "MIDI split, names, GM translations, controllers and sustain passed",
    );
  })();
