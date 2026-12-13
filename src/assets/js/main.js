// main.js - Entry point and initialization
import { ico } from './icons.js';
import { state } from './state.js';
import { renderGrid } from './grid.js';
import { setupEventListeners } from './events.js';
import { setVhUnit } from './utils.js';
import { initTerminal } from './terminal.js';
import { initFolderMenu } from './folderMenu.js';
import { initGridPicker } from './gridPicker.js';
import { initSortMenu } from './sortMenu.js';

// Bootstrap from PHP — deferred after paint
document.addEventListener('DOMContentLoaded', () => {
  requestAnimationFrame(() => {
    const cfg = window.APP;
    state.init(cfg);
    state.applyPrefs();

    // Keep the server-rendered mute controls in sync with the stored preference
    const muteBtn = document.getElementById('mute-button');
    if (muteBtn) muteBtn.innerHTML = state.muted ? ico('mute') : ico('sound');
    const mutedInput = document.querySelector('input[name="muted"]');
    if (mutedInput) mutedInput.value = state.muted ? 'true' : 'false';

    setVhUnit();
    setupEventListeners();
    initFolderMenu();
    initGridPicker();
    initSortMenu();
    renderGrid();

    if (state.permissions.includes('terminal')) {
      initTerminal();
    }

    if (state.permissions.includes('favorites')) {
      import('./favorites.js').then(module => {
        module.updateFavoritesDisplay();
        module.setupFavoritesFilter();
      });
    }

    import('./filter.js').then(module => {
      module.setupOptimizationFilter();
    });
  });
});

window.addEventListener('resize', setVhUnit);
window.addEventListener('orientationchange', setVhUnit);