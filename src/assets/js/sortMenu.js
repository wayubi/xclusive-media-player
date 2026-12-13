// sortMenu.js - replaces the native sort <select> with a themed menu (same look as the folder menu):
// one row per option with a field icon and a direction arrow. The <select> stays in the DOM and submits the form.
import { ico } from './icons.js';

const FIELDS = {
  modified: { label: 'Date', icon: 'clock' },
  name: { label: 'Name', icon: 'name' },
  duration: { label: 'Length', icon: 'timer' },
  filesize: { label: 'File size', icon: 'box' },
  resolution: { label: 'Resolution', icon: 'monitor' },
  bitrate: { label: 'Bitrate', icon: 'signal' },
  fps: { label: 'Frame rate', icon: 'film' },
};

export function initSortMenu() {
  const select = document.querySelector('#options-form select[name="sort"]');
  if (!select || select.dataset.enhanced) return;
  select.dataset.enhanced = '1';

  // Group the options by field, keeping their order
  const groups = [];
  Array.from(select.options).forEach(o => {
    const i = o.value.lastIndexOf('_');
    if (i < 1) return;
    const field = o.value.slice(0, i);
    let g = groups.find(x => x.field === field);
    if (!g) { g = { field, opts: [] }; groups.push(g); }
    g.opts.push(o);
  });
  if (!groups.length) return;

  const wrap = document.createElement('div');
  wrap.className = 'sm';
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'sm-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.title = 'Sort order';
  wrap.appendChild(trigger);
  select.classList.add('sm-native');
  select.parentNode.insertBefore(wrap, select);

  function currentOption() { return select.options[select.selectedIndex]; }
  function renderTrigger() {
    const cur = currentOption();
    const field = cur ? cur.value.slice(0, cur.value.lastIndexOf('_')) : 'modified';
    const meta = FIELDS[field] || FIELDS.modified;
    trigger.innerHTML = `${ico(meta.icon)}<span class="sm-label"></span>${ico('chevron')}`;
    trigger.querySelector('.sm-label').textContent = cur ? cur.textContent.trim() : '';
  }
  renderTrigger();

  let panel = null;
  let items = [];
  let active = -1;

  function close() {
    if (!panel) return;
    panel.remove();
    panel = null;
    items = [];
    active = -1;
    trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', close);
  }
  function onOutside(e) {
    if (panel && !panel.contains(e.target) && !trigger.contains(e.target)) close();
  }
  function setActive(i) {
    if (!items.length) return;
    active = (i + items.length) % items.length;
    items.forEach((el, n) => el.classList.toggle('active', n === active));
    items[active].scrollIntoView({ block: 'nearest' });
  }
  function choose(value) {
    close();
    if (select.value === value) return;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function onKey(e) {
    if (!panel) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); trigger.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (items[active]) choose(items[active].dataset.value); }
    e.stopPropagation();
  }

  function open() {
    close();
    panel = document.createElement('div');
    panel.className = 'fm-panel sm-panel';
    panel.setAttribute('role', 'listbox');
    const list = document.createElement('div');
    list.className = 'fm-list';
    panel.appendChild(list);
    const cur = currentOption();
    groups.forEach((g, gi) => {
      const meta = FIELDS[g.field] || { label: g.field, icon: 'sort' };
      if (gi > 0) {
        const hr = document.createElement('div');
        hr.className = 'fm-sep';
        list.appendChild(hr);
      }
      g.opts.forEach(o => {
        const asc = o.value.endsWith('_asc');
        const el = document.createElement('div');
        el.className = 'fm-item sm-item';
        if (o === cur) el.classList.add('current');
        el.dataset.value = o.value;
        el.setAttribute('role', 'option');
        el.innerHTML = `${ico(meta.icon)}<span class="fm-name"></span><span class="fm-count sm-field"></span>${ico(asc ? 'arrow-up' : 'arrow-down')}`;
        el.querySelector('.fm-name').textContent = o.textContent.trim();
        el.querySelector('.sm-field').textContent = meta.label;
        el.addEventListener('click', () => choose(o.value));
        el.addEventListener('mousemove', () => { const i = items.indexOf(el); if (i !== -1 && i !== active) setActive(i); });
        list.appendChild(el);
      });
    });
    items = Array.from(list.querySelectorAll('.fm-item'));
    document.body.appendChild(panel);
    const r = trigger.getBoundingClientRect();
    const w = Math.max(330, panel.offsetWidth);
    panel.style.minWidth = w + 'px';
    panel.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    panel.style.top = (r.bottom + 6) + 'px';
    panel.style.maxHeight = Math.max(160, window.innerHeight - r.bottom - 20) + 'px';
    trigger.setAttribute('aria-expanded', 'true');
    document.addEventListener('mousedown', onOutside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', close);
    setActive(Math.max(0, items.findIndex(el => el.classList.contains('current'))));
  }

  trigger.addEventListener('click', () => (panel ? close() : open()));
}
