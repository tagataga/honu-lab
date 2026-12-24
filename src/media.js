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
// Every platform gets a monitor: iOS keeps the tighter 60 ms cadence,
// desktop checks at 120 ms.
function watchPlayback(player, lastTick) {
  const { ctx, bus } = player;
  const interval = ios ? 60 : 120;
  let time, stalled, monitor, advanced;
  const check = () => {
    if (lastTick && performance.now() - lastTick() > 65) player.schedule();
    if (!player.playing || player.bus !== bus) return;
    if (ctx.currentTime !== time) {
      advanced = ctx.currentTime > player.anchor + 0.1;
      player.clockStalled = false;
      time = ctx.currentTime;
      stalled = 0;
      return;
    }
    // Count foreground checks: force a suspend/resume cycle after ~0.5 s,
    // give up on the context at ~2.5 s. A long OS sleep shouldn't count as
    // a series of failed checks.
    stalled++;
    player.clockStalled = advanced && stalled * interval >= 240;
    // A cold audio device can report running before its first render quantum.
    const retry = Math.ceil((advanced ? 500 : 1500) / interval);
    const giveUp = retry + Math.ceil(2000 / interval);
    if (stalled === retry) player.recover(true);
    else if (stalled === giveUp) player.resetAudio();
  };
  const update = () => {
    clearInterval(monitor);
    if (document.hidden) return;
    stalled = 0;
    advanced = false;
    time = ctx.currentTime;
    monitor = setInterval(check, interval);
  };
  document.addEventListener("visibilitychange", update);
  update();
  return () => {
    document.removeEventListener("visibilitychange", update);
    clearInterval(monitor);
  };
}
export function createClock(player, autonomous = false) {
  let last = performance.now();
  const tick = () => {
    last = performance.now();
    player.schedule();
  };
  // Every platform monitors the audio clock; WebKit can freeze currentTime
  // while still reporting "running".
  const stopMonitor = watchPlayback(player, autonomous ? null : () => last);
  let worker, interval;
  function stopWorker() {
    if (!worker) return;
    worker.onerror = worker.onmessage = null;
    worker.terminate();
    worker = null;
  }
  // Worklet events own transport. Its low-frequency timer only backs up end
  // detection. The compatibility scheduler must stay inside its lookahead.
  const foreground = autonomous ? 250 : 50;
  const background = autonomous ? 1000 : 450;
  const update = () => {
    const ms = document.hidden ? background : foreground;
    if (worker) {
      try {
        worker.postMessage(ms);
        return;
      } catch {
        stopWorker();
      }
    }
    clearInterval(interval);
    interval = setInterval(tick, ms);
  };
  if (!autonomous) {
    try {
      const url = URL.createObjectURL(
        new Blob(
          [
            `let timer;
          onmessage = ({data}) => {
            clearInterval(timer);
            timer = setInterval(() => postMessage(0), data);
          };`,
          ],
          { type: "text/javascript" },
        ),
      );
      try {
        worker = new Worker(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      worker.onmessage = tick;
      worker.onerror = () => {
        stopWorker();
        update();
      };
    } catch {
      stopWorker();
    }
  }
  document.addEventListener("visibilitychange", update);
  update();
  return () => {
    document.removeEventListener("visibilitychange", update);
    stopWorker();
    clearInterval(interval);
    stopMonitor?.();
  };
}
function setAudioSession(type) {
  safe(() => {
    const audio = navigator.audioSession;
    if (audio && audio.type !== type) audio.type = type;
  });
}
export function setupMedia(player) {
  const session = navigator.mediaSession;
  if (!player.playing) setAudioSession("auto");
  const suspendIdle = () => {
    if (player.playing) return;
    setAudioSession("auto");
    player.suspendAudio(true);
  };
  const resume = () => {
    if (document.hidden || !player.playing) return;
    // Every resume trigger shares the player's single recovery entry.
    if (player.ctx && player.ctx.state !== "running") player.recover();
    else {
      player.schedule();
      if (player.playing) player.position(true);
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return resume();
    if (!player.playing) return suspendIdle();
    if (!player.audible) return player.pause();
    player.schedule(); // Fill the longer lookahead before slowing the Worker.
  });
  window.addEventListener("pagehide", suspendIdle);
  document.addEventListener("freeze", suspendIdle);
  window.addEventListener("pageshow", resume);
  document.addEventListener("resume", resume);
  player.activate = () => setAudioSession("playback");
  player.position = (_, time = player.time) => {
    if (!session || !player.score) return;
    // The clock is not established yet; position would be stale or Infinity.
    if (player.phase === "starting" || player.phase === "recovering") return;
    const duration = player.score.duration;
    safe(() =>
      session.setPositionState({
        duration,
        playbackRate: player.rate,
        position: Math.min(duration, time),
      }),
    );
  };
  player.state = () => {
    if (!player.playing) setAudioSession("auto");
    if (session)
      safe(
        () =>
          (session.playbackState =
            player.phase === "playing" ? "playing" : "paused"),
      );
    player.position(true);
    player.onStateChange?.();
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
    stop: () => player.stop(),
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
    });
}
