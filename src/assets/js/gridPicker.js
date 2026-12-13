// gridPicker.js - one control for the whole grid layout. Hover a cell to preview columns x rows,
// click to apply. The native columns/rows selects stay in the DOM and still submit the form.
import { ico } from './icons.js';

const MAX = 6;

export function initGridPicker() {
  const colSel = document.querySelector('#options-form select[name="columns"]');
  const rowSel = document.querySelector('#options-form select[name="rows"]');
  if (!colSel || !rowSel || colSel.dataset.enhanced) return;
  colSel.dataset.enhanced = rowSel.dataset.enhanced = '1';

  const wrap = document.createElement('div');
  wrap.className = 'gp';
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'gp-trigger';
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.title = 'Grid layout';
  wrap.appendChild(trigger);
  colSel.classList.add('gp-native');
  rowSel.classList.add('gp-native');
  colSel.parentNode.insertBefore(wrap, colSel);

  const curC = () => parseInt(colSel.value, 10) || 1;
  const curR = () => parseInt(rowSel.value, 10) || 1;
  trigger.innerHTML = `${ico('grid')}<span class="gp-label">${curC()}×${curR()}</span>${ico('chevron')}`;

  let panel = null;
  let hoverC = 0;
  let hoverR = 0;

  function close() {
    if (!panel) return;
    panel.remove();
    panel = null;
    trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', close);
  }
  function onOutside(e) {
    if (panel && !panel.contains(e.target) && !trigger.contains(e.target)) close();
  }

  function paint(c, r) {
    hoverC = c;
    hoverR = r;
    panel.querySelectorAll('.gp-cell').forEach(el => {
      const ec = +el.dataset.c;
      const er = +el.dataset.r;
      el.classList.toggle('on', ec <= c && er <= r);
      el.classList.toggle('cur', ec <= curC() && er <= curR());
    });
    const read = panel.querySelector('.gp-read');
    read.innerHTML = `<b>${c} × ${r}</b> ${c * r} ${c * r === 1 ? 'tile' : 'tiles'}`;
  }

  function apply(c, r) {
    close();
    if (c === curC() && r === curR()) return;
    colSel.value = String(c);
    rowSel.value = String(r);
    colSel.form.submit();
  }

  function onKey(e) {
    if (!panel) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); trigger.focus(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); paint(Math.min(MAX, hoverC + 1), hoverR); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); paint(Math.max(1, hoverC - 1), hoverR); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); paint(hoverC, Math.min(MAX, hoverR + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); paint(hoverC, Math.max(1, hoverR - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); apply(hoverC, hoverR); }
    else if (/^[1-6]$/.test(e.key)) { e.preventDefault(); paint(+e.key, hoverR); }
    // keep these keys away from the app's own hotkeys
    e.stopPropagation();
  }

  function open() {
    close();
    panel = document.createElement('div');
    panel.className = 'gp-panel';
    panel.setAttribute('role', 'dialog');
    const grid = document.createElement('div');
    grid.className = 'gp-grid';
    for (let r = 1; r <= MAX; r++) {
      for (let c = 1; c <= MAX; c++) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'gp-cell';
        cell.dataset.c = c;
        cell.dataset.r = r;
        cell.setAttribute('aria-label', `${c} columns by ${r} rows`);
        cell.addEventListener('mouseenter', () => paint(c, r));
        cell.addEventListener('click', () => apply(c, r));
        grid.appendChild(cell);
      }
    }
    panel.appendChild(grid);
    const read = document.createElement('div');
    read.className = 'gp-read';
    panel.appendChild(read);
    const hint = document.createElement('div');
    hint.className = 'gp-hint';
    hint.textContent = 'columns × rows';
    panel.appendChild(hint);

    document.body.appendChild(panel);
    const rect = trigger.getBoundingClientRect();
    const w = panel.offsetWidth;
    panel.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - w - 8)) + 'px';
    panel.style.top = (rect.bottom + 6) + 'px';

    trigger.setAttribute('aria-expanded', 'true');
    document.addEventListener('mousedown', onOutside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', close);
    paint(curC(), curR());
  }

  trigger.addEventListener('click', () => (panel ? close() : open()));
}
