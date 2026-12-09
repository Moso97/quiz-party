// Cartoon monster avatars, drawn as SVG from 5 small numbers.
// a = { c: colour 0-11, s: body 0-3, e: eyes 0-4, m: mouth 0-3, h: head-top 0-5 }
(function () {
  const COLORS = ['#ff5d73', '#ff9f1c', '#ffd23f', '#3ddc97', '#2ec4b6', '#4cc9f0', '#4361ee', '#9b5de5', '#f15bb5', '#8ac926', '#ff7b54', '#00bbf9'];
  const RANGES = { c: 12, s: 4, e: 5, m: 4, h: 6 };
  const INK = '#1b1640';

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const f = v => Math.max(0, Math.min(255, Math.round(v * (1 + amt))));
    return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(f).map(v => v.toString(16).padStart(2, '0')).join('');
  }

  function body(s, fill) {
    switch (s) {
      case 1: return `<rect x="17" y="24" width="66" height="68" rx="24" fill="${fill}"/>`;
      case 2: return `<path d="M18 92V50a32 32 0 0 1 64 0v42l-10.7-8-10.6 8-10.7-8-10.7 8-10.6-8z" fill="${fill}"/>`;
      case 3: return `<ellipse cx="50" cy="66" rx="36" ry="27" fill="${fill}"/><circle cx="50" cy="44" r="25" fill="${fill}"/>`;
      default: return `<circle cx="50" cy="57" r="36" fill="${fill}"/>`;
    }
  }

  function top(h, fill, dark) {
    switch (h) {
      case 1: return `<path d="M28 30 33 8 43 26z" fill="#fff4d6" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M72 30 67 8 57 26z" fill="#fff4d6" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>`;
      case 2: return `<path d="M50 24V8" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="8" r="6" fill="#ffd23f" stroke="${INK}" stroke-width="2.5"/>`;
      case 3: return `<circle cx="24" cy="28" r="12" fill="${fill}"/><circle cx="76" cy="28" r="12" fill="${fill}"/><circle cx="24" cy="28" r="6" fill="${dark}"/><circle cx="76" cy="28" r="6" fill="${dark}"/>`;
      case 4: return `<path d="M50 24c0-8 2-13 6-16" stroke="#2d6a4f" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M55 10c6-6 16-6 20-2-5 6-14 7-20 2z" fill="#52b788" stroke="#2d6a4f" stroke-width="2"/>`;
      case 5: return `<path d="M36 26 50 0 64 26z" fill="#f15bb5" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="50" cy="2" r="4" fill="#ffd23f" stroke="${INK}" stroke-width="2"/><path d="M42 18h16" stroke="#fff" stroke-width="3"/>`;
      default: return '';
    }
  }

  function eye(x, y, r) {
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${INK}" stroke-width="2.5"/><circle cx="${x + r * 0.2}" cy="${y + r * 0.15}" r="${r * 0.5}" fill="${INK}"/><circle cx="${x + r * 0.4}" cy="${y - r * 0.15}" r="${r * 0.18}" fill="#fff"/>`;
  }

  function eyes(e, y) {
    switch (e) {
      case 1: return eye(50, y, 13);
      case 2: return `<path d="M30 ${y + 3}q7-9 14 0M56 ${y + 3}q7-9 14 0" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
      case 3: return eye(34, y + 2, 7.5) + eye(50, y - 6, 7.5) + eye(66, y + 2, 7.5);
      case 4: return `<rect x="24" y="${y - 9}" width="52" height="16" rx="8" fill="${INK}"/><rect x="30" y="${y - 6}" width="12" height="4" rx="2" fill="#4cc9f0"/><rect x="58" y="${y - 6}" width="12" height="4" rx="2" fill="#4cc9f0"/>`;
      default: return eye(37, y, 9) + eye(63, y, 9);
    }
  }

  function mouth(m, y) {
    switch (m) {
      case 1: return `<path d="M38 ${y}h24a12 12 0 0 1-24 0z" fill="${INK}"/><path d="M43 ${y + 7}a7 4 0 0 1 14 0" fill="#ff5d73"/>`;
      case 2: return `<path d="M38 ${y}q12 10 24 0" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M50 ${y + 4}q0 10 6 9q4-1 2-10" fill="#ff5d73" stroke="${INK}" stroke-width="2"/>`;
      case 3: return `<path d="M36 ${y}q14 12 28 0" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M41 ${y + 3}l3 6 3-4.5zM59 ${y + 3}l-3 6-3-4.5z" fill="#fff" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`;
      default: return `<path d="M38 ${y}q12 11 24 0" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
    }
  }

  function svg(a) {
    a = a || {};
    const c = COLORS[a.c % 12] || COLORS[0];
    const dark = shade(c, -0.25);
    const s = a.s | 0;
    const ey = s === 3 ? 42 : 50;
    const my = s === 3 ? 62 : 68;
    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<ellipse cx="50" cy="95" rx="30" ry="4" fill="rgba(0,0,0,.18)"/>
${top(a.h | 0, c, dark)}
${body(s, dark)}
<g transform="translate(-2 -3)">${body(s, c)}</g>
<ellipse cx="36" cy="34" rx="10" ry="5" fill="#fff" opacity=".35" transform="rotate(-25 36 34)"/>
${eyes(a.e | 0, ey)}
<circle cx="26" cy="${my - 4}" r="5" fill="#ff8fab" opacity=".7"/><circle cx="74" cy="${my - 4}" r="5" fill="#ff8fab" opacity=".7"/>
${mouth(a.m | 0, my)}
</svg>`;
  }

  function random() {
    const a = {};
    for (const [k, n] of Object.entries(RANGES)) a[k] = Math.floor(Math.random() * n);
    return a;
  }

  window.Avatar = { svg, random };
})();

// Escape text from other people before it joins HTML.
window.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// Answer tile shapes (triangle, diamond, circle, square) + colours
window.SHAPES = [
  '<svg viewBox="0 0 24 24"><path d="M12 3 22 20H2z" fill="currentColor"/></svg>',
  '<svg viewBox="0 0 24 24"><path d="M12 2 22 12 12 22 2 12z" fill="currentColor"/></svg>',
  '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor"/></svg>',
  '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" fill="currentColor"/></svg>',
];
