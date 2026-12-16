// pathComplete.js - folder list and Tab completion for the "/" path box
let input = null;
let go = null;
let list = null;
let items = [];
let index = 0;
let moved = false;
let token = 0;
const cache = new Map();

function split(value) {
  const cut = value.lastIndexOf('/') + 1;
  return { dir: value.slice(0, cut), partial: value.slice(cut) };
}

function foldersIn(dir) {
  if (!cache.has(dir)) {
    const request = fetch('/api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'list_folders', dir })
    }).then(r => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(d => d.folders || []);
    request.catch(() => cache.delete(dir));
    cache.set(dir, request);
  }
  return cache.get(dir);
}

export function closePathComplete() {
  token++;
  items = [];
  if (list) list.hidden = true;
}

export async function openPathComplete() {
  if (!input) return [];
  const mine = ++token;
  const { dir, partial } = split(input.value);
  let folders;
  try { folders = await foldersIn(dir); } catch { folders = []; }
  if (mine !== token) return null;
  const q = partial.toLowerCase();
  items = folders.filter(f => f.toLowerCase().startsWith(q));
  // a typed partial pre-selects its best match; a bare folder listing selects nothing yet
  index = partial && items.length ? 0 : -1;
  moved = false;
  render();
  return items;
}

function render() {
  list.replaceChildren(...items.map((name, i) => {
    const el = document.createElement('div');
    el.className = 'path-item';
    el.setAttribute('role', 'option');
    el.textContent = name + '/';
    // pointerdown would blur the input (and drop the phone keyboard)
    el.addEventListener('pointerdown', e => e.preventDefault());
    el.addEventListener('click', () => fill(i));
    return el;
  }));
  list.hidden = items.length === 0;
  highlight();
}

function highlight() {
  [...list.children].forEach((el, i) => el.classList.toggle('on', i === index));
  list.children[index]?.scrollIntoView({ block: 'nearest' });
}

function fill(i) {
  input.value = split(input.value).dir + items[i] + '/';
  input.focus();
  input.scrollLeft = input.scrollWidth;
  closePathComplete();
  openPathComplete();
}

function commonPrefix(names) {
  let p = names[0];
  for (const n of names) {
    while (!n.toLowerCase().startsWith(p.toLowerCase())) p = p.slice(0, -1);
  }
  return p;
}

async function onKey(e) {
  if (e.isComposing) return;
  const open = !list.hidden && items.length > 0;

  if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    if (!open && !(await openPathComplete())?.length) return;
    const { dir, partial } = split(input.value);
    if (!moved && partial && items.length > 1) {
      const p = commonPrefix(items);
      if (p.length > partial.length) {
        input.value = dir + p;
        openPathComplete();
        return;
      }
    }
    if (index < 0 && items.length > 1) {
      index = 0;
      moved = true;
      highlight();
      return;
    }
    fill(Math.max(index, 0));
  } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && open) {
    e.preventDefault();
    const step = e.key === 'ArrowDown' ? 1 : -1;
    index = index < 0 ? (step === 1 ? 0 : items.length - 1) : (index + step + items.length) % items.length;
    moved = true;
    highlight();
  } else if (e.key === 'Enter' && open && index >= 0) {
    e.preventDefault();
    go(split(input.value).dir + items[index]);
  } else if (e.key === 'Escape' && open) {
    e.preventDefault();
    e.stopPropagation();
    closePathComplete();
  }
}

export function setupPathComplete(el, onGo) {
  if (!el) return;
  input = el;
  go = onGo;
  list = document.createElement('div');
  list.className = 'path-list';
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  input.parentElement.appendChild(list);
  input.addEventListener('input', () => {
    closePathComplete();
    openPathComplete();
  });
  input.addEventListener('keydown', onKey);
}
