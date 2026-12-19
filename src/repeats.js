// Build a list of visits to printed measures, never a second audio track.
// MusicXML usually repeats the same instructions in every instrumental part.
function endingNumbers(text) {
  const numbers = new Set();
  for (const match of text.matchAll(/(\d+)(?:\s*[-–]\s*(\d+))?/g)) {
    const first = Number(match[1]),
      last = Number(match[2] || first);
    for (let n = first; n <= Math.min(last, 32); n++) if (n > 0) numbers.add(n);
  }
  return numbers;
}

function collect(sheet) {
  const marks = sheet.bars.map(() => ({}));
  const targets = new Map();
  for (const part of sheet.doc.querySelectorAll("score-partwise > part")) {
    let i = 0;
    for (const measure of part.querySelectorAll("measure")) {
      if (i >= marks.length) break;
      const m = marks[i];
      for (const line of measure.querySelectorAll("barline")) {
        const location = line.getAttribute("location");
        const repeat = line.querySelector("repeat");
        if (repeat?.getAttribute("direction") === "forward") {
          const start = marks[i + (location === "right" ? 1 : 0)];
          if (start) start.start = true;
        }
        if (repeat?.getAttribute("direction") === "backward") {
          const end = marks[i - (location === "left" ? 1 : 0)];
          if (end) {
            end.times = Math.max(
              1,
              Math.min(32, parseInt(repeat.getAttribute("times"), 10) || 2),
            );
            end.afterJump = repeat.getAttribute("after-jump") === "yes";
          }
        }
        for (const ending of line.querySelectorAll("ending")) {
          if (ending.getAttribute("type") === "start") {
            const passes = endingNumbers(
              ending.getAttribute("number") || ending.textContent,
            );
            if (passes.size) m.ending = passes;
          } else m.close = true;
        }
      }
      for (const sound of measure.querySelectorAll("sound")) {
        for (const name of [
          "segno",
          "coda",
          "dalsegno",
          "tocoda",
          "dacapo",
          "fine",
        ]) {
          const value = sound.getAttribute(name);
          if (!value || value === "no") continue;
          if (name === "segno" || name === "coda")
            targets.set(name + ":" + value, i);
          else m[name] = value;
        }
      }
      i++;
    }
  }
  let ending;
  for (const mark of marks) {
    if (mark.ending) ending = mark.ending;
    mark.ending = ending;
    if (mark.close || mark.times) ending = null;
  }
  return { marks, targets };
}
export function repeatOrder(sheet) {
  const { marks, targets } = collect(sheet);
  // Pair backward signs with the innermost start. A lone backward sign
  // repeats from the beginning or from the preceding repeat boundary.
  const starts = [];
  let boundary = 0;
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i];
    if (m.start) starts.push(i);
    if (!m.times) continue;
    const start = starts.pop() ?? boundary;
    m.back = start;
    if (m.ending) m.times = Math.max(m.times, Math.max(...m.ending) + 1);
    marks[start].opens = m;
    boundary = i + 1;
  }
  const visits = [],
    stack = [];
  let i = 0,
    completed = 1,
    jumped = false,
    coda = false;
  // Bound expansion even for malformed, deeply nested, or hostile scores.
  for (let steps = 0; i < marks.length && steps < 80000; steps++) {
    const m = marks[i];
    if (m.opens && stack.at(-1)?.start !== i) {
      // After D.C./D.S. take the final ending unless the score explicitly
      // requests another traversal of this repeat.
      const pass = jumped && !m.opens.afterJump ? m.opens.times : 1;
      stack.push({ start: i, pass });
    }
    const frame = stack.at(-1);
    const pass = frame?.pass ?? completed;
    const play = !m.ending || m.ending.has(pass);
    if (play) {
      visits.push(i);
      if (visits.length > 40000) return null;
      if (jumped && m.fine) break;
      const target = !jumped
        ? m.dacapo
          ? 0
          : targets.get("segno:" + m.dalsegno)
        : !coda && m.tocoda
          ? targets.get("coda:" + m.tocoda)
          : undefined;
      if (target !== undefined) {
        coda = jumped;
        jumped = true;
        stack.length = 0;
        completed = 1;
        i = target;
        continue;
      }
    }
    // Even when skipping the first ending, close its repeat frame.
    if (m.times && frame?.start === m.back) {
      if (frame.pass < m.times && (!jumped || m.afterJump)) {
        frame.pass++;
        i = m.back;
        continue;
      }
      completed = stack.pop().pass;
    }
    i++;
  }
  if (i < marks.length && !(jumped && marks[i].fine)) return null;
  return visits.some((n, j) => n !== j) || visits.length !== marks.length
    ? visits
    : null;
}
