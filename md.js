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
// Colours code in the reading view. The editor colours its own, with full parsers.
const words = s => new Set(s.split(' '));
const C_KEYS = 'if else switch case default for while do break continue return goto new delete class struct enum union public private protected virtual override final static const constexpr consteval constinit volatile inline extern typedef using namespace template typename operator this friend explicit mutable try catch throw noexcept sizeof alignof decltype static_cast dynamic_cast const_cast reinterpret_cast concept requires co_await co_return co_yield and or not';
const C_TYPES = 'int char bool float double void long short signed unsigned auto wchar_t size_t string vector map set';
const LANGS = {
  c: { keys: words(C_KEYS), types: words(C_TYPES), atoms: words('true false nullptr NULL') },
  java: { keys: words(C_KEYS + ' import package interface extends implements abstract finally throws super instanceof synchronized'), types: words(C_TYPES + ' byte boolean var String'), atoms: words('true false null') },
  python: { hash: 1, keys: words('if elif else for while break continue return def class import from as with try except finally raise pass lambda yield global nonlocal in is and or not del assert async await match case'), types: words('int float str bool list dict set tuple bytes object'), atoms: words('True False None') },
  sv: { sv: 1, keys: words('module endmodule interface endinterface package endpackage program endprogram class endclass function endfunction task endtask begin end if else case casez casex endcase default for foreach while do repeat forever break continue return always always_ff always_comb always_latch initial final assign posedge negedge or and not generate endgenerate genvar parameter localparam typedef enum struct union packed modport import export extends virtual static automatic const local protected rand randc constraint inside with new this super input output inout ref wait fork join join_any join_none disable property endproperty sequence endsequence assert assume cover covergroup endgroup coverpoint cross unique priority iff clocking endclocking'), types: words('logic wire reg bit byte int integer shortint longint real shortreal time string void event signed unsigned tri supply0 supply1 mailbox semaphore'), atoms: words('null') },
  sh: { hash: 1, keys: words('if then elif else fi for while until do done case esac in function return local export set proc foreach expr puts cd echo exit'), types: words('int'), atoms: words('true false') },
};
const ALIAS = { cpp: 'c', 'c++': 'c', h: 'c', hpp: 'c', cuda: 'c', py: 'python', systemverilog: 'sv', verilog: 'sv', v: 'sv', bash: 'sh', shell: 'sh', zsh: 'sh', tcl: 'sh' };
const SLOT = /(?<slot>(?<!\w|include[ \t]*|template[ \t]*)<[A-Za-z][\w -]*>)/;
const rules = L => new RegExp([
  L.hash ? /(?<comment>(?<![^\s;])#.*)/ : /(?<comment>\/\/.*|\/\*[\s\S]*?(?:\*\/|$(?![\s\S])))/,
  L.sv ? /(?<pre>`\w+)/ : !L.hash && /(?<pre>^[ \t]*#[ \t]*\w+)(?<header>[ \t]*<[^>\n]+>)?/,
  L.sv ? /(?<str>"(?:\\.|[^"\\\n])*"?)/ : L.hash ? /(?<str>"""[\s\S]*?(?:"""|$(?![\s\S]))|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)/ : /(?<str>"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)/,
  L.sv ? /(?<num>\d*'(?:[sS]?[bodhBODH][\da-fA-F_xXzZ?]+|[01xXzZ]\b)|\b\d[\w.]*)/ : /(?<num>(?<![\w.])\.?\d(?:[eE][+-]|'(?=\w)|[\w.])*)/,
  SLOT, /(?<word>\$?[A-Za-z_]\w*)(?:(?<call>[ \t]*(?=\())|)/,
].filter(Boolean).map(r => r.source).join('|'), 'gm');
export function colour(code, name) {
  const key = (name || '').toLowerCase(), L = LANGS[ALIAS[key] || key], out = [];
  if (L) L.re ||= rules(L);
  let at = 0;
  const put = (cls, s) => out.push(h('span', { class: 'k-' + cls }, s));
  for (const m of code.matchAll(L ? L.re : new RegExp(SLOT, 'g'))) {
    const g = m.groups, w = g.word;
    const cls = g.comment != null ? 'com' : g.str != null ? 'str' : g.num != null || g.slot != null ? 'num' : w == null ? null
      : L.keys.has(w) ? 'key' : L.types.has(w) || w[0] === '$' ? 'type' : L.atoms.has(w) ? 'num' : g.call != null ? 'type' : null;
    if (!cls && g.pre == null) continue;
    if (m.index > at) out.push(code.slice(at, m.index));
    if (g.pre != null) { put('com', g.pre); if (g.header) put('str', g.header); } else put(cls, w ?? m[0]);
    at = m.index + (w ?? m[0]).length;
  }
  out.push(code.slice(at));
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
    else if ((m = l.match(/^\s*(```+|~~~+)\s*([^\s`{]*)/))) {
      const code = []; i++;
      while (i < L.length && !L[i].trim().startsWith(m[1])) code.push(L[i++]);
      i++; root.append(h('pre', null, h('code', null, colour(code.join('\n'), m[2]))));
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
  // Numbered subsections (## 2.1 Name) and everything under them sit one step in, up to the next section or divider.
  let depth = 0;
  for (const e of root.children) {
    const t = e.tagName;
    if (/^H\d$/.test(t)) { const s = e.textContent.match(/^\d+((?:\.\d+)+)/); if (t !== 'H1' && s) depth = Math.min(s[1].split('.').length - 1, 2); else if (t < 'H3') depth = 0; }
    else if (t === 'HR') depth = 0;
    if (depth) e.classList.add('in' + depth);
  }
  return root;
}
