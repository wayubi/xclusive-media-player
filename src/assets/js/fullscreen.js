// fullscreen.js - Fullscreen player functionality
import { ico } from './icons.js';
import { state } from './state.js';
import { renderGrid } from './grid.js';
import { mediaPool } from './mediaPool.js';
import { isTerminalActive } from './terminal.js';
import { attachVerticalSwipe } from './swipe.js';

let fullscreenDeleteUsed = false;

function arrayToIndexMap(arr) {
  const map = new Map();
  for (let i = 0; i < arr.length; i++) map.set(arr[i], i);
  return map;
}

export function startFullscreenFrom(file, startTime = 0) {
  fullscreenDeleteUsed = false;
  // Check if this file has an unsupported codec
  if (state.hasUnsupportedCodec(file)) {
    const meta = state.getFileMetadata(file);
    const codec = meta?.video?.codec || 'unknown';
    const container = meta?.container || '';
    
    // Special message for FLV containers
    if (container.includes('flv')) {
      alert(`This file uses an FLV container format which cannot play in web browsers.\n\nFile: ${file.split('/').pop()}\n\nThe video codec (${codec}) may be supported, but FLV containers are not.\n\nTo play this file, you can:\n• Convert it to MP4 format\n• Download and play it locally in VLC or another media player`);
    } else {
      alert(`This file uses an unsupported video codec (${codec}).\n\nFile: ${file.split('/').pop()}\n\nTo play this file, you can:\n• Convert it to MP4 (H.264/AVC codec)\n• Download and play it locally in a media player`);
    }
    return;
  }

  // Check if this is a text file
  const ext = file.split('.').pop().toLowerCase();
  const isTextFile = ['txt', 'md', 'log', 'json', 'xml', 'csv', 'yaml', 'yml', 'conf', 'cfg', 'ini'].includes(ext);
  if (isTextFile) {
    // Text files have their own fullscreen viewer
    return;
  }

  state.fullscreenMode = 'tile';
  state.lastFullscreen = { file, time: startTime };
  const allIdx = state._fileIndexMap ? state._fileIndexMap.get(file) : -1;
  startFullscreenPlayer(state.allVideos, allIdx >= 0 ? allIdx : state.allVideos.indexOf(file), startTime);
}

function isTextFile(file) {
  const ext = file.split('.').pop().toLowerCase();
  return ['txt', 'md', 'log', 'json', 'xml', 'csv', 'yaml', 'yml', 'conf', 'cfg', 'ini', , 'sfv'].includes(ext);
}

export function playAll() {
  state.fullscreenMode = 'playlist';
  // Filter out text files from playlist - use originalVideos to get ALL videos regardless of filters
  // const videoPlaylist = state.originalVideos.filter(file => !isTextFile(file));
  const videoPlaylist = state.allVideos.filter(file => !isTextFile(file));
  startFullscreenPlayer(videoPlaylist, state.startIndex);
}

export function shufflePlay() {
  state.fullscreenMode = 'playlist';
  // Filter out text files from playlist - use originalVideos to get ALL videos regardless of filters
  // const videoPlaylist = state.originalVideos.filter(file => !isTextFile(file));
  const videoPlaylist = state.allVideos.filter(file => !isTextFile(file));
  startFullscreenPlayer([...videoPlaylist].sort(() => Math.random() - 0.5), 0);
}

export async function startFullscreenPlayer(playlist, index = 0, startTime = 0) {
  if (!playlist.length) return;
  
  document.body.classList.add('fullscreen-active');
  
  // Build index maps for O(1) lookups
  const playlistIndexMap = arrayToIndexMap(playlist);
  state._fileIndexMap = arrayToIndexMap(state.allVideos);
  
  let i = index;

  const supportedPlaylist = playlist.filter(file => !state.hasUnsupportedCodec(file) && !isTextFile(file));
  const supportedIndexMap = arrayToIndexMap(supportedPlaylist);

  if (supportedPlaylist.length === 0) {
    alert('No supported video files in this folder.\n\nThis folder contains videos with unsupported codecs (WMV3, FLV1, MPEG4, etc.) or only text files. Please add compatible video files.');
    return;
  }

  if (state.hasUnsupportedCodec(playlist[i]) || isTextFile(playlist[i])) {
    let foundIndex = -1;
    for (let j = 0; j < playlist.length; j++) {
      const checkIdx = (i + j) % playlist.length;
      if (!state.hasUnsupportedCodec(playlist[checkIdx]) && !isTextFile(playlist[checkIdx])) {
        foundIndex = supportedIndexMap.get(playlist[checkIdx]) ?? -1;
        break;
      }
    }
    i = foundIndex >= 0 ? foundIndex : 0;
  } else {
    i = supportedIndexMap.get(playlist[index]) ?? 0;
  }

  // Android ExoPlayer support
  if (window.AndroidPlayer && window.useExoPlayer) {
    AndroidPlayer.playFullscreen(JSON.stringify(supportedPlaylist), i, startTime);
    return;
  }

  // Phase 1: Release all grid media elements to free browser connections
  // This is critical to prevent seeking hangs in fullscreen
  await mediaPool.releaseAll();
  mediaPool.clearQueues();

  const container = createFullscreenContainer();
  let mediaEl, thumb;
  let touchControls = null;

  function createMedia(file, startTime = 0) {
    const ext = file.split('.').pop().toLowerCase();
    const isImage = ['jpg','jpeg','png','gif','webp','heic'].includes(ext);
    const isAudio = ['mp3','wav','ogg'].includes(ext);

    if (mediaEl && state.lastFullscreen.file === file) {
      container.innerHTML = '';
      if (thumb) container.appendChild(thumb);
      container.appendChild(mediaEl);
      return;
    }

    container.innerHTML = '';

    if (isImage) {
      mediaEl = createImagePlayer(file, container, close);
    } else if (isAudio) {
      const result = createAudioPlayer(file, startTime, container, close);
      mediaEl = result.mediaEl;
      thumb = result.thumb;
    } else {
      mediaEl = createVideoPlayer(file, startTime, container, close);
    }

    const isSingleTile = state.fullscreenMode === 'tile';
    mediaEl.loop = isSingleTile && !isImage;
    if (!mediaEl.loop && !isImage) {
      mediaEl.onended = () => play(i + 1);
    }

    state.lastFullscreen.file = file;
    if (!isImage && !isAudio) {
      state.lastFullscreen.time = startTime;
    }
  }

  function play(idx) {
    i = (idx + supportedPlaylist.length) % supportedPlaylist.length;
    const file = supportedPlaylist[i];

    if (mediaEl && state.lastFullscreen.file === file) {
      container.innerHTML = '';
      if (thumb) container.appendChild(thumb);
      container.appendChild(mediaEl);
      return;
    }

    if (mediaEl) {
      if (mediaEl.tagName === 'AUDIO' || mediaEl.tagName === 'VIDEO') {
        state.lastFullscreen.time = mediaEl.currentTime;
      }
      if (thumb) thumb.remove();
      mediaEl.remove();
      mediaEl = null;
      thumb = null;
    }

    createMedia(file, state.lastFullscreen.file === file ? state.lastFullscreen.time : 0);
  }

  function close() {
    if (mediaEl && mediaEl.tagName.toLowerCase() !== 'img') {
      state.lastFullscreen.time = mediaEl.currentTime;
    } else {
      state.lastFullscreen.time = 0;
    }
    state.lastFullscreen.file = supportedPlaylist[i];

    const allIdx = state._fileIndexMap ? state._fileIndexMap.get(supportedPlaylist[i]) ?? -1 : -1;
    state.startIndex = allIdx >= 0
      ? Math.floor(allIdx / state.totalCells) * state.totalCells
      : Math.floor(state.allVideos.indexOf(supportedPlaylist[i]) / state.totalCells) * state.totalCells;

    // Clean up fullscreen elements
    if (thumb) thumb.remove();
    if (mediaEl) mediaEl.remove();
    if (touchControls) touchControls.remove();
    container.remove();
    document.removeEventListener('keydown', keyHandler);
    document.body.classList.remove('fullscreen-active');

    // Force complete grid re-render to restore video sources
    renderGrid();
  }

  createMedia(supportedPlaylist[i], startTime);

  // On-screen close/delete buttons (CSS shows them on touch devices only)
  touchControls = createFullscreenTouchControls(close, () => {
    if (fullscreenDeleteUsed) return;
    fullscreenDeleteUsed = true;
    deleteCurrentVideo(supportedPlaylist[i], supportedPlaylist, i, play, close);
  });

  // Event handlers
  setupFullscreenEvents(container, play, close, () => i);
  const keyHandler = setupKeyboardHandler(supportedPlaylist, play, close, () => i);
  document.addEventListener('keydown', keyHandler);
}

function createFullscreenTouchControls(close, onDelete) {
  const bar = document.createElement('div');
  bar.className = 'fs-touch-controls';

  if (state.permissions.includes('delete')) {
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'fs-touch-btn';
    del.innerHTML = ico('trash');
    del.title = 'Delete';
    del.addEventListener('click', onDelete);
    bar.appendChild(del);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'fs-touch-btn';
  closeBtn.innerHTML = ico('close');
  closeBtn.title = 'Close';
  closeBtn.addEventListener('click', close);
  bar.appendChild(closeBtn);

  document.body.appendChild(bar);
  return bar;
}

// In-page confirm (native confirm() is jarring and easy to dismiss by accident on phones)
function confirmDialog(message) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'delete-modal-overlay';

    const card = document.createElement('div');
    card.className = 'delete-modal-card';
    card.style.padding = '24px';
    card.style.maxWidth = '90vw';

    const text = document.createElement('p');
    text.className = 'delete-modal-warning';
    text.textContent = message;
    text.style.wordBreak = 'break-word';

    const actions = document.createElement('div');
    actions.className = 'delete-modal-actions';

    const finish = (result) => {
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
      resolve(result);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); finish(false); }
    };

    const no = document.createElement('button');
    no.className = 'delete-btn-cancel';
    no.textContent = 'CANCEL';
    no.onclick = () => finish(false);

    const yes = document.createElement('button');
    yes.className = 'delete-btn-confirm';
    yes.textContent = 'DELETE';
    yes.onclick = () => finish(true);

    actions.append(no, yes);
    card.append(text, actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKey, true);
  });
}

function createFullscreenContainer() {
  const container = document.createElement('div');
  container.className = 'fullscreen-overlay';
  document.body.appendChild(container);
  return container;
}

function createImagePlayer(file, container, close) {
  const img = document.createElement('img');
  img.src = file;
  img.className = 'fullscreen-media';
  img.ondblclick = close;
  container.appendChild(img);
  return img;
}

function createAudioPlayer(file, startTime, container, close) {
  const audio = document.createElement('audio');
  audio.src = file;
  audio.currentTime = startTime;
  audio.autoplay = true;
  audio.controls = false;
  audio.playsInline = false;
  audio.muted = state.muted;
  audio.className = 'fullscreen-audio';

  const thumb = document.createElement('img');
  thumb.src = state.audioThumbs[file] || '/assets/img/no-cover-2.jpg';
  thumb.className = 'fullscreen-thumb';
  thumb.ondblclick = close;

  container.appendChild(thumb);
  container.appendChild(audio);

  return { mediaEl: audio, thumb };
}

function createVideoPlayer(file, startTime, container, close) {
  const video = document.createElement('video');
  video.src = file;
  video.currentTime = startTime;
  video.autoplay = true;
  video.controls = true;
  video.playsInline = true;
  video.muted = state.muted;
  video.className = 'fullscreen-media';
  video.ondblclick = close;

  video.addEventListener('loadedmetadata', () => {
    const aspect = video.videoWidth / video.videoHeight;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    video.style.width = aspect >= 1 ? (touch ? '100vw' : '95vw') : 'auto';
    video.style.height = aspect < 1 ? (touch ? '100dvh' : '92vh') : 'auto';
    video.play().catch(() => {});
  }, { once: true });

  container.appendChild(video);
  return video;
}

function setupFullscreenEvents(container, play, close, getIndex) {
  // Wheel navigation
  container.addEventListener('wheel', e => {
    e.preventDefault();
    const i = getIndex();
    e.deltaY > 0 ? play(i + 1) : play(i - 1);
  }, { passive: false });

  // Touch navigation. Touches on the native video control strip (seek bar etc.)
  // belong to the controls, not to navigation.
  attachVerticalSwipe(container, () => play(getIndex() + 1), () => play(getIndex() - 1), {
    ignore: (e) => {
      const t = e.target;
      if (!t || t.tagName !== 'VIDEO') return false;
      const rect = t.getBoundingClientRect();
      return e.touches[0].clientY > rect.bottom - 72;
    }
  });

  // Click to close
  container.addEventListener('click', e => {
    if (e.target === container) close();
  });

  // Double-click on background to close
  container.addEventListener('dblclick', e => {
    if (e.target === container) close();
  });
}

async function deleteCurrentVideo(file, playlist, currentIndex, play, close) {
  const filename = file.split('/').pop();
  if (!(await confirmDialog(`Delete "${filename}"?`))) {
    fullscreenDeleteUsed = false;
    return;
  }
  
  fetch('api.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'delete', files: [file] })
  })
  .then(r => r.json())
  .then(data => {
    if (data.error) {
      alert('Delete error: ' + data.error);
      fullscreenDeleteUsed = false;
      return;
    }
    
    const idx = state._fileIndexMap?.get(file) ?? state.allVideos.indexOf(file);
    if (idx > -1) state.allVideos.splice(idx, 1);
    if (state._fileIndexMap) state._fileIndexMap = arrayToIndexMap(state.allVideos);
    delete state.auditStatusMap[file];
    delete state.webToFsPathMap[file];
    delete state.favoritesMap[file];
    
    const playlistIndex = playlist.indexOf(file);
    if (playlistIndex > -1) {
      playlist.splice(playlistIndex, 1);
    }
    
    // If no videos left, close fullscreen
    if (playlist.length === 0) {
      close();
      return;
    }
    
    // Adjust index if we deleted before current position
    let newIndex = currentIndex;
    if (playlistIndex < currentIndex) {
      newIndex = currentIndex - 1;
    }
    // Wrap if needed
    if (newIndex >= playlist.length) {
      newIndex = 0;
    }
    
    // Play the next video
    play(newIndex);
    fullscreenDeleteUsed = false;
  })
  .catch(() => {
    alert('Delete failed');
    fullscreenDeleteUsed = false;
  });
}

function setupKeyboardHandler(playlist, play, close, getIndex) {
  return function keyHandler(e) {
    // Don't process if terminal is active
    if (isTerminalActive()) return;
    
    const i = getIndex();

    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
      case ' ':
        e.preventDefault();
        play(i + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        e.preventDefault();
        play(i - 1);
        break;
      case 'Escape':
      case 'q':
      case 'Q':
        e.preventDefault();
        close();
        break;
      case 'Delete':
      case 'd':
        e.stopPropagation();
        if (fullscreenDeleteUsed) return;
        e.preventDefault();
        fullscreenDeleteUsed = true;
        deleteCurrentVideo(playlist[i], playlist, i, play, close);
        break;
    }
  };
}
