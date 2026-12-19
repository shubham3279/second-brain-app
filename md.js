// Markdown to DOM nodes. Builds elements directly, so note text can never run as HTML.
import { katex } from './vendor/editor.js';
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(x => x != null && x !== false));
  return e;
}
const INLINE = /(`+)(.+?)\1|\[\[([^\[\]]+)\]\]|\[([^\]]+)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)|\*\*(.+?)\*\*|~~(.+?)~~|\*([^\s*][^*]*?)\*|(?<![\w])_([^_]+)_(?![\w])|(https?:\/\/[^\s<>)]+)|(?<![\\$])\$(?![\s$])([^$\n]+?)(?<![\s\\])\$(?![\d$])|==(?=\S)([^=]+)==|(?<![^\s(])(#[\p{L}_][\p{L}\p{N}_\/-]*)|!\[\[([^\[\]]+)\]\]|!\[([^\]]*)\]\(([^()\s]+)\)/u;
const maths = (s, block) => { const e = h(block ? 'div' : 'span', { class: block ? 'cm-maths' : null }); katex.render(s, e, { displayMode: block, throwOnError: false }); return e; };
let tag = t => t, embed = null;
export function inline(s, wiki) {
  const out = [];
  for (let m; (m = s.match(INLINE));) {
    if (m.index) out.push(s.slice(0, m.index));
    const ext = (u, kids) => /^https?:\/\//i.test(u) ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, kids) : h('span', null, kids);
    if (m[2] != null) out.push(h('code', null, m[2]));
    else if (m[3]) out.push(wiki(m[3]));
    else if (m[4]) out.push(ext(m[5], inline(m[4], wiki)));
    else if (m[6]) out.push(h('strong', null, inline(m[6], wiki)));
    else if (m[7]) out.push(h('s', null, inline(m[7], wiki)));
    else if (m[8]) out.push(h('em', null, inline(m[8], wiki)));
    else if (m[9]) out.push(h('em', null, inline(m[9], wiki)));
    else if (m[10]) out.push(ext(m[10], [m[10]]));
    else if (m[11]) out.push(maths(m[11]));
    else if (m[12]) out.push(h('mark', null, inline(m[12], wiki)));
    else if (m[13]) out.push(tag(m[13]));
    else if (m[14]) { const [src, size] = m[14].split('|'); out.push(embed ? embed(src.trim(), size) : wiki(m[14])); }
    else { const [alt, size] = m[15].split('|'); out.push(embed ? embed(m[16], size, alt) : alt); }
    s = s.slice(m.index + m[0].length);
  }
  if (s) out.push(s);
  return out;
}
const LI = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const width = s => s.replace(/\t/g, '    ').length;
export function render(text, { wiki, toggle, tag: onTag, embed: onEmbed }) {
  tag = onTag || (t => t); embed = onEmbed || null;
  const L = text.split('\n'), root = h('div', { class: 'md' });
  let i = 0;
  if (L[0] === '---') { const e = L.indexOf('---', 1); if (e > 0) i = e + 1; }
  const list = min => {
    const first = L[i].match(LI), el = h(/\d/.test(first[2]) ? 'ol' : 'ul', /\d/.test(first[2]) ? { start: parseInt(first[2]) } : null), own = width(first[1]);
    while (i < L.length) {
      const m = L[i].match(LI);
      if (!m) { if (!L[i].trim() && L[i + 1]?.match(LI)) { i++; continue; } break; }
      const w = width(m[1]);
      if (w < own || w < min) break;
      const n = i, raw = L[i], t = m[3].match(/^\[([ xX])\]\s+(.*)$/), li = h('li', { class: t ? 'task' : null });
      const body = t ? h('div') : li;
      if (t) li.append(h('button', { class: 'tick' + (t[1] !== ' ' ? ' on' : ''), type: 'button', role: 'checkbox', 'aria-checked': String(t[1] !== ' '), 'aria-label': t[2], onclick: () => toggle(n, raw) }), body);
      body.append(...inline(t ? t[2] : m[3], wiki)); i++;
      while (i < L.length && L[i].trim() && !LI.test(L[i]) && /^\s/.test(L[i])) body.append(' ', ...inline(L[i++].trim(), wiki));
      const nx = L[i]?.match(LI);
      if (nx && width(nx[1]) > own) body.append(list(width(nx[1])));
      el.append(li);
    }
    return el;
  };
  const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  while (i < L.length) {
    const l = L[i]; let m;
    if (!l.trim()) i++;
    else if ((m = l.match(/^\s*(```+|~~~+)/))) {
      const code = []; i++;
      while (i < L.length && !L[i].trim().startsWith(m[1])) code.push(L[i++]);
      i++; root.append(h('pre', null, h('code', null, code.join('\n'))));
    }
    else if ((m = l.match(/^(#{1,6}) (.*)$/))) { root.append(h('h' + Math.min(m[1].length, 4), null, inline(m[2], wiki))); i++; }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { root.append(h('hr')); i++; }
    else if (LI.test(l)) root.append(list(0));
    else if (/^>/.test(l)) { const q = []; while (i < L.length && /^>/.test(L[i])) q.push(L[i++].replace(/^> ?/, '')); const c = q[0].match(/^\[!(\w+)\][+-]?\s*(.*)$/), kids = t => render(t, { wiki, toggle: () => {}, tag: onTag, embed: onEmbed }); root.append(c ? h('div', { class: 'callout ' + c[1].toLowerCase() }, h('b', null, inline(c[2] || c[1][0].toUpperCase() + c[1].slice(1).toLowerCase(), wiki)), q.length > 1 && kids(q.slice(1).join('\n'))) : h('blockquote', null, kids(q.join('\n')))); }
    else if (/^\$\$/.test(l)) { let s = l.slice(2); i++; while (!s.includes('$$') && i < L.length) s += '\n' + L[i++]; root.append(maths(s.replace(/\$\$\s*$/, '').trim(), true)); }
    else if (l.includes('|') && /^[\s|:-]*-[\s|:-]*$/.test(L[i + 1] || '') && L[i + 1].includes('|')) {
      const head = cells(l), rows = []; i += 2;
      while (i < L.length && L[i].includes('|')) rows.push(cells(L[i++]));
      root.append(h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, head.map(c => h('th', null, inline(c, wiki))))), h('tbody', null, rows.map(r => h('tr', null, r.map(c => h('td', null, inline(c, wiki)))))))));
    }
    else {
      const p = [l]; i++;
      while (i < L.length && L[i].trim() && !/^(#{1,6} |>|\$\$|\s*(```|~~~))/.test(L[i]) && !LI.test(L[i])) p.push(L[i++]);
      root.append(h('p', null, inline(p.map(x => x.trim()).join(' '), wiki)));
    }
  }
  return root;
}
