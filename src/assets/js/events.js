// events.js - Event listeners and handlers
import { ico } from './icons.js';
import { paintFitBackdrop } from './fitBackdrop.js';
import { state } from './state.js';
import { nextGrid, prevGrid, renderGrid, navigateToParentFolder, navigateToFileFolder } from './grid.js';
import { playAll, shufflePlay } from './fullscreen.js';
import { setupSearchListeners } from './search.js';
import { runAudit, auditCurrentView, auditSelectedTiles } from './audit.js';
import { setupUnauditedFilter, toggleUnauditedFilter } from './filter.js';
import { toggleTileSelection, confirmDelete, selectAllFiles, clearAllSelections, isSelectAllMode, getSelectedTileCount, syncMuteIcons, selectAllVisibleTiles, areAllVisibleTilesSelected, moveSelection, expandTileQuickView } from './ui.js';
import { toggleTerminal, isTerminalActive, hideTerminal } from './terminal.js';
import { isQuickViewActive } from './quickview.js';
import { attachVerticalSwipe } from './swipe.js';

let scrollDebounce = false;
let quickViewMoveDebounce = false;

let overlayIdleTimer = null;
const OVERLAY_IDLE_DELAY = 1000;
const MOVEMENT_THRESHOLD_SQ = 100;

let lastMouseX = 0;
let lastMouseY = 0;
let isFirstMouseMove = true;

const noHover = window.matchMedia('(hover: none)');

function handleMouseMove(e) {
  // Touch screens emit one synthetic mousemove per tap; don't start the idle fade
  if (noHover.matches) return;
  if (isFirstMouseMove) {
    isFirstMouseMove = false;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    return;
  }
  
  const dx = e.clientX - lastMouseX;
  const dy = e.clientY - lastMouseY;
  if (dx * dx + dy * dy < MOVEMENT_THRESHOLD_SQ) return;
  
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
  
  if (overlayIdleTimer) {
    clearTimeout(overlayIdleTimer);
  }
  document.body.classList.remove('overlays-idle');
  overlayIdleTimer = setTimeout(() => {
    document.body.classList.add('overlays-idle');
  }, OVERLAY_IDLE_DELAY);
}

export function setupEventListeners() {
  // Initialize search
  setupSearchListeners();
  
  // Setup unaudited filter
  setupUnauditedFilter();
  
  // Grid navigation
  setupGridNavigation();
  
  // Global controls
  setupGlobalControls();
  
  // Object fit toggle
  setupObjectFitToggle();
  
  // Delete hotkeys (number keys 1-9, 0 and DEL key)
  setupDeleteHotkeys();
  
  // Overlay idle timeout - hide overlays after 3 seconds of no mouse movement
  document.addEventListener('mousemove', handleMouseMove, { passive: true });
  document.addEventListener('mouseenter', handleMouseMove, { passive: true });
}

function setupGridNavigation() {
  const grid = document.getElementById('grid');
  
  // Wheel navigation
  addWheelListener(grid);
  
  // Touch navigation (vertical swipe pages the grid; ignored while a quick view is open)
  attachVerticalSwipe(grid, nextGrid, prevGrid, { ignore: () => isQuickViewActive() });

  // Touch: tap a tile to reveal its overlay controls (there is no hover)
  setupTapToReveal(grid);
  
  // Arrow key navigation
  document.addEventListener('keydown', (e) => {
    // Don't process if terminal is active
    if (isTerminalActive()) return;
    
    // Don't process if fullscreen is active
    if (document.querySelector('div[style*="z-index:9999"]')) return;
    
    // Don't process if fullscreen player is active
    if (document.body.classList.contains('fullscreen-active')) return;
    
    // Don't process if search overlay is open
    const searchOverlay = document.getElementById('search-overlay');
    if (searchOverlay && !searchOverlay.classList.contains('hidden')) return;
    
    // Don't process if delete modal is open
    if (document.getElementById('scary-delete-modal')) return;
    
    // Don't process if user is typing in an input field
    const activeElement = document.activeElement;
    if (activeElement.tagName === 'INPUT' || 
        activeElement.tagName === 'TEXTAREA' || 
        activeElement.tagName === 'SELECT') {
      return;
    }
    
    // Don't process if share modal is open
    if (document.getElementById('share-modal')) return;
    
    // Backspace goes up one folder level
    if (e.key === 'Backspace') {
      e.preventDefault();
      navigateToParentFolder();
      return;
    }

    // ArrowLeft/ArrowRight page the grid, mirroring wheel up/down.
    // A focused button or link keeps the arrows for D-pad focus movement.
    // Ctrl+Up / Ctrl+Down steps the popped-out tile's speed 1x - 2x - 3x - 4x
    if (e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && isQuickViewActive()) {
      const qv = document.querySelector('#grid .video-container.quick-view');
      const mediaEl = qv && qv.querySelector('video, audio');
      if (mediaEl) {
        e.preventDefault();
        const next = Math.max(1, Math.min(MAX_PLAYBACK_RATE, Math.round(mediaEl.playbackRate) + (e.key === 'ArrowUp' ? 1 : -1)));
        mediaEl.playbackRate = next;
        showSpeedFeedback(qv, next);
        return;
      }
    }

    // Ctrl+Up / Ctrl+Down on the plain grid sets the speed of every tile
    if (e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !isQuickViewActive()) {
      const tiles = document.querySelectorAll('#grid .video-container');
      if (tiles.length) {
        e.preventDefault();
        const next = Math.max(1, Math.min(MAX_PLAYBACK_RATE, state.gridPlaybackRate + (e.key === 'ArrowUp' ? 1 : -1)));
        state.gridPlaybackRate = next;
        applyGridPlaybackRate();
        tiles.forEach(t => { if (t.querySelector('video, audio')) showSpeedFeedback(t, next); });
        return;
      }
    }

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      // Ctrl+Left/Right seeks the popped-out tile, like Ctrl+scroll
      if (e.ctrlKey && isQuickViewActive()) {
        const qv = document.querySelector('#grid .video-container.quick-view');
        if (qv) {
          e.preventDefault();
          seekContainer(qv, e.key === 'ArrowRight' ? 1 : -1);
          return;
        }
      }

      // While a quick view is open, arrows move the selection within the current grid
      if (isQuickViewActive()) {
        e.preventDefault();
        if (quickViewMoveDebounce) return;
        quickViewMoveDebounce = true;
        setTimeout(() => quickViewMoveDebounce = false, 150);
        moveSelection(e.key === 'ArrowRight' ? 1 : -1);
        return;
      }

      if (activeElement.closest('button, a, [tabindex]')) return;

      e.preventDefault();
      if (scrollDebounce) return;

      scrollDebounce = true;
      setTimeout(() => scrollDebounce = false, 200);
      e.key === 'ArrowLeft' ? prevGrid() : nextGrid();
    }
  });
  
  // Options form wheel
  const optionsForm = document.getElementById('options-form');
  if (optionsForm) addWheelListener(optionsForm);
  
  // Mouse hover unmuting
  setupHoverUnmuting(grid);

  // Tiles that load later (lazy loading, next page) pick up the grid speed too
  grid.addEventListener('loadedmetadata', (e) => {
    const m = e.target;
    if (state.gridPlaybackRate !== 1 && m.matches && m.matches('video, audio') && !m.closest('.quick-view')) {
      m.playbackRate = state.gridPlaybackRate;
    }
  }, true);
}

const TOUCH_ACTIVE_MS = 6000;
let touchActiveTimer = null;

function setupTapToReveal(grid) {
  grid.addEventListener('click', (e) => {
    if (!noHover.matches) return;
    if (isQuickViewActive()) return;
    if (e.target.closest('button, a, .favorite-heart, .unsupported-video-wrapper')) return;

    const container = e.target.closest('.video-container');
    if (!container) return;

    const wasActive = container.classList.contains('touch-active');
    clearTimeout(touchActiveTimer);
    grid.querySelectorAll('.touch-active').forEach(c => c.classList.remove('touch-active'));
    if (wasActive) return;

    container.classList.add('touch-active');
    touchActiveTimer = setTimeout(() => container.classList.remove('touch-active'), TOUCH_ACTIVE_MS);
  });
}

function setupHoverUnmuting(grid) {
  grid.addEventListener('mousemove', (e) => {
    if (state.muted) return;

    const container = e.target.closest('.video-container');
    if (!container) return;

    const mediaEl = container.querySelector('video, audio');
    if (!mediaEl || !mediaEl.muted) return;

    document.querySelectorAll('#grid video, #grid audio').forEach(m => m.muted = true);
    mediaEl.muted = false;
    mediaEl.play().catch(() => {});
    syncMuteIcons();
  });
}

function addWheelListener(element) {
  element.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (scrollDebounce) return;
    
    // Check if CTRL is pressed for seeking
    if (e.ctrlKey) {
      seekMediaUnderCursor(e);
      return;
    }
    
    scrollDebounce = true;
    setTimeout(() => scrollDebounce = false, 200);
    e.deltaY < 0 ? prevGrid() : nextGrid();
  }, { passive: false });
}

function seekMediaUnderCursor(e) {
  // Find the element under the mouse cursor
  const element = document.elementFromPoint(e.clientX, e.clientY);
  if (!element) return;
  
  // Find the video container
  const container = element.closest('.video-container');
  if (!container) return;
  
  seekContainer(container, e.deltaY < 0 ? -1 : 1);
}

function seekContainer(container, direction) {
  // Find video or audio element within the container
  const mediaEl = container.querySelector('video, audio');
  if (!mediaEl || !mediaEl.duration) return;
  
  // Calculate seek amount
  const seekAmount = direction * state.seekStepSeconds;
  
  // Clamp the new time between 0 and duration
  const newTime = Math.max(0, Math.min(mediaEl.duration, mediaEl.currentTime + seekAmount));
  mediaEl.currentTime = newTime;
  
  // Show visual feedback
  showSeekFeedback(container, direction, state.seekStepSeconds);
}

const MAX_PLAYBACK_RATE = 4;

function applyGridPlaybackRate() {
  document.querySelectorAll('#grid video, #grid audio').forEach(m => {
    if (!m.closest('.quick-view')) m.playbackRate = state.gridPlaybackRate;
  });
}

function showSpeedFeedback(container, rate) {
  const existing = container.querySelector('.seek-feedback');
  if (existing) existing.remove();
  const feedback = document.createElement('div');
  feedback.className = 'seek-feedback';
  feedback.innerHTML = `${ico('ff')} ${rate}x`;
  container.appendChild(feedback);
  setTimeout(() => {
    feedback.classList.add('seek-feedback-fade');
    setTimeout(() => feedback.remove(), 400);
  }, 1000);
}

function showSeekFeedback(container, direction, seconds) {
  // Remove any existing feedback
  const existingFeedback = container.querySelector('.seek-feedback');
  if (existingFeedback) {
    existingFeedback.remove();
  }
  
  // Create feedback element (styles are defined in CSS)
  const feedback = document.createElement('div');
  feedback.className = 'seek-feedback';
  const arrow = direction > 0 ? ico('ff') : ico('rw');
  const sign = direction > 0 ? '+' : '-';
  feedback.innerHTML = `${arrow} ${sign}${Number(seconds)}s`;
  
  container.appendChild(feedback);
  
  // Fade out and remove after 1 second
  setTimeout(() => {
    feedback.classList.add('seek-feedback-fade');
    setTimeout(() => feedback.remove(), 400);
  }, 1000);
}

function setupGlobalControls() {
  // Expose functions to global scope for HTML onclick handlers
  window.nextGrid = nextGrid;
  window.prevGrid = prevGrid;
  window.playAll = playAll;
  window.shufflePlay = shufflePlay;
  window.toggleMute = toggleMute;
  window.toggleObjectFit = toggleObjectFit;
  window.runAudit = runAudit;
  window.syncMuteIcons = syncMuteIcons;
  
  window.playFavorites = () => {
    if (!state.permissions.includes('favorites')) return;
    import('./favorites.js').then(module => {
      module.playFavorites();
    });
  };
}

function toggleMute() {
  state.muted = !state.muted;
  const btn = document.getElementById('mute-button');
  if (btn) btn.innerHTML = state.muted ? ico('mute') : ico('sound');
  const mutedInput = document.querySelector('input[name="muted"]');
  if (mutedInput) mutedInput.value = state.muted ? 'true' : 'false';
  if (state.muted) state.lastFullscreen = { file: null, time: 0 };
  state.persistPrefs();
  renderGrid();
}

function setupObjectFitToggle() {
  // Create CSS class for object-fit toggle
  const style = document.createElement('style');
  style.textContent = `
    .no-object-fit img,
    .no-object-fit video {
      object-fit: contain;
    }
    .no-object-fit video:not(.fit-ready),
    .video-container.quick-view video:not(.fit-ready) {
      background: url('/assets/img/no-cover-vid-2.jpg') center / cover no-repeat;
    }
    .video-container.quick-view .fit-backdrop {
      filter: blur(26px) brightness(0.55) saturate(1.1);
      transform: scale(1.2);
    }
    .fit-backdrop {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: -1;
      pointer-events: none;
      image-rendering: auto;
    }
  `;
  document.head.appendChild(style);

  // Listen for "c" key
  document.addEventListener('keydown', (e) => {
    // Don't process if terminal is active
    if (isTerminalActive()) return;
    if (document.activeElement?.matches('input, textarea')) return;
    
    if (e.key.toLowerCase() === 'c') {
      toggleObjectFit();
    }
  });
}

function toggleObjectFit() {
  state.coverEnabled = !state.coverEnabled;
  const grid = document.getElementById('grid');
  
  if (state.coverEnabled) {
    grid.classList.remove('no-object-fit');
    stopFitBackdrops();
  } else {
    grid.classList.add('no-object-fit');
    startFitBackdrops();
  }
  const btn = document.getElementById('fit-button');
  if (btn) btn.classList.toggle('active', !state.coverEnabled);
}

function paintAllFitBackdrops() {
  const grid = document.getElementById('grid');
  if (grid) grid.querySelectorAll('.video-container').forEach((c) => paintFitBackdrop(c, () => !state.coverEnabled));
}

function onMediaReady(e) {
  if (state.coverEnabled) return;
  if (e.target.tagName === 'VIDEO') e.target.classList.add('fit-ready');
  const c = e.target.closest && e.target.closest('.video-container');
  if (c) paintFitBackdrop(c, () => !state.coverEnabled);
}

function startFitBackdrops() {
  document.querySelectorAll('#grid video').forEach((v) => {
    if (v.readyState >= 2) v.classList.add('fit-ready');
  });
  paintAllFitBackdrops();
  // Tiles that finish loading (or are re-rendered) while fit mode is on
  document.addEventListener('loadeddata', onMediaReady, true);
  document.addEventListener('load', onMediaReady, true);
}

function stopFitBackdrops() {
  document.removeEventListener('loadeddata', onMediaReady, true);
  document.removeEventListener('load', onMediaReady, true);
  document.querySelectorAll('.fit-backdrop').forEach((cv) => cv.remove());
  document.querySelectorAll('video.fit-ready').forEach((v) => v.classList.remove('fit-ready'));
}

let digitLongPressDone = false;
let lastTapIndex = -1;
let lastTapTime = 0;
const DOUBLE_TAP_MS = 350;
let lastEscTime = 0;
const ESC_DOUBLE_PRESS_THRESHOLD = 400;

function setupDeleteHotkeys() {
  const bodyClassList = document.body.classList;
  document.addEventListener('keydown', (e) => {
    if (isTerminalActive()) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        hideTerminal();
      }
      return;
    }

    const key = e.key;
    const isFullscreenActive = bodyClassList.contains('fullscreen-active');
    const tag = document.activeElement?.tagName;

    // Quick bail for non-handled keys
    const isNumKey = (key >= '1' && key <= '9') || key === '0';
    const isActionKey = key === 'Escape' || key === 'Delete' || key.toLowerCase() === 'd' ||
      key.toLowerCase() === 'a' || key === '.' || key === '`' || key === '~' ||
      key.toLowerCase() === 'b' || key.toLowerCase() === 'f' ||
      key.toLowerCase() === 'g' || key.toLowerCase() === 'u' ||
      key.toLowerCase() === 'm';
    if (!isNumKey && !isActionKey) return;

    // Don't process if user is typing in an input field
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    // ESC key - double-press to logout, single press to clear selections
    if (key === 'Escape') {
      if (isFullscreenActive) return;
      if (!state.permissions.includes('delete')) return;

      // While a quick view is open, Esc only collapses it (no double-press logout)
      if (isQuickViewActive()) {
        lastEscTime = 0;
        e.preventDefault();
        clearAllSelections();
        return;
      }

      const now = Date.now();
      const timeSinceLastEsc = now - lastEscTime;
      const isDoublePress = timeSinceLastEsc < ESC_DOUBLE_PRESS_THRESHOLD && timeSinceLastEsc > 0;

      if (isDoublePress) {
        lastEscTime = 0;
        fetch('/logout').then(() => { window.location.href = '/login'; });
      } else {
        lastEscTime = now;
        const selectedCount = getSelectedTileCount();
        if (selectedCount > 0 || isSelectAllMode()) {
          e.preventDefault();
          clearAllSelections();
        }
      }
      return;
    }

    let tileIndex = -1;
    if (isNumKey) {
      tileIndex = key === '0' ? 9 : parseInt(key) - 1;
    } else if (key === 'Delete' || key.toLowerCase() === 'd') {
      if (isFullscreenActive) return;
      if (!state.permissions.includes('delete')) return;
      e.preventDefault();
      const selectedCount = getSelectedTileCount();
      if (selectedCount === 0 && !isSelectAllMode()) {
        selectAllFiles();
      } else {
        confirmDelete();
      }
      return;
    } else if (key.toLowerCase() === 'a') {
      if (!state.permissions.includes('audit')) return;
      e.preventDefault();
      if (getSelectedTileCount() > 0) {
        auditSelectedTiles();
      } else {
        runAudit();
      }
      return;
    } else if (key === '.') {
      e.preventDefault();
      if (!state.permissions.includes('delete')) return;
      if (areAllVisibleTilesSelected()) {
        clearAllSelections();
      } else {
        selectAllVisibleTiles();
      }
      return;
    }

    if (key.toLowerCase() === 'f') {
      if (!state.permissions.includes('favorites')) return;
      e.preventDefault();
      import('./favorites.js').then(module => {
        module.batchToggleFavorites();
      });
      return;
    }

    if (key.toLowerCase() === 'g') {
      if (isFullscreenActive) return;
      if (getSelectedTileCount() !== 1) return;
      const selectedBtn = document.querySelector('#grid .video-container button[data-selected="true"]');
      const file = selectedBtn?.dataset.file;
      if (!file) return;
      e.preventDefault();
      navigateToFileFolder(file);
      return;
    }

    if (key.toLowerCase() === 'u') {
      if (isFullscreenActive) return;
      if (!state.permissions.includes('audit')) return;
      e.preventDefault();
      toggleUnauditedFilter();
      return;
    }

    if (key.toLowerCase() === 'm') {
      if (isFullscreenActive) return;
      e.preventDefault();
      toggleMute();
      return;
    }

    if (tileIndex !== -1) {
      if (!state.permissions.includes('delete')) return;
      const containers = document.querySelectorAll('#grid .video-container');
      if (tileIndex < containers.length) {
        e.preventDefault();
        if (e.repeat) {
          // Holding the key pops the tile up once; later repeats do nothing
          if (!digitLongPressDone) {
            digitLongPressDone = true;
            expandTileQuickView(tileIndex);
          }
          return;
        }
        digitLongPressDone = false;
        // Double tap on the same number pops the tile up
        const nowTap = Date.now();
        if (tileIndex === lastTapIndex && nowTap - lastTapTime < DOUBLE_TAP_MS) {
          lastTapIndex = -1;
          expandTileQuickView(tileIndex);
          return;
        }
        lastTapIndex = tileIndex;
        lastTapTime = nowTap;
        // A tap only selects; with a pop-up already open it switches to that tile
        toggleTileSelection(tileIndex, isQuickViewActive());
      }
      return;
    }

    if (key === '`' || key === '~') {
      if (isFullscreenActive) return;
      if (!state.permissions.includes('terminal')) return;
      e.preventDefault();
      toggleTerminal(state.currentPath || '', 'transparent');
      return;
    }

    if (key.toLowerCase() === 'b') {
      if (isFullscreenActive) return;
      if (!state.permissions.includes('terminal')) return;
      e.preventDefault();
      toggleTerminal(state.currentPath || '', 'privacy');
      return;
    }
  });
}

// Terminal interface is now handled by terminal.js module