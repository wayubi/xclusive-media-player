// search.js - Search and filter functionality
import { state } from './state.js';
import { renderGrid } from './grid.js';
import { isTerminalActive } from './terminal.js';
import { setupPathComplete, openPathComplete, closePathComplete } from './pathComplete.js';

export function applySearch(term) {
  term = (term || '').trim().toLowerCase();
  
  if (!term) {
    state.setFilter(null);
    renderGrid();
    closeSearch();
    return;
  }

  // Filenames use _ . - as word breaks, so treat those like spaces on both sides,
  // then require every typed word to appear.
  const words = normalizeForSearch(term).split(' ').filter(Boolean);

  state.setFilter('search', {
    searchTerm: term,
    filterFn: file => {
      // file is like '/volumes/videos/movie.mp4'
      const haystack = normalizeForSearch(file.toLowerCase());
      return words.every(w => haystack.includes(w));
    }
  });
  
  renderGrid();
  closeSearch();
}

function normalizeForSearch(text) {
  return text.replace(/[\s._\-+]+/g, ' ');
}

export function showSearch() {
  const overlay = document.getElementById('search-overlay');
  const input = document.getElementById('search-input');
  if (!overlay || !input) return;
  
  overlay.classList.remove('hidden');
  input.value = state.currentSearch;
  input.focus();
  input.select();
}

export function showPathBrowser() {
  const overlay = document.getElementById('path-overlay');
  const input = document.getElementById('path-input');
  const pathDisplay = document.getElementById('path-display');
  if (!overlay || !input || !pathDisplay) return;
  
  const currentPath = state.currentPath || '/';
  pathDisplay.textContent = currentPath;
  input.value = currentPath.replace(/\/+$/, '') + '/';
  
  overlay.classList.remove('hidden');
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  openPathComplete();
}

export function closePathBrowser() {
  const overlay = document.getElementById('path-overlay');
  const input = document.getElementById('path-input');
  
  if (overlay) overlay.classList.add('hidden');
  if (input) input.blur();
  closePathComplete();
}

export function applyPath(path) {
  if (!path) {
    closePathBrowser();
    return;
  }
  
  let newPath = path.trim();
  if (!newPath.startsWith('/')) {
    newPath = '/' + newPath;
  }
  if (!newPath.endsWith('/')) {
    newPath += '/';
  }
  
  if (newPath === (state.currentPath || '/')) {
    closePathBrowser();
    return;
  }
  
  // Use URL object to preserve existing parameters
  const url = new URL(window.location.href);
  url.searchParams.delete('path[]');
  
  const cleanPath = newPath.replace('/volumes/', '').replace('/volumes', '');
  if (cleanPath) {
    const pathParts = cleanPath.split('/').filter(p => p);
    pathParts.forEach(part => {
      url.searchParams.append('path[]', part);
    });
  }
  
  // Cache buster to prevent browser caching
  url.searchParams.set('t', Date.now().toString());
  
  closePathBrowser();
  window.location.href = url.toString();
}

export function closeSearch() {
  const overlay = document.getElementById('search-overlay');
  const input = document.getElementById('search-input');
  
  if (overlay) overlay.classList.add('hidden');
  if (input) input.blur();
}

export function setupSearchListeners() {
  const overlay = document.getElementById('search-overlay');
  const input = document.getElementById('search-input');
  const clearBtn = document.getElementById('search-clear');
  const pathOverlay = document.getElementById('path-overlay');
  const pathInput = document.getElementById('path-input');

  if (!input || !overlay) return;

  clearBtn?.addEventListener('click', () => {
    input.value = '';
    applySearch('');
  });

  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applySearch(input.value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeSearch();
    }
  });

  setupPathComplete(pathInput, applyPath);

  pathInput?.addEventListener('keydown', e => {
    if (e.defaultPrevented) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      applyPath(pathInput.value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePathBrowser();
    }
  });

  document.getElementById('path-go')?.addEventListener('click', () => {
    const pathInput = document.getElementById('path-input');
    if (pathInput) applyPath(pathInput.value);
  });

  document.addEventListener('keydown', e => {
    // Don't process if terminal is active
    if (isTerminalActive()) return;
    
    if (document.activeElement.matches('input, textarea')) {
      if (e.key === 'Escape') {
        closeSearch();
        closePathBrowser();
      }
      return;
    }
    
    // "s" opens search
    if (e.key.toLowerCase() === 's') {
      e.preventDefault();
      showSearch();
    }
    // "/" opens path browser
    else if (e.key === '/') {
      e.preventDefault();
      showPathBrowser();
    } else if (e.key === 'Escape' && (!overlay.classList.contains('hidden') || !pathOverlay?.classList.contains('hidden'))) {
      closeSearch();
      closePathBrowser();
    }
  });
}