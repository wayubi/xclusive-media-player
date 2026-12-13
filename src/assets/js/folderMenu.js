// folderMenu.js - replaces the native folder <select> with a themed menu that can show icons.
// The <select> stays in the DOM (it still submits the form), so this is progressive enhancement.
import { ico } from './icons.js';

const STATE_ICON = {
  ok: 'check-circle',
  opt: 'wrench',
  partial: 'half',
  new: 'new',
  empty: 'folder',
  none: 'folder',
};
const STATE_LABEL = {
  ok: 'All audited',
  opt: 'Needs optimization',
  partial: 'Partly audited',
  new: 'New, not audited',
  empty: 'Empty',
  none: '',
};

function parse(opt) {
  const text = opt.textContent.replace(/\s+/g, ' ').trim();
  const m = text.match(/^(.*?)\s*\((\d+)\)\s*[▾]?$/);
  return { name: m ? m[1] : text.replace(/\s*▾$/, ''), count: m ? m[2] : '' };
}

export function initFolderMenu() {
  const select = document.getElementById('folder-select');
  if (!select || select.dataset.enhanced) return;
  select.dataset.enhanced = '1';

  const wrap = document.createElement('div');
  wrap.className = 'fm';
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'fm-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  wrap.appendChild(trigger);
  select.classList.add('fm-native');
  select.parentNode.insertBefore(wrap, select);

  let panel = null;
  let items = [];
  let active = -1;

  function renderTrigger() {
    const cur = select.querySelector('option[value=""]');
    const { name, count } = cur ? parse(cur) : { name: '', count: '' };
    const isHome = cur && cur.dataset.home === '1';
    trigger.innerHTML = `${ico(isHome ? 'home' : 'folder')}<span class="fm-name"></span><span class="fm-count"></span>${ico('chevron')}`;
    trigger.querySelector('.fm-name').textContent = name;
    trigger.querySelector('.fm-count').textContent = count;
  }
  renderTrigger();
  // ui.js rewrites the current option's count after a delete
  new MutationObserver(renderTrigger).observe(select, { childList: true, characterData: true, subtree: true });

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
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function onKey(e) {
    if (!panel) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); trigger.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (items[active]) choose(items[active].dataset.value);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const f = panel.querySelector('.fm-filter');
      if (f && document.activeElement !== f) f.focus();
    }
    // Keep menu keystrokes from reaching the app's hotkeys (c, m, f, digits...)
    e.stopPropagation();
  }

  function open() {
    close();
    const opts = Array.from(select.options).filter(o => o.dataset.kind !== 'current');
    panel = document.createElement('div');
    panel.className = 'fm-panel';
    panel.setAttribute('role', 'listbox');

    const folders = opts.filter(o => o.dataset.kind === 'folder');
    if (folders.length > 8) {
      const f = document.createElement('div');
      f.className = 'fm-search';
      f.innerHTML = `${ico('search-i')}<input class="fm-filter" type="text" placeholder="Filter folders" spellcheck="false" autocomplete="off">`;
      panel.appendChild(f);
      f.querySelector('input').addEventListener('input', (e) => {
        const q = e.target.value.trim().toLowerCase();
        items = [];
        panel.querySelectorAll('.fm-item').forEach(el => {
          const hit = !q || el.dataset.name.toLowerCase().includes(q);
          el.hidden = !hit;
          if (hit) items.push(el);
        });
        setActive(0);
      });
    }

    const list = document.createElement('div');
    list.className = 'fm-list';
    panel.appendChild(list);

    let sepDone = false;
    opts.forEach(o => {
      if (o.dataset.kind === 'sep') {
        const hr = document.createElement('div');
        hr.className = 'fm-sep';
        list.appendChild(hr);
        return;
      }
      const { name, count } = parse(o);
      const kind = o.dataset.kind;
      const state = o.dataset.state || '';
      const el = document.createElement('div');
      el.className = 'fm-item';
      el.dataset.value = o.value;
      el.dataset.name = name;
      if (kind !== 'folder') el.classList.add('fm-up');
      if (state) el.dataset.state = state;
      el.setAttribute('role', 'option');
      const iconName = kind === 'home' ? 'home' : kind === 'parent' ? 'folder' : STATE_ICON[state] || 'folder';
      el.innerHTML = `${ico(iconName)}<span class="fm-name"></span><span class="fm-count"></span>`;
      el.querySelector('.fm-name').textContent = name;
      el.querySelector('.fm-count').textContent = count;
      if (STATE_LABEL[state]) el.title = STATE_LABEL[state];
      el.addEventListener('click', () => choose(o.value));
      el.addEventListener('mousemove', () => { const i = items.indexOf(el); if (i !== -1 && i !== active) setActive(i); });
      list.appendChild(el);
    });
    items = Array.from(list.querySelectorAll('.fm-item'));

    document.body.appendChild(panel);
    const r = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const width = Math.min(Math.max(r.width, 280), vw - 16);
    panel.style.minWidth = width + 'px';
    panel.style.left = Math.max(8, Math.min(r.left, vw - width - 8)) + 'px';
    panel.style.top = (r.bottom + 6) + 'px';
    panel.style.maxHeight = Math.max(160, window.innerHeight - r.bottom - 20) + 'px';

    trigger.setAttribute('aria-expanded', 'true');
    document.addEventListener('mousedown', onOutside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', close);
    const f = panel.querySelector('.fm-filter');
    if (f && !window.matchMedia('(pointer: coarse)').matches) f.focus();
    setActive(0);
  }

  trigger.addEventListener('click', () => (panel ? close() : open()));
}
