// grid.js - Grid rendering and navigation
import { ico } from './icons.js';
import { state } from './state.js';
import { mediaPool } from './mediaPool.js';
import { mediaQueue } from './mediaQueue.js';
import { createMediaContainer, transformToUnsupportedVideo, loadTextContent, LAZY_LOAD_OFFSET } from './mediaContainer.js';
import { syncMuteIcons, clearSelectedTiles, clearAllSelections } from './ui.js';
import { resetQuickView } from './quickview.js';
import { decodeBase64UTF8, safePlay } from './utils.js';

// IntersectionObserver for lazy loading media
let gridObserver = null;
let metadataPromise = null;

/**
 * Main grid render function - orchestrates all phases
 * Now split into logical phases for maintainability
 */
export function renderGrid() {
  const grid = document.getElementById('grid');
  if (!grid) return;

  // Phase 1: Cleanup - Recycle existing media elements
  cleanupGrid(grid);

  // Phase 2: Structure - Setup grid layout and containers
  const visibleFiles = prepareGridStructure(grid);

  // Phase 3: Populate - Create media containers (lazy loading)
  populateGridContainers(grid, visibleFiles);

  // Phase 4: Metadata - Fetch file metadata, then load videos
  // Videos won't load until metadata is processed (to skip unsupported codecs)
  fetchMetadataBatch(grid, visibleFiles).then(() => {
    // Phase 5: Media Loading - Start after metadata is ready
    startPrioritizedLoading(grid, visibleFiles);

    // Phase 6: UI Finalization
    finalizeGridUI(grid);
  });
}

/**
 * Phase 1: Cleanup
 * Properly recycle all media elements back to the pool
 */
function cleanupGrid(grid) {
  // Reset any in-grid quick view (DOM is about to be wiped)
  resetQuickView();

  // Disconnect any existing observer
  if (gridObserver) {
    gridObserver.disconnect();
    gridObserver = null;
  }

  // Recycle existing media elements
  const existingMedia = grid.querySelectorAll('video, audio');
  mediaPool.recycleElements(existingMedia);

  // Clear the grid DOM
  grid.innerHTML = '';
}

/**
 * Phase 2: Structure
 * Setup CSS grid layout and calculate visible files
 */
function prepareGridStructure(grid) {
  const visibleCount = Math.min(
    state.totalCells,
    Math.max(0, state.allVideos.length - state.startIndex)
  );

  const cols = Math.min(visibleCount, state.selectedColumns);
  const rows = Math.ceil(visibleCount / cols);

  // Configure grid CSS
  grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;

  const visibleFiles = state.getVisibleFiles();

  // Clear lastFullscreen if not visible
  if (state.lastFullscreen.file && !state.isFileVisible(state.lastFullscreen.file)) {
    state.lastFullscreen = { file: null, time: 0 };
  }

  return visibleFiles;
}

/**
 * Phase 3: Populate
 * Create media containers without loading media yet
 * Uses lazy loading pattern via IntersectionObserver
 */
function populateGridContainers(grid, visibleFiles) {
  const fragment = document.createDocumentFragment();

  visibleFiles.forEach((file, index) => {
    const container = createMediaContainer(file, index);
    fragment.appendChild(container);
  });

  grid.appendChild(fragment);
}

/**
 * Phase 4: Metadata
 * Fetch file metadata in batch for visible items
 * Returns a promise that resolves when metadata is processed
 */
function fetchMetadataBatch(grid, visibleFiles) {
  // Skip if no visible files
  if (!visibleFiles || visibleFiles.length === 0) {
    return Promise.resolve({});
  }
  
  // Use webToFsPathMap to get base64-encoded filesystem paths for API
  // Filter out any undefined/null paths
  const fsPaths = visibleFiles.map(webPath => state.webToFsPathMap[webPath])
                              .filter(path => path != null);
  
  // Skip API call if no valid filesystem paths
  if (fsPaths.length === 0) {
    return Promise.resolve({});
  }

  return fetch('api.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'metadata_batch',
      files: fsPaths
    })
  })
  .then(r => {
    if (!r.ok) {
    }
    return r.json();
  })
  .then(metas => {
    
    const children = grid.children;
    for (let i = 0; i < children.length; i++) {
      const container = children[i];
      const file = visibleFiles[i];
      const fsPath = fsPaths[i];
      const meta = metas[fsPath] || {};

      state.setFileMetadata(file, meta);

      if (meta.optimizationStatus) {
        state.setOptimizationStatus(file, meta.optimizationStatus);
      }

      const overlay = container.querySelector('.overlay');
      if (overlay) {
        const filenameElem = overlay.querySelector('.overlay-title');
        const metaElem = overlay.querySelector('.overlay-meta');

        if (filenameElem) {
          filenameElem.textContent = meta.file ? decodeBase64UTF8(meta.file) : decodeURIComponent(file.split('/').pop());
        }

        if (metaElem) {
          metaElem.dataset.filePath = file;
          const parts = buildMetadataParts(meta, file);
          metaElem.innerHTML = parts.join(' • ');
        }
      }

      const ext = file.split('.').pop().toLowerCase();
      const isTextFile = ['txt', 'md', 'log', 'json', 'xml', 'csv', 'yaml', 'yml', 'conf', 'cfg', 'ini', 'nfo', 'sfv'].includes(ext);
      if (!isTextFile && state.hasUnsupportedCodec(file)) {
        transformToUnsupportedVideo(container, file);
      }
    }
    
    // Update optimization status display after all metadata is stored
    updateOptimizationDisplay();
  })
  .catch((err) => {
    // Fallback: show filenames only
  });
}

/**
 * Phase 5: Media Loading
 * Start with prioritized loading using IntersectionObserver
 * Priority: 1. Recent fullscreen video, 2. First cell, 3. Others lazy loaded
 * Now runs AFTER metadata is fetched to skip unsupported videos
 */
function startPrioritizedLoading(grid, visibleFiles) {
  // Find the priority media element (recent fullscreen or first)
  // Skip unsupported videos (they won't have data-src after transformation)
  const mediaElements = Array.from(grid.querySelectorAll('audio[data-src], video[data-src]'));
  let priorityElement = null;

  // Priority 1: Recent fullscreen video
  if (state.lastFullscreen.file && state.lastFullscreen.time > 0) {
    priorityElement = mediaElements.find(m => m.dataset.file === state.lastFullscreen.file);
  }

  // Priority 2: First media element
  if (!priorityElement && mediaElements.length > 0) {
    priorityElement = mediaElements[0];
  }

  // Immediately load priority element
  if (priorityElement) {
    loadMediaElement(priorityElement, true);
  }

  // Setup lazy loading for remaining elements
  const elementsToLazyLoad = mediaElements.filter(m => m !== priorityElement);

  if (elementsToLazyLoad.length > 0) {
    setupLazyLoading(elementsToLazyLoad);
  }

  // Also lazy load text files
  const textWrappers = Array.from(grid.querySelectorAll('.text-file-wrapper:not([data-loaded])'));
  if (textWrappers.length > 0) {
    setupTextLazyLoading(textWrappers);
  }

  // Process queues with reduced concurrency for large grids
  const gridSize = visibleFiles.length;
  const maxConcurrent = gridSize > 6 ? 3 : 6; // Reduce for large grids
  mediaQueue.setMaxConcurrent(maxConcurrent);
  mediaQueue.processAudioQueue();
  mediaQueue.processVideoQueue();
}

/**
 * Load a specific media element
 */
function loadMediaElement(element, isPriority = false) {
  if (!element.dataset.src) return;

  const file = element.dataset.src;

  fetch(file, { method: 'HEAD' })
    .then(response => {
      // Media needs a login session: if it expired while the page was open, sign in again
      if (response.status === 401) {
        window.location.href = '/login';
        return;
      }
      if (!response.ok) {
        element.dataset.error = 'true';
        return;
      }
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/html') || contentType.includes('application/octet-stream')) {
        element.dataset.error = 'true';
        return;
      }
      element.src = file;
      delete element.dataset.src;
      element.load();
    })
    .catch(() => {
      element.dataset.error = 'true';
    });

  if (element.tagName === 'VIDEO') {
    const onLoaded = () => {
      if (isPriority && state.lastFullscreen.file === element.dataset.file && state.lastFullscreen.time) {
        element.currentTime = state.lastFullscreen.time;
      }
      safePlay(element);
    };
    element.addEventListener('loadedmetadata', onLoaded, { once: true });
  }
}

/**
 * Unified IntersectionObserver callback that handles both videos and text files
 */
function handleIntersection(entries) {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      const element = entry.target;
      
      // Check if it's a text file wrapper
      if (element.classList.contains('text-file-wrapper')) {
        loadTextContent(element);
      } else {
        // It's a video/audio element
        loadMediaElement(element);
      }
      
      gridObserver.unobserve(element);
    }
  });
}

/**
 * Setup IntersectionObserver for lazy loading
 */
function setupLazyLoading(elements) {
  // Disconnect any existing observer
  if (gridObserver) {
    gridObserver.disconnect();
  }

  // Create unified observer
  gridObserver = new IntersectionObserver(handleIntersection, {
    root: null,
    rootMargin: `${LAZY_LOAD_OFFSET}px`,
    threshold: 0.1
  });

  // Observe all elements
  elements.forEach(el => gridObserver.observe(el));
}

/**
 * Setup IntersectionObserver for lazy loading text files
 */
function setupTextLazyLoading(textWrappers) {
  // Use existing observer or create new one
  if (!gridObserver) {
    gridObserver = new IntersectionObserver(handleIntersection, {
      root: null,
      rootMargin: `${LAZY_LOAD_OFFSET}px`,
      threshold: 0.1
    });
  }

  // Observe all text wrappers
  textWrappers.forEach(wrapper => gridObserver.observe(wrapper));
}

/**
 * Phase 6: UI Finalization
 * Sync mute state, enforce single unmuted rule, update counters
 */
function finalizeGridUI(grid) {
  // Resume recent fullscreen media if present
  if (state.lastFullscreen.file && state.lastFullscreen.time > 0) {
    const recentMedia = [...grid.querySelectorAll('audio, video')]
      .find(m => m.dataset.file === state.lastFullscreen.file);

    if (recentMedia && !recentMedia.src) {
      // Will be loaded by priority loading above
    } else if (recentMedia) {
      recentMedia.currentTime = state.lastFullscreen.time || 0;
      recentMedia.play().catch(() => {});
    }
  }

  enforceSingleUnmuted();
  syncMuteIcons();
  updateFileCount();
}

/**
 * Build metadata display parts
 */
function escapeAttr(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function buildMetadataParts(meta, file) {
  const parts = [];

  // Build clickable folder path links
  if (file) {
    const pathParts = file.split('/').filter(p => p);
    
    // Remove 'volumes' prefix if present
    if (pathParts[0] === 'volumes') pathParts.shift();
    
    // Remove filename (last part)
    pathParts.pop();
    
    // Build folder path as a single cohesive unit with > separators
    if (pathParts.length > 0) {
      let folderPathHtml = '';
      let runningPath = '';
      pathParts.forEach((segment, idx) => {
        runningPath = runningPath ? runningPath + '/' + segment : segment;
        if (idx > 0) folderPathHtml += ' > ';
        folderPathHtml += '<span class="folder-link" data-folder-path="' + escapeAttr(runningPath) + '">' + escapeAttr(segment) + '</span>';
      });
      parts.push(folderPathHtml);
    }
  }

  // Handle text file metadata
  if (meta.text) {
    if (meta.text.encoding) {
      parts.push(escapeAttr(meta.text.encoding.toUpperCase()));
    }
    if (meta.filesize) {
      parts.push((meta.filesize / 1024 / 1024).toFixed(2) + ' MB');
    }
    return parts;
  }

  if (meta.video?.width && meta.video?.height) {
    parts.push(`${meta.video.width}×${meta.video.height}`);
  }
  if (meta.duration) {
    let sec = Math.floor(meta.duration);
    const h = Math.floor(sec / 3600); sec %= 3600;
    const m = Math.floor(sec / 60); sec %= 60;
    parts.push(`${h ? h + 'h ' : ''}${m ? m + 'm ' : ''}${sec}s`);
  }
  if (meta.filesize) {
    parts.push((meta.filesize / 1024 / 1024).toFixed(2) + ' MB');
  }
  if (meta.video) {
    if (meta.video.codec) parts.push(escapeAttr(meta.video.codec));
    if (meta.video.fps) parts.push(`${meta.video.fps.toFixed(2)} FPS`);
  }
  if (meta.bitrate) {
    parts.push(Math.round(meta.bitrate / 1000) + ' kbps');
  }

  // Add optimization status icon
  if (meta.optimizationStatus) {
    if (meta.optimizationStatus.isOptimized) {
      parts.push(`<span class="optimization-icon optimized" title="Streaming optimized">${ico('bolt')}</span>`);
    } else {
      const issues = escapeAttr(meta.optimizationStatus.issues.join('; '));
      parts.push(`<span class="optimization-icon unoptimized" title="Not optimized: ${issues}">${ico('wrench')}</span>`);
    }
  }

  return parts;
}

// Event delegation for folder clicks
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('grid')?.addEventListener('click', (e) => {
    const folderLink = e.target.closest('.folder-link');
    if (folderLink && folderLink.dataset.folderPath) {
      e.preventDefault();
      e.stopPropagation();
      
      const folderPath = folderLink.dataset.folderPath;
      if (folderPath) {
        navigateToFolder(folderPath);
      }
    }
  });
});

/**
 * Go up one folder level from the current path. Returns false at the root.
 */
export function navigateToParentFolder() {
  const segments = (state.currentPath || '').split('/').filter(p => p);
  if (segments.length === 0) return false;

  segments.pop();
  navigateToFolder(segments.join('/'));
  return true;
}

/**
 * Browse to the folder that contains the given file (web path).
 * Returns false when there is no parent folder to navigate to.
 */
export function navigateToFileFolder(file) {
  const pathParts = (file || '').split('/').filter(p => p);
  if (pathParts[0] === 'volumes') pathParts.shift();
  pathParts.pop();

  if (pathParts.length === 0) return false;

  navigateToFolder(pathParts.join('/'));
  return true;
}

function navigateToFolder(folderPath) {
  const pathSegments = folderPath.split('/').filter(p => p);
  const params = new URLSearchParams();

  pathSegments.forEach(segment => {
    params.append('path[]', segment);
  });

  const currentParams = new URLSearchParams(window.location.search);
  if (currentParams.has('columns')) params.set('columns', currentParams.get('columns'));
  if (currentParams.has('rows')) params.set('rows', currentParams.get('rows'));
  if (currentParams.has('muted')) params.set('muted', currentParams.get('muted'));

  params.set('t', Date.now().toString());
  window.location.href = `/?${params.toString()}`;
}

export function nextGrid() {
  // Clear any delete selections before navigating
  clearDeleteSelections();

  state.startIndex = (state.startIndex + state.totalCells) % state.allVideos.length;
  renderGrid();
}

export function prevGrid() {
  // Clear any delete selections before navigating
  clearDeleteSelections();

  state.startIndex = (state.startIndex - state.totalCells + state.allVideos.length) % state.allVideos.length;
  renderGrid();
}

function clearDeleteSelections() {
  // Use the centralized clear function from ui.js
  clearAllSelections();
}

// If autoplay-with-sound was blocked (safePlay fell back to muted), the first
// real user gesture is allowed to restore sound on the intended tile.
document.addEventListener('pointerdown', () => {
  if (!state.muted) enforceSingleUnmuted();
}, { once: true, capture: true });

function enforceSingleUnmuted() {
  const media = Array.from(document.querySelectorAll('#grid video, #grid audio'));
  if (!media.length) return;

  let target = null;
  if (!state.muted) {
    if (state.lastFullscreen.file) {
      target = media.find(m => m.dataset.file === state.lastFullscreen.file);
    }
    if (!target) target = media[0];
  }

  media.forEach(m => m.muted = true);
  if (target) {
    target.muted = false;
    target.play().catch(() => {});
  }
}

export function updateFileCount() {
  const countElem = document.getElementById('file-count');
  if (!countElem) return;

  if (state.optimizationFilter) {
    countElem.innerText = `Needs optimization: ${state.startIndex + 1} / ${state.allVideos.length} (of ${state.originalVideos.length})`;
  } else if (state.favoritesFilter) {
    countElem.innerText = `Favorites: ${state.startIndex + 1} / ${state.allVideos.length} (of ${state.originalVideos.length})`;
  } else if (state.unauditedFilter) {
    countElem.innerText = `Unaudited: ${state.startIndex + 1} / ${state.allVideos.length} (of ${state.originalVideos.length})`;
  } else if (state.currentSearch) {
    countElem.innerText = `Filtered: ${state.startIndex + 1} / ${state.allVideos.length} (of ${state.originalVideos.length})`;
  } else {
    countElem.innerText = `${state.startIndex + 1} / ${state.allVideos.length}`;
  }
}

/**
 * Update the optimization status display in the menu bar
 * Called after metadata is fetched
 */
export function updateOptimizationDisplay() {
  const stats = state.getOptimizationStats();
  const optimizationText = document.getElementById('optimization-status-text');
  const optimizationContainer = document.getElementById('optimization-text');
  
  if (!optimizationText || !optimizationContainer) return;
  
  
  optimizationContainer.classList.remove('opt-scanning', 'opt-ok', 'opt-warn');

  if (stats.unoptimized === 0 && stats.optimized === 0) {
    optimizationText.innerHTML = ico('hourglass') + ' Scanning...';
    optimizationText.title = 'Checking optimization status...';
    optimizationContainer.classList.add('opt-scanning');
  } else if (stats.unoptimized === 0) {
    optimizationText.innerHTML = ico('bolt') + ' All optimized';
    optimizationText.title = 'All videos are streaming optimized';
    optimizationContainer.classList.add('opt-ok');
  } else {
    optimizationText.innerHTML = `${ico('wrench')} ${Number(stats.unoptimized)} need optimization`;
    optimizationText.title = 'Click to filter unoptimized files';
    optimizationContainer.classList.add('opt-warn');
  }
}
