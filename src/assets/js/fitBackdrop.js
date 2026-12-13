// fitBackdrop.js - fill letterbox margins with a dimmed, soft copy of the media.
// One-time snapshot per tile (a 16x9 canvas upscaled smooth), so it costs almost nothing.

export function drawFitBackdrop(c, src, kind) {
  let cv = c.querySelector(':scope > .fit-backdrop');
  if (cv && cv.dataset.kind === 'media') return;
  if (!cv) {
    cv = document.createElement('canvas');
    cv.className = 'fit-backdrop';
    cv.width = 16;
    cv.height = 9;
    c.prepend(cv);
  }
  try {
    const ctx = cv.getContext('2d');
    ctx.drawImage(src, 0, 0, 16, 9);
    // The placeholder art is already dark, so only dim real footage
    if (kind === 'media') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(0, 0, 16, 9);
    }
    cv.dataset.kind = kind;
  } catch (_) {}
}

// stillWanted() is checked again once a placeholder image finishes loading
export function paintFitBackdrop(c, stillWanted = () => true) {
  const existing = c.querySelector(':scope > .fit-backdrop');
  if (existing && existing.dataset.kind === 'media') return;
  const media = c.querySelector('video, img:not(.unsupported-video-thumb):not(.audio-grid-thumb)');
  if (!media) return;
  if (media.tagName === 'VIDEO') {
    if (media.readyState >= 2) {
      drawFitBackdrop(c, media, 'media');
    } else if (media.poster && !existing) {
      // Still loading: use the placeholder thumbnail until the video is ready
      const img = new Image();
      img.onload = () => {
        if (stillWanted() && c.isConnected) drawFitBackdrop(c, img, 'poster');
      };
      img.src = media.poster;
    }
  } else if (media.complete && media.naturalWidth > 0) {
    drawFitBackdrop(c, media, 'media');
  }
}

export function clearFitBackdrop(c) {
  const cv = c.querySelector(':scope > .fit-backdrop');
  if (cv) cv.remove();
  const v = c.querySelector('video.fit-ready');
  if (v) v.classList.remove('fit-ready');
}

// Live version for a single tile (quick view): redraws the margin fill from the playing video
// about eight times a second. Returns a function that stops it. Only use this for one tile at a time.
export function startLiveBackdrop(c, fps = 8) {
  const video = c.querySelector('video');
  if (!video) return () => {};
  let raf = 0;
  let last = 0;
  let stopped = false;

  function frame(t) {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden || t - last < 1000 / fps) return;
    last = t;
    if (video.readyState < 2) return;
    let cv = c.querySelector(':scope > .fit-backdrop');
    if (!cv) {
      cv = document.createElement('canvas');
      cv.className = 'fit-backdrop';
      c.prepend(cv);
    }
    if (cv.width !== 32) { cv.width = 32; cv.height = 18; }
    try {
      const ctx = cv.getContext('2d');
      // Blend each frame in lightly so the glow drifts slowly instead of flickering
      ctx.globalAlpha = cv.dataset.live ? 0.1 : 1;
      ctx.drawImage(video, 0, 0, 32, 18);
      ctx.globalAlpha = 1;
      cv.dataset.live = '1';
      cv.dataset.kind = 'media';
    } catch (_) {}
  }
  raf = requestAnimationFrame(frame);
  return () => { stopped = true; cancelAnimationFrame(raf); };
}
