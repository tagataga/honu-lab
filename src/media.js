import { locate } from "./scores.js";
function safe(action) {
  try {
    action();
  } catch {
    /* Optional platform capability. */
  }
}
const ios =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

// WebKit can stop advancing currentTime even with state === "running".
// Check independently of the Worker, which can also stop without an error.
function watchPlayback(player, lastTick) {
  const { ctx, bus } = player;
  let time = ctx.currentTime,
    stalled = 0;
  return setInterval(() => {
    if (document.hidden) {
      stalled = 0;
      return;
    }
    if (performance.now() - lastTick() > 65) player.schedule();
    if (!player.playing || player.bus !== bus) return;
    if (ctx.currentTime !== time) {
      time = ctx.currentTime;
      stalled = 0;
      return;
    }
    // Count 60 ms foreground checks: retry after ~0.5 s, give up at ~2.5 s.
    // A long OS sleep shouldn't count as a series of failed checks.
    stalled++;
    if (stalled === 8) {
      const recover = async () => {
        if (ctx.state === "running") await ctx.suspend();
        if (player.playing && player.bus === bus && !document.hidden)
          await ctx.resume();
      };
      recover().catch(() => {});
    } else if (stalled === 42) player.resetAudio();
  }, 60);
}
export function createClock(player, autonomous = false) {
  let last = performance.now();
  const tick = () => {
    last = performance.now();
    player.schedule();
  };
  const monitor = ios ? watchPlayback(player, () => last) : null;
  // The audio thread owns transport. This timer only mirrors position/end
  // to the UI and Media Session; suspending it cannot drop notes.
  if (autonomous) {
    const status = setInterval(tick, 60);
    return () => {
      clearInterval(status);
      clearInterval(monitor);
    };
  }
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
    clearInterval(monitor);
  };
}
export function setupMedia(player) {
  const session = navigator.mediaSession;
  let last = -Infinity;
  const resume = () => {
    if (!player.playing) return;
    if (player.ctx.state !== "running") player.ctx.resume().catch(() => {});
    player.schedule();
  };
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("pageshow", resume);
  player.activate = () => {
    safe(() => {
      const audio = navigator.audioSession;
      if (audio && audio.type !== "playback") audio.type = "playback";
    });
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
