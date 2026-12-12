// swipe.js - Vertical swipe detection that tolerates pinch, zoom and stray drags

const MIN_DISTANCE = 50;
const DOMINANCE = 1.5; // vertical travel must beat horizontal by this factor
const INTERACTIVE = 'button, a, input, select, textarea, .favorite-heart, .text-file-wrapper, .fs-touch-controls';

/**
 * Call onNext on an upward swipe and onPrev on a downward swipe.
 * opts.ignore(event) may veto a gesture at touchstart.
 */
export function attachVerticalSwipe(el, onNext, onPrev, opts = {}) {
  let startX = 0;
  let startY = 0;
  let tracking = false;
  let multiTouch = false;

  el.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) {
      multiTouch = true;
      tracking = false;
      return;
    }
    multiTouch = false;
    tracking = false;

    // Panning a pinch-zoomed page is not a navigation gesture
    if (window.visualViewport && window.visualViewport.scale > 1.01) return;
    if (e.target.closest && e.target.closest(INTERACTIVE)) return;
    if (opts.ignore && opts.ignore(e)) return;

    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    tracking = true;
  }, { passive: true });

  el.addEventListener('touchend', (e) => {
    const wasMulti = multiTouch;
    if (e.touches.length === 0) multiTouch = false;
    if (wasMulti || !tracking) return;
    tracking = false;

    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;
    if (Math.abs(dy) < MIN_DISTANCE || Math.abs(dy) < Math.abs(dx) * DOMINANCE) return;

    dy < 0 ? onNext() : onPrev();
  }, { passive: true });

  el.addEventListener('touchcancel', () => {
    tracking = false;
    multiTouch = false;
  }, { passive: true });
}
