import { locate } from "./scores.js";
function safe(action) {
  try {
    action();
  } catch {
    /* Optional platform capability. */
  }
}
export function createClock(tick) {
  let worker, interval;
  const fallback = () => {
    worker?.terminate();
    worker = null;
    interval = setInterval(tick, 32);
  };
  try {
    const url = URL.createObjectURL(
      new Blob(["setInterval(()=>postMessage(0),28)"], {
        type: "text/javascript",
      }),
    );
    try {
      worker = new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    worker.onmessage = tick;
    worker.onerror = fallback;
  } catch {
    fallback();
  }
  return () => {
    if (worker) {
      worker.onerror = null;
      worker.terminate();
    }
    clearInterval(interval);
  };
}
function silentLoop() {
  // Short, unsigned 8-bit PCM WAV. A media element pairs Web Audio with iOS playback controls.
  const data = new Uint8Array(8044).fill(128);
  const v = new DataView(data.buffer);
  for (const [offset, text] of [
    [0, "RIFF"],
    [8, "WAVEfmt "],
    [36, "data"],
  ])
    data.set(new TextEncoder().encode(text), offset);
  for (const [offset, n] of [
    [4, 8036],
    [16, 16],
    [20, 65537],
    [24, 8000],
    [28, 8000],
    [32, 524289],
    [40, 8000],
  ])
    v.setUint32(offset, n, true);
  const audio = new Audio(
    URL.createObjectURL(new Blob([data], { type: "audio/wav" })),
  );
  audio.loop = true;
  audio.setAttribute("playsinline", "");
  return audio;
}
export function setupMedia(player) {
  const session = navigator.mediaSession;
  let loop,
    last = -Infinity;
  const resume = () => {
    if (!player.playing) return;
    if (player.ctx.state !== "running") player.ctx.resume().catch(() => {});
    if (loop?.paused) loop.play().catch(() => {});
    player.schedule();
  };
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("pageshow", resume);
  player.activate = () => {
    safe(() => {
      if (navigator.audioSession) navigator.audioSession.type = "playback";
    });
    if (
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    ) {
      loop ??= silentLoop();
      loop.play().catch(() => {});
    }
  };
  player.position = (force = false) => {
    if (!session || !player.score) return;
    const now = performance.now();
    if (!force && now - last < 500) return;
    last = now;
    const duration = player.score.duration;
    safe(() =>
      session.setPositionState({
        duration,
        playbackRate: player.rate,
        position: Math.min(duration, player.time),
      }),
    );
  };
  player.state = () => {
    if (!player.playing) loop?.pause();
    if (session)
      safe(
        () => (session.playbackState = player.playing ? "playing" : "paused"),
      );
    player.position(true);
  };
  if (!session) return;
  const bar = (delta) => {
    const bars = player.score.bars;
    player.seek(
      bars[
        Math.min(
          bars.length - 1,
          Math.max(0, locate(bars, player.time + 1e-6, "t") + delta),
        )
      ].t,
    );
  };
  const actions = {
    play: () => player.play(),
    pause: () => player.pause(),
    seekto: (e) => player.seek(e.seekTime),
    seekbackward: (e) => player.seek(player.time - (e.seekOffset ?? 10)),
    seekforward: (e) => player.seek(player.time + (e.seekOffset ?? 10)),
    previoustrack: () => bar(-1),
    nexttrack: () => bar(1),
  };
  for (const [key, fn] of Object.entries(actions))
    safe(() => session.setActionHandler(key, fn));
  player.metadata = (title, artist) =>
    safe(() => {
      const artwork = __SITE__
        ? [192, 512].map((n) => ({
            src: "./icon-" + n + ".png",
            sizes: n + "x" + n,
            type: "image/png",
          }))
        : [
            {
              src: document.querySelector("link[rel=icon]").href,
              type: "image/svg+xml",
            },
          ];
      session.metadata = new MediaMetadata({
        title,
        artist: artist || "Honu Lab",
        album: "Honu Lab",
        artwork,
      });
      player.state();
    });
}
