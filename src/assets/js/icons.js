// icons.js - SVG icon helper. Icons live in one inline sprite (assets/img/icons.svg),
// included at the top of index.php, so PHP and JS share a single definition.
export function ico(name) {
  return `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}
