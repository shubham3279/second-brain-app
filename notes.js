// The Notes tab: folder tree, search, tags, graph and the note page.
import * as S from './store.js';
import * as T from './lib.js';
import { h, render as md } from './md.js';
import { makeEditor, replaceText, tools } from './editor.js';
import { graph } from './graph.js';

const HIDDEN = new Set(['CLAUDE.md', 'README.md', 'feed.md', 'ideas.md']);
const list = () => S.paths().filter(p => !HIDDEN.has(p));
export const href = p => '#note/' + encodeURIComponent(p);
const go = p => location.hash = href(p);
const wide = matchMedia('(min-width:900px)');
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
let query = '', open = new Set(get('folders', [])), reading = get('reading', false), cur = null;

const cache = new Map();
function info(p) {
  const text = S.read(p) ?? '', c = cache.get(p);
  if (c?.text === text) return c;
  const n = { text, low: text.toLowerCase(), tags: T.tagsOf(text), links: T.links(text) };
  cache.set(p, n); return n;
}
const allTags = () => { const m = new Map(); for (const p of list()) for (const t of info(p).tags) m.set(t, (m.get(t) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };
const here = () => cur?.path || '';
const target = (raw, from) => T.resolve(raw.split('|')[0].split('#')[0].trim(), S.paths(), from);
// A picture, or a note if the embed names one.
export function picture(src, size, alt, ready) {
  const from = here();
  if (/^https?:/i.test(src)) return h('a', { href: src, target: '_blank', rel: 'noopener noreferrer' }, alt || 'Image on the web');
  if (!T.IMAGE.test(src)) return wiki(src);
  const img = h('img', { alt: alt || T.title(src).replace(/\.\w+$/, ''), width: /^\d+/.test(size || '') ? parseInt(size) : null }), box = h('span', { class: 'pic' }, img);
  img.onload = () => ready?.();
  S.image(src, from).then(u => { if (u) img.src = u; else box.replaceChildren(h('span', { class: 'dim small' }, 'Image not found: ' + src)); }, () => box.replaceChildren(h('span', { class: 'dim small' }, 'Image not downloaded yet: ' + src)));
  return box;
}
export const follow = raw => { const n = raw.split('|')[0].split('#')[0].trim(), p = target(raw, here()); if (p) go(p); else if (n) create(n); };
export function create(name, text) {
  const c = T.cleanPath(name); if (!c) return;
  const p = S.paths().find(x => x.toLowerCase() === c.toLowerCase() + '.md') || c + '.md';
  if (S.read(p) === undefined) { S.write(p, text ?? `# ${T.title(p)}\n\n`); reading = false; }
  go(p);
}
export const wiki = raw => { const [to, label] = raw.split('|'), self = to[0] === '#', p = self ? here() : target(raw, here()); return h('a', { href: p ? href(p) : '#', class: 'wiki' + (p ? '' : ' missing'), onclick: e => { e.preventDefault(); if (!self) follow(raw); } }, label || to); };
const tagLink = t => h('button', { class: 'tag', onclick: () => findTag(t) }, t);
const findTag = t => { query = t + ' '; location.hash === '#notes' ? redraw() : location.hash = 'notes'; if (wide.matches) redraw(); };

// ---------- list side ----------
const DAILY = /^daily\/(\d{4})-(\d\d)-(\d\d)\.md$/;
export const label = p => { const m = p.match(DAILY); return m ? T.longDate(new Date(+m[1], m[2] - 1, +m[3])).replace(/^(\w{3})\w*, (\d+) (\w{3})\w*/, '$1, $2 $3') : T.title(p); };
const plain = t => t.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^#{1,6} .*$/gm, '').replace(/^\s*[-*+] (\[.\] )?/gm, '').replace(/[*`>]|\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim();

function tree() {
  const root = { dirs: new Map(), files: [] };
  for (const p of list()) { let d = root; const parts = p.split('/'); parts.pop(); for (const x of parts) { if (!d.dirs.has(x)) d.dirs.set(x, { dirs: new Map(), files: [] }); d = d.dirs.get(x); } d.files.push(p); }
  const count = d => d.files.length + [...d.dirs.values()].reduce((s, x) => s + count(x), 0);
  const draw = (d, base) => [
    ...[...d.dirs].sort((a, b) => a[0].localeCompare(b[0])).map(([name, x]) => { const id = base + name; return h('details', { open: open.has(id), ontoggle: e => { e.target.open ? open.add(id) : open.delete(id); put('folders', [...open]); } }, h('summary', null, h('span', null, name), h('small', null, String(count(x)))), h('div', { class: 'kids' }, draw(x, id + '/'))); }),
    ...d.files.sort((a, b) => base === 'daily/' ? b.localeCompare(a) : T.title(a).localeCompare(T.title(b), undefined, { numeric: true })).map(p => h('a', { href: href(p), class: 'file', 'aria-current': cur?.path === p ? 'page' : null }, label(p))),
  ];
  return h('div', { class: 'tree' }, draw(root, ''));
}
function results(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), text = words.filter(w => w[0] !== '#').join(' ');
  const hit = p => { const i = info(p); return words.every(w => w[0] === '#' && w.length > 1 ? i.tags.some(t => { const l = t.toLowerCase(); return l === w || l.startsWith(w + '/') || (words.length === 1 && !/\s$/.test(q) && l.startsWith(w)); }) : i.low.includes(w) || p.toLowerCase().includes(w)); };
  const rank = p => { const t = T.title(p).toLowerCase(); return t === text ? 0 : t.startsWith(text) ? 1 : t.includes(text) ? 2 : 3; };
  const found = list().filter(hit).sort((a, b) => rank(a) - rank(b) || b.localeCompare(a)), name = T.cleanPath(q);
  return [...found.slice(0, 150).map(p => row(p, words.find(w => w[0] !== '#'))), !found.length && h('p', { class: 'dim gap' }, 'No notes match.'),
    name && q[0] !== '#' && !list().some(p => T.title(p).toLowerCase() === name.toLowerCase()) && h('button', { class: 'gap', onclick: () => { query = ''; create(name); } }, `Create “${name}”`)];
}
export function row(p, q) {
  let s = plain(info(p).text); const at = q ? s.toLowerCase().indexOf(q) : -1; if (at > 30) s = '…' + s.slice(at - 20);
  return h('a', { class: 'note', href: href(p) }, h('b', null, label(p)), h('span', null, (p.includes('/') && !DAILY.test(p) ? p.slice(0, p.lastIndexOf('/')) + ' · ' : '') + (s.slice(0, 140) || 'Empty')));
}
function side() {
  const body = h('div', { id: 'found' }), tags = allTags();
  const fill = () => body.replaceChildren(...(query.trim() ? results(query) : [tags.length > 0 && h('div', { class: 'tags' }, tags.slice(0, 14).map(([t]) => tagLink(t))), list().length ? tree() : h('p', { class: 'dim gap' }, 'No notes yet.')]).filter(Boolean));
  fill();
  return h('div', { class: 'side' }, h('div', { class: 'bar' }, h('h2', null, 'Notes'), h('button', { onclick: () => location.hash = 'graph' }, 'Graph'), h('button', { class: 'go', onclick: () => location.hash = 'new' }, 'New')),
    h('input', { id: 'search', type: 'search', placeholder: 'Search or create', 'aria-label': 'Search or create a note', value: query, autocomplete: 'off', enterkeyhint: 'go', oninput: e => { query = e.target.value; fill(); },
      onkeydown: e => { if (e.key !== 'Enter' || !query.trim()) return; const a = body.querySelector('a.note'); a ? location.hash = a.hash : query[0] !== '#' && create(query); } }), body);
}
const split = (...main) => h('div', { class: 'split' }, wide.matches && side(), h('div', { class: 'pane' }, main));

// ---------- note page ----------
let redraw = () => {};
export const onRedraw = f => redraw = f;
wide.addEventListener('change', () => { close(); redraw(); });

export function close() { if (!cur) return; cur.view?.destroy(); S.held.delete(cur.path); cur = null; document.body.classList.remove('typing'); S.later(300); }

function below(path) {
  const back = list().filter(p => p !== path && info(p).links.some(l => T.resolve(l, S.paths(), p) === path)), words = (plain(S.read(path) || '').match(/\S+/g) || []).length;
  return [back.length > 0 && [h('h3', null, 'Linked from'), back.map(p => row(p))], h('p', { class: 'dim small gap' }, `${words} ${words === 1 ? 'word' : 'words'}`)];
}
function rename(path, to) {
  const c = T.cleanPath(to), next = c + '.md';
  if (!c || next === path) return 'Nothing changed.';
  if (S.paths().some(p => p !== path && p.toLowerCase() === next.toLowerCase())) return 'A note with that name already exists.';
  const all = S.paths(), text = S.read(path);
  const shortName = all.some(p => p !== path && T.title(p).toLowerCase() === T.title(next).toLowerCase()) ? c : T.title(next);
  const fix = (t, from) => T.renameLinks(t, l => T.resolve(l, all, from) === path, shortName);
  for (const p of all) if (p !== path && T.links(S.read(p)).length) S.write(p, fix(S.read(p), p));
  close(); S.write(next, fix(text, path)); S.remove(path); location.replace(href(next));
}
export function notePage(path) {
  close();
  const text = S.read(path), folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  const icon = (name, d, f, extra) => h('button', { class: 'icon', 'aria-label': name, title: name, onclick: f, ...extra }, svg(d));
  const bar = (...x) => h('div', { class: 'notebar' }, !wide.matches && icon('Back to notes', 'M15 5l-7 7 7 7', () => location.hash = 'notes'), h('div', { class: 'crumb' }, h('b', null, label(path)), h('small', { 'data-status': '', 'data-folder': folder })), x);
  if (text === undefined) return split(bar(), h('div', { class: 'page' }, h('p', { class: 'dim' }, S.state.lastSync ? 'This note isn’t here. It may have been deleted or renamed.' : 'Getting your notes')));
  cur = { path, text, view: null };
  const foot = h('div', { class: 'foot' }, below(path)), body = h('div', { class: 'page' }), menu = h('div', { class: 'menu', hidden: true }), msg = h('p', { class: 'small', role: 'status' });
  cur.foot = foot;
  const sure = e => { const b = e.currentTarget; if (b.dataset.sure) { close(); S.remove(path); location.replace('#notes'); } else { b.dataset.sure = 1; b.textContent = 'Tap again to delete'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Delete note'; }, 4000); } };
  menu.append(h('form', { onsubmit: e => { e.preventDefault(); msg.textContent = rename(path, e.target.elements[0].value) || ''; } }, h('label', { for: 'rename' }, 'Name and folder'), h('div', { class: 'row' }, h('input', { id: 'rename', value: path.replace(/\.md$/i, ''), autocomplete: 'off', autocapitalize: 'off' }), h('button', { class: 'go' }, 'Rename')), msg), h('button', { class: 'danger', onclick: sure }, 'Delete note'));
  if (reading) body.append(md(text, { wiki, embed: picture, tag: tagLink, toggle: (n, raw) => S.write(path, T.toggleLine(S.read(path), n, raw)) }));
  else {
    const slot = h('div', { class: 'cm' });
    body.append(slot);
    cur.view = makeEditor(slot, { text,
      notes: () => { const all = list(), seen = new Map(); for (const p of all) { const t = T.title(p).toLowerCase(); seen.set(t, (seen.get(t) || 0) + 1); } return all.filter(p => p !== path).map(p => ({ label: seen.get(T.title(p).toLowerCase()) > 1 ? p.replace(/\.md$/i, '') : T.title(p), detail: p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '' })); },
      tags: () => allTags().map(x => x[0]), exists: l => l[0] === '#' || !!target(l, path), picture,
      change: t => S.write(path, t, 6000), go: follow, tag: findTag,
      focus: on => { document.body.classList.toggle('typing', on); if (on) menu.hidden = true; } });
    const dom = cur.view.contentDOM, me = path;
    dom.addEventListener('compositionstart', () => S.held.add(me)); dom.addEventListener('compositionend', () => S.held.delete(me));
  }
  body.append(foot);
  return split(bar(icon(reading ? 'Edit' : 'Read', reading ? 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3' : 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', () => { reading = !reading; put('reading', reading); close(); redraw(true); }), icon('More', 'M5 12h.01M12 12h.01M19 12h.01', () => menu.hidden = !menu.hidden)), menu, body);
}
// True if the open page could take in the change without being rebuilt.
export function refresh() {
  if (!cur) return false;
  const t = S.read(cur.path);
  if (t === undefined) return false;
  if (cur.view) { replaceText(cur.view, t); cur.text = t; }
  else if (t !== cur.text) return false;
  clearTimeout(cur.late); const me = cur; cur.late = setTimeout(() => me === cur && me.foot.replaceChildren(...below(me.path).flat(Infinity).filter(Boolean)), 500);
  return true;
}
const svg = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', d); s.append(p); return s; };
export const toolbar = () => h('div', { id: 'tools', role: 'toolbar', 'aria-label': 'Formatting' }, h('div', null, tools.map(([t, name, f]) => h('button', { 'aria-label': name, title: name, onpointerdown: e => e.preventDefault(), onmousedown: e => e.preventDefault(), onclick: () => { if (cur?.view) { f(cur.view); cur.view.focus(); } } }, t))), h('button', { class: 'go', onclick: () => cur?.view?.contentDOM.blur() }, 'Done'));

export const views = {
  notes: () => wide.matches ? split(h('div', { class: 'page dim' }, 'Pick a note, or make a new one.')) : side(),
  note: notePage,
  new: name => split(h('div', { class: 'page' }, h('h2', null, 'New note'), h('p', { class: 'dim' }, 'Use a slash for a folder, like maths/graphs.'),
    h('form', { class: 'add', onsubmit: e => { e.preventDefault(); create(e.target.elements[0].value); } }, h('input', { id: 'newname', placeholder: 'Name', 'aria-label': 'Note name', value: name, autocomplete: 'off' }), h('button', { class: 'go' }, 'Create')), h('div', { class: 'row gap' }, h('button', { onclick: () => location.hash = 'notes' }, 'Cancel')))),
  graph() {
    const all = list(), seen = new Set(), edges = [], names = new Map();
    for (const p of all) { const t = T.title(p).toLowerCase(); names.set(t, (names.get(t) || 0) + 1); }
    const twice = p => names.get(T.title(p).toLowerCase()) > 1 && p.includes('/');
    for (const p of all) for (const l of info(p).links) { const q = T.resolve(l, all, p), k = [p, q].sort().join('\n'); if (q && q !== p && !seen.has(k)) { seen.add(k); edges.push([p, q]); } }
    return split(h('div', { class: 'graphbox' }, h('div', { class: 'bar' }, h('h2', null, 'Graph'), h('button', { onclick: () => location.hash = 'notes' }, 'Close')), h('p', { class: 'dim small' }, edges.length ? 'Tap a dot to open it.' : 'Link notes with [[ ]] and lines appear here.'), graph(all.map(p => ({ id: p, label: twice(p) ? p.split('/').slice(-2).join('/').replace(/\.md$/i, '') : label(p), daily: p.startsWith('daily/') })), edges, go)));
  },
};
