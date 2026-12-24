// Runs entirely on the audio rendering thread. No timers or per-note messages.
// Notes: [start, end, running max end, pitch, velocity, sample index].
// Controls and metronome: [time, value]. All event times are score seconds.
function lowerBound(events, stride, field, t) {
  let lo = 0,
    hi = events.length / stride;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (events[mid * stride + field] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo * stride;
}
class Ensemble extends AudioWorkletProcessor {
  constructor() {
    super();
    this.voices = Array.from({ length: 128 }, () => ({ active: false }));
    this.playing = false;
    this.live = true;
    this.pauseReq = false;
    this.fadingOut = false;
    this.level = 1;
    this.fadeFrom = this.fadeTotal = this.fadeLeft = 0;
    this.clickDecay = Math.exp(-7.7 / (0.065 * sampleRate));
    this.click = 0;
    this.pendingAnchor = false;
    this.port.onmessage = ({ data }) => this.command(data);
  }
  command(data) {
    switch (data.type) {
      case "score":
        this.playing = false;
        this.samples = data.samples;
        this.clicks = data.clicks;
        this.tracks = data.tracks;
        for (const track of this.tracks) {
          const angle = ((1 + track.pan) * Math.PI) / 4;
          track.left = Math.cos(angle);
          track.right = Math.sin(angle);
          track.drum = track.tone === "drum";
          track.plucked = [
            "piano",
            "guitar",
            "harp",
            "pizz",
            "bass",
            "timpani",
            "bells",
            "marimba",
          ].includes(track.tone);
          track.gain = track.target = 1;
        }
        break;
      case "samples":
        // Timbre hot swap: replace the sample table and the note events only.
        // Clicks, controls, gains and sounding voices keep their state.
        this.samples = data.samples;
        for (let i = 0; i < this.tracks.length; i++)
          this.tracks[i].notes = data.tracks[i].notes;
        break;
      case "mix":
        this.met = data.met;
        for (let i = 0; i < this.tracks.length; i++)
          this.tracks[i].target = data.gains[i];
        break;
      case "play":
      case "start":
      case "seek":
        this.playing = true;
        this.pauseReq = false;
        this.fadingOut = false;
        this.level = 1;
        this.fadeFrom = this.fadeTotal = this.fadeLeft = 0;
        this.run = data.run;
        this.stop = data.stop;
        this.loop = data.loop;
        this.rate = data.rate;
        this.anchor = data.anchor;
        this.pos = data.pos;
        this.rewind(data.pos);
        // Only a fresh start waits for first-block calibration; a seek does not.
        this.pendingAnchor = data.type !== "seek";
        break;
      case "stop":
        this.playing = false;
        this.pauseReq = false;
        this.fadingOut = false;
        this.level = 1;
        this.fadeFrom = this.fadeTotal = this.fadeLeft = 0;
        if (data.pos !== undefined) this.pos = data.pos;
        for (let i = 0; i < this.voices.length; i++)
          this.voices[i].active = false;
        break;
      case "rate":
        // Keep the current voices, including their sample phase and envelope.
        this.pos = data.pos;
        this.anchor = data.anchor;
        this.rate = data.rate;
        this.pendingAnchor = false;
        break;
      case "pause":
        this.pauseReq = true;
        this.fadingOut = false;
        break;
      case "resume":
        this.playing = true;
        this.pauseReq = false;
        this.run = data.run;
        this.stop = data.stop;
        this.loop = data.loop;
        this.rate = data.rate;
        this.anchor = data.anchor;
        this.pos = data.pos;
        this.pendingAnchor = false;
        // Fade the bus level back up linearly to 1 over 6 ms; no rewind.
        this.fadingOut = true;
        this.fadeFrom = this.level;
        this.fadeTo = 1;
        this.fadeTotal = this.fadeLeft = Math.round(0.006 * sampleRate);
        break;
      case "dispose":
        this.live = false;
        this.playing = false;
        break;
    }
  }
  rewind(t) {
    for (let i = 0; i < this.voices.length; i++) this.voices[i].active = false;
    this.click = 0;
    this.beat = lowerBound(this.clicks, 2, 0, t - 1e-7);
    for (let i = 0; i < this.tracks.length; i++) {
      const track = this.tracks[i];
      track.next = lowerBound(track.notes, 6, 2, t);
      track.control = lowerBound(track.controls, 2, 0, t);
      // Replay controls before t, then include one landing exactly at t,
      // matching the render loop's "<= pos" application.
      track.expression = track.control ? track.controls[track.control - 1] : 1;
      while (
        track.control < track.controls.length &&
        track.controls[track.control] <= t
      ) {
        track.expression = track.controls[track.control + 1];
        track.control += 2;
      }
      track.gain = track.target * track.expression;
    }
  }
  note(track, n, t, offset) {
    let v = this.voices[0];
    for (let i = 0; i < this.voices.length; i++) {
      const candidate = this.voices[i];
      if (!candidate.active) {
        v = candidate;
        break;
      }
      if (candidate.level < v.level) v = candidate;
    }
    const events = track.notes,
      pitch = events[n + 3],
      velocity = events[n + 4];
    const s = this.samples[events[n + 5]],
      drum = track.drum;
    const duration = (Math.min(events[n + 1], this.stop) - t) / this.rate;
    const attack = Math.min(
      duration * 0.15,
      drum
        ? 0.001
        : track.plucked
          ? 0.004
          : track.tone === "strings"
            ? 0.042
            : 0.019,
    );
    const tail = drum
      ? 0.035
      : track.plucked
        ? 0.25
        : Math.min(0.18, 0.05 + duration * 0.22);
    v.track = track;
    v.active = true;
    v.sample = s;
    v.offset = offset;
    v.phase = 0;
    v.step = s
      ? (s.sr / sampleRate) * 2 ** ((pitch - s.root) / 12)
      : (440 / sampleRate) * 2 ** ((pitch - 69) / 12);
    v.end = drum && s ? Infinity : events[n + 1];
    v.level = 0;
    v.peak =
      (s ? (track.plucked ? 0.81 : 0.64) : 0.095) *
      Math.max(0.01, velocity ** 1.25);
    v.rise = v.peak / Math.max(1, attack * sampleRate);
    v.attacking = true;
    v.decay = Math.exp(
      -(track.plucked
        ? track.tone === "piano"
          ? 0.45
          : 1.6
        : 0.083 / Math.max(0.01, duration)) / sampleRate,
    );
    v.release = Math.exp(-4 / (tail * sampleRate));
    v.filter =
      1 -
      Math.exp(
        -2 *
          Math.PI *
          Math.min(0.46, (1500 + 13500 * velocity ** 1.6) / sampleRate),
      );
    v.last = 0;
  }
  // Advance the envelope and sample cursor in blocks. No PCM reads or filter
  // work while muted, and unmuting still picks up a sustained note in place.
  advanceMuted(v, frames, held) {
    const s = v.sample;
    v.phase += v.step * frames;
    if (s && v.phase >= s.b) {
      if (v.track.drum || s.b <= s.a) {
        v.active = false;
        return;
      }
      v.phase = s.a + ((v.phase - s.a) % (s.b - s.a));
    }
    const released = frames - held;
    if (v.attacking && held) {
      const rise = Math.min(held, Math.ceil((v.peak - v.level) / v.rise));
      v.level = Math.min(v.peak, v.level + v.rise * rise);
      v.attacking = v.level < v.peak;
      held -= rise;
    }
    if (held) v.level *= v.decay ** held;
    if (released) {
      v.level *= v.release ** released;
      if (v.level < 0.00001) v.active = false;
    }
    v.last = 0;
  }
  render(left, right, from, to, pos, step) {
    const end = Math.min(this.stop, pos + (to - from) * step);
    for (let i = 0; i < this.tracks.length; i++) {
      const track = this.tracks[i],
        e = track.notes,
        c = track.controls;
      while (track.control < c.length && c[track.control] <= pos) {
        track.expression = c[track.control + 1];
        track.control += 2;
      }
      const target = track.target * track.expression;
      track.gain +=
        (target - track.gain) *
        (1 - Math.exp((from - to) / (sampleRate * 0.006)));
      while (track.next < e.length && e[track.next] < end) {
        const n = track.next;
        track.next += 6;
        if (e[n + 1] <= pos) continue;
        const t = Math.max(pos, e[n]);
        this.note(track, n, t, Math.round((t - pos) / step));
      }
    }
    for (let k = 0; k < this.voices.length; k++) {
      const v = this.voices[k];
      if (!v.active) continue;
      const s = v.sample,
        track = v.track;
      const releaseAt = from + Math.round((v.end - pos) / step);
      if (track.gain < 0.00001 && track.target === 0) {
        const start = from + v.offset;
        this.advanceMuted(
          v,
          to - start,
          Math.max(0, Math.min(releaseAt, to) - start),
        );
        v.offset = 0;
        continue;
      }
      let l = track.gain * track.left,
        r = track.gain * track.right;
      for (let j = from + v.offset; j < to; j++) {
        if (j >= releaseAt) {
          v.level *= v.release;
          if (v.level < 0.00001) {
            v.active = false;
            break;
          }
        } else if (v.attacking) {
          v.level += v.rise;
          if (v.level >= v.peak) {
            v.level = v.peak;
            v.attacking = false;
          }
        } else v.level *= v.decay;
        let x;
        if (s) {
          if (v.phase >= s.b) {
            if (track.drum || s.b <= s.a) {
              v.active = false;
              break;
            }
            v.phase = s.a + ((v.phase - s.a) % (s.b - s.a));
          }
          const a = Math.floor(v.phase),
            b = a + 1 < s.b ? a + 1 : track.drum ? a : s.a;
          x = (s.pcm[a] + (s.pcm[b] - s.pcm[a]) * (v.phase - a)) * s.norm;
        } else {
          x = 4 * Math.abs((v.phase % 1) - 0.5) - 1;
        }
        v.phase += v.step;
        v.last += v.filter * (x - v.last);
        const value = v.last * v.level;
        left[j] += value * l;
        right[j] += value * r;
      }
      v.offset = 0;
    }
    if (!this.met && this.click <= 0.0001) {
      while (this.beat < this.clicks.length && this.clicks[this.beat] < end)
        this.beat += 2;
      return;
    }
    for (let j = from; j < to; j++) {
      while (
        this.beat < this.clicks.length &&
        this.clicks[this.beat] <= pos + (j - from) * step
      ) {
        this.click = this.met ? 0.22 : 0;
        this.frequency =
          ((this.clicks[this.beat + 1] ? 1430 : 980) * 2 * Math.PI) /
          sampleRate;
        this.phase = 0;
        this.beat += 2;
      }
      if (this.click > 0.0001) {
        const x = this.click * Math.sin(this.phase);
        left[j] += x;
        right[j] += x;
        this.phase += this.frequency;
        this.click *= this.clickDecay;
      }
    }
  }
  process(inputs, outputs) {
    if (!this.playing) return this.live;
    if (this.pendingAnchor) {
      // First block after start: if the clock already ran past the anchor by
      // more than 5 ms, re-anchor to now and tell the main thread.
      this.pendingAnchor = false;
      if (currentTime - this.anchor > 0.005) {
        this.anchor = currentTime;
        this.port.postMessage({
          type: "anchored",
          anchor: currentTime,
          run: this.run,
        });
      }
    }
    const left = outputs[0][0],
      right = outputs[0][1];
    const step = this.rate / sampleRate;
    let from = Math.max(0, Math.round(this.anchor * sampleRate) - currentFrame);
    if (from >= left.length) return true;
    let pos =
      this.pos +
      Math.max(0, currentTime + from / sampleRate - this.anchor) * this.rate;
    while (from < left.length) {
      if (pos >= this.stop - 1e-9) {
        if (!this.loop) {
          this.playing = false;
          this.port.postMessage({ type: "ended", run: this.run });
          break;
        }
        pos =
          this.loop.a +
          (Math.max(0, pos - this.stop) % (this.stop - this.loop.a));
        this.rewind(this.loop.a);
        this.port.postMessage({ type: "loop", run: this.run });
      }
      let to = Math.min(
        left.length,
        from + Math.max(1, Math.ceil((this.stop - pos) / step)),
      );
      if (this.pauseReq && !this.fadingOut) {
        // Pause: linearly ramp the whole bus level to 0 over 8 ms, then stop
        // rendering and freeze the voices in place.
        this.fadingOut = true;
        this.fadeFrom = this.level;
        this.fadeTo = 0;
        this.fadeTotal = this.fadeLeft = Math.round(0.008 * sampleRate);
      }
      if (this.fadingOut) {
        // Limit the slice to the remaining fade tail.
        to = Math.min(to, from + this.fadeLeft);
        if (to <= from) to = from + 1;
      }
      this.render(left, right, from, to, pos, step);
      if (this.fadingOut) {
        // Apply the bus level linearly per sample, including the metronome.
        for (let j = from; j < to; j++) {
          const done = this.fadeTotal - this.fadeLeft + (j - from);
          this.level =
            this.fadeFrom +
            ((this.fadeTo - this.fadeFrom) * done) / this.fadeTotal;
          left[j] *= this.level;
          right[j] *= this.level;
        }
        this.fadeLeft -= to - from;
        if (this.fadeLeft <= 0) {
          this.fadingOut = false;
          this.level = this.fadeTo;
          if (this.fadeTo === 0) {
            this.playing = false;
            pos += (to - from) * step;
            break;
          }
        }
      }
      pos += (to - from) * step;
      from = to;
    }
    this.pos = pos;
    this.anchor = (currentFrame + left.length) / sampleRate;
    return true;
  }
}
registerProcessor("honu-ensemble", Ensemble);
