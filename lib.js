// Pure text helpers: merging, sections, lists and dates. No DOM, no network.

export const pad = n => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dailyPath = (d = new Date()) => `daily/${dayKey(d)}.md`;
export const longDate = (d = new Date()) =>
  `${d.toLocaleDateString('en-GB', { weekday: 'long' })}, ${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'long' })} ${d.getFullYear()}`;
export const daysAgo = n => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n); };
export const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const title = path => path.split('/').pop().replace(/\.md$/i, '');

// ---------- three-way merge, by line ----------

// Changes that turn lines a into lines b: [{ s, e, lines }] replaces a[s..e) with lines.
function changes(a, b) {
  let p = 0, ea = a.length, eb = b.length;
  while (p < ea && p < eb && a[p] === b[p]) p++;
  while (ea > p && eb > p && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const n = ea - p, m = eb - p;
  if (!n && !m) return [];
  if (!n || !m || n * m > 4e6) return [{ s: p, e: ea, lines: b.slice(p, eb) }];
  const w = m + 1, t = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    t[i * w + j] = a[p + i] === b[p + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out = [];
  let i = 0, j = 0, cur = null;
  const open = () => cur ??= { s: p + i, e: p + i, lines: [] };
  while (i < n || j < m) {
    if (i < n && j < m && a[p + i] === b[p + j]) { if (cur) { out.push(cur); cur = null; } i++; j++; }
    else if (j < m && (i === n || t[i * w + j + 1] >= t[(i + 1) * w + j])) open().lines.push(b[p + j++]);
    else { open(); i++; cur.e = p + i; }
  }
  if (cur) out.push(cur);
  return out;
}

// Keeps both sides' edits. Where both changed the same lines, both versions stay: nothing is dropped.
export function merge(base, mine, theirs) {
  if (mine === theirs || theirs === base) return mine;
  if (mine === base) return theirs;
  const B = base.split('\n'), M = changes(B, mine.split('\n')), T = changes(B, theirs.split('\n'));
  const out = [];
  let at = 0, i = 0, j = 0;
  const touch = (c, s, e) => (c.s < e && s < c.e) || c.s === s;
  while (i < M.length || j < T.length) {
    const first = j >= T.length || (i < M.length && M[i].s <= T[j].s) ? M[i] : T[j];
    let { s, e } = first;
    const mi = i, tj = j;
    for (let grew = true; grew;) {
      grew = false;
      while (i < M.length && touch(M[i], s, e)) { e = Math.max(e, M[i++].e); grew = true; }
      while (j < T.length && touch(T[j], s, e)) { e = Math.max(e, T[j++].e); grew = true; }
    }
    const side = list => {
      const r = []; let k = s;
      for (const c of list) { r.push(...B.slice(k, c.s), ...c.lines); k = c.e; }
      return r.concat(B.slice(k, e));
    };
    out.push(...B.slice(at, s));
    const a = M.slice(mi, i), b = T.slice(tj, j);
    if (!b.length) out.push(...side(a));
    else if (!a.length) out.push(...side(b));
    else {
      const x = side(a), y = side(b), have = new Set(x);
      out.push(...x, ...y.filter(l => !have.has(l)));
    }
    at = e;
  }
  return out.concat(B.slice(at)).join('\n');
}

// ---------- sections and lists ----------

export const newDaily = (d = new Date()) => `# ${longDate(d)}\n`;

export function addToSection(text, heading, line) {
  const L = text.replace(/\s+$/, '').split('\n');
  const h = L.findIndex(l => l.trim().toLowerCase() === `## ${heading}`.toLowerCase());
  if (h < 0) return `${L.join('\n')}\n\n## ${heading}\n\n${line}\n`.replace(/^\n+/, '');
  let end = L.findIndex((l, i) => i > h && /^#{1,2} /.test(l));
  if (end < 0) end = L.length;
  let k = end;
  while (k > h + 1 && !L[k - 1].trim()) k--;
  const add = k === h + 1 ? ['', line] : [line];
  if (end < L.length) add.push('');
  L.splice(k, end - k, ...add);
  return L.join('\n') + '\n';
}

// Time blocks: "- [ ] 09:00-10:30 Title" lines under one heading of a daily note. Times are minutes after midnight.
// A reminder goes at the end of the line: "(remind at start)" or "(remind 10 min before)". remind is those minutes, or null for none.
export const clock = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const mins = s => { const [a, b] = s.split(':').map(Number); return a * 60 + b; };
export const blockLine = b => `- [${b.done ? 'x' : ' '}] ${clock(b.start)}-${clock(b.end)} ${b.title}${b.remind == null ? '' : b.remind ? ` (remind ${b.remind} min before)` : ' (remind at start)'}`;
const REMIND = /\s*\(remind (?:at start|(\d{1,4}) min before)\)$/i;
const BLOCK = /^[-*] (?:\[([ xX])\] )?(\d{1,2}:[0-5]\d) ?[-–] ?(\d{1,2}:[0-5]\d) (.+)$/;
function section(L, heading) {
  const s = L.findIndex(l => l.trim().toLowerCase() === `## ${heading}`.toLowerCase()); if (s < 0) return null;
  const e = L.findIndex((l, i) => i > s && /^#{1,2} /.test(l)); return [s, e < 0 ? L.length : e];
}
export function blocks(text, heading) {
  const L = (text || '').split('\n'), r = section(L, heading), out = []; if (!r) return out;
  for (let n = r[0] + 1; n < r[1]; n++) {
    const m = L[n].match(BLOCK); if (!m) continue;
    const start = mins(m[2]), end = mins(m[3]) || 1440;
    const t = m[4].trim(), r = t.match(REMIND);
    if (start < end && end <= 1440) out.push({ line: n, raw: L[n], done: !!m[1] && m[1] !== ' ', start, end, title: r ? t.slice(0, r.index) || 'Block' : t, remind: r ? +(r[1] || 0) : null });
  }
  return out.sort((a, b) => a.start - b.start || b.end - a.end);
}
// Reminders to show now: due in the last few minutes, or for a block that has not ended. text(day) gives a day's note.
export function due(text, heading, now = new Date()) {
  const out = [], today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const n of [0, 1]) {                            // tomorrow too: a reminder can fall before midnight
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + n), at = m => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, m);
    for (const b of blocks(text(d), heading)) if (b.remind != null && !b.done && at(b.start - b.remind) <= now && now < at(b.end)) out.push({ ...b, key: `${dayKey(d)} ${b.start} ${b.remind} ${b.title}`, at: at(b.start) });
  }
  return out;
}
// Overlapping blocks sit side by side: each gets a lane, and how many lanes its group needs.
export function lanes(list) {
  let group = [], ends = [], last = -1; const flush = () => { for (const b of group) b.lanes = ends.length; group = []; ends = []; };
  for (const b of list) {
    if (b.start >= last) flush();
    let i = ends.findIndex(e => e <= b.start); if (i < 0) i = ends.length;
    ends[i] = b.end; b.lane = i; group.push(b); last = Math.max(last, b.end);
  }
  flush(); return list;
}
export const replaceLine = (text, raw, line) => { const L = text.split('\n'), n = L.indexOf(raw); if (n >= 0) L.splice(n, 1, ...(line === null ? [] : [line])); return L.join('\n'); };
// Keep block lines in time order, leaving any other lines where they are.
export function sortBlocks(text, heading) {
  const L = text.split('\n'), list = blocks(text, heading), at = list.map(b => b.line).sort((a, b) => a - b);
  at.forEach((n, i) => L[n] = list[i].raw); return L.join('\n');
}

const ITEM = /^[-*] \[([ xX])\] (.+)$/;
export function items(text) {
  const out = [];
  (text || '').split('\n').forEach((l, n) => {
    const m = l.match(ITEM);
    if (m) out.push({ line: n, raw: l, done: m[1] !== ' ', title: m[2].trim(), notes: [] });
    else if (out.length && /^\s+[-*] /.test(l)) out.at(-1).notes.push(l.replace(/^\s+[-*] /, '').trim());
  });
  return out;
}

export function toggleLine(text, n, raw) {
  const L = text.split('\n');
  if (L[n] !== raw) n = L.indexOf(raw);
  if (n < 0) return text;
  L[n] = L[n].replace(/\[([ xX])\]/, (_, c) => c === ' ' ? '[x]' : '[ ]');
  return L.join('\n');
}

export const addItem = (text, heading, t, note) =>
  `${(text || `# ${heading}\n`).replace(/\s+$/, '')}\n${/\n[-*] |\n\s+[-*] /.test(text || '') ? '' : '\n'}- [ ] ${t}\n${note ? `  - ${note}\n` : ''}`;

// An item's own line and the notes under it: where it is now, even if ticked since, or null if it is gone.
function itemAt(L, it) {
  let s = L[it.line] === it.raw ? it.line : L.indexOf(it.raw); if (s < 0) s = L.findIndex(l => l.match(ITEM)?.[2].trim() === it.title); if (s < 0) return null;
  let e = s + 1; while (e < L.length && /^\s+[-*] /.test(L[e])) e++;
  return [s, e];
}
export function renameItem(text, it, t) {
  const L = text.split('\n'), r = itemAt(L, it); if (!r) return null;
  L[r[0]] = L[r[0]].slice(0, 6) + t; return L.join('\n');
}
// Takes an item out. Gives the text without it, and the notes that were under it.
export function takeItem(text, it) {
  const L = text.split('\n'), r = itemAt(L, it); if (!r) return null;
  const [, ...notes] = L.splice(r[0], r[1] - r[0]); return { text: L.join('\n'), notes };
}

// ---------- planner ----------

// A period is a level and where it starts, counted in months from year 0, or for a week in weeks from 3 January 2000.
// Each has one file, plans/<key>.md. Weeks run Monday to Sunday and belong to the month and year their Thursday is in.
export const LEVELS = ['five', 'year', 'quarter', 'month', 'week'];
const SPAN = { five: 60, year: 12, quarter: 3, month: 1, week: 1 }, FIRST = 2027 * 12;   // five-year plans run 2027-2031, 2032-2036 and so on
const MONTHS = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleDateString('en-GB', { month: 'long' })), month = (m, style) => style === 'short' ? MONTHS[m].slice(0, 3) : MONTHS[m];
const weekDay = (w, n) => new Date(2000, 0, 3 + w * 7 + n), monthNo = d => d.getFullYear() * 12 + d.getMonth();
const days = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5, weekNo = d => Math.floor((days(d) - days(new Date(2000, 0, 3))) / 7);
const firstWeek = m => { const w = weekNo(new Date(Math.floor(m / 12), m % 12, 1)); return monthNo(weekDay(w, 3)) === m ? w : w + 1; };
function week(w) {
  const a = weekDay(w, 0), t = weekDay(w, 3), b = weekDay(w, 6), y = t.getFullYear(), n = Math.floor((days(t) - days(new Date(y, 0, 1))) / 7) + 1, key = `${y}-W${pad(n)}`;
  const end = `${b.getDate()} ${month(b.getMonth(), 'short')}`, name = a.getMonth() === b.getMonth() ? `${a.getDate()}–${end}` : `${a.getDate()} ${month(a.getMonth(), 'short')} – ${end}`;
  return { level: 'week', start: w, span: 1, key, name, sub: `Week ${n}, ${y}`, full: name, head: `Week ${n}, ${y} (${name})`, path: `plans/${key}.md` };
}
export function period(level, at) {
  if (level === 'week') return week(at);
  const span = SPAN[level], off = level === 'five' ? FIRST % span : 0, start = Math.floor((at - off) / span) * span + off;
  const y = Math.floor(start / 12), m = start % 12, q = `Q${m / 3 + 1}`;
  const [key, name, sub] = { five: () => [`${y}-${y + 4}`, `${y}–${y + 4}`, 'Five years'], year: () => [`${y}`, `${y}`, 'Year'],
    quarter: () => [`${y}-${q}`, `${q} ${y}`, `${month(m)} to ${month(m + 2)}`], month: () => [`${y}-${pad(m + 1)}`, month(m), `${y}`] }[level]();
  const full = level === 'month' ? `${name} ${y}` : name;
  return { level, start, span, key, name, sub, full, head: full, path: `plans/${key}.md` };
}
export function parsePeriod(key) {
  const m = key.match(/^(\d{4})(?:-(?:(\d{4})|Q([1-4])|(0[1-9]|1[0-2])|W(\d\d)))?$/); if (!m) return null;
  const p = m[5] ? week(firstWeek(m[1] * 12) + +m[5] - 1) : period(m[2] ? 'five' : m[3] ? 'quarter' : m[4] ? 'month' : 'year', m[1] * 12 + (m[3] ? (m[3] - 1) * 3 : m[4] ? m[4] - 1 : 0));
  return p.key === key ? p : null;
}
export const thisPeriod = (level, d = new Date()) => level === 'week' ? week(weekNo(d)) : period(level, level === 'five' ? Math.max(monthNo(d), FIRST) : monthNo(d));
const inMonth = p => p.level === 'week' ? monthNo(weekDay(p.start, 3)) : p.start;
export const parentOf = p => { const l = LEVELS[LEVELS.indexOf(p.level) - 1]; return l ? period(l, inMonth(p)) : null; };
// The months a week has days in: one, or two where they meet.
export const monthsIn = w => [...new Set([0, 6].map(n => monthNo(weekDay(w.start, n))))].map(m => period('month', m));
export function childrenOf(p) {
  const l = LEVELS[LEVELS.indexOf(p.level) + 1]; if (!l) return [];
  const from = l === 'week' ? firstWeek(p.start) : p.start, to = l === 'week' ? firstWeek(p.start + 1) : p.start + p.span, out = [];
  for (let n = from; n < to; n += SPAN[l]) out.push(period(l, n)); return out;
}
// The same place at another level: now if p is now, otherwise where p starts.
export function atLevel(p, level, d = new Date()) {
  const here = p.key === thisPeriod(p.level, d).key, up = LEVELS.indexOf(level) <= LEVELS.indexOf(p.level);
  return here && (up || monthNo(d) >= p.start) ? thisPeriod(level, d) : period(level, level === 'week' && p.level !== 'week' ? firstWeek(p.start) : level === 'week' ? p.start : inMonth(p));
}

const doneLine = (l, t) => { const m = l.match(/^\s*[-*] \[[xX]\] (.+)$/); return !!m && m[1].trim().toLowerCase() === t.toLowerCase(); };
export const didGoal = (text, t) => (text || '').split('\n').some(l => doneLine(l, t));
export const undoGoal = (text, t) => text.split('\n').filter(l => !doneLine(l, t)).join('\n');

// feed.md and ideas.md: groups of items, each with a reason under it.
export function groups(text) {
  const out = { updated: '', list: [] };
  let g = null;
  for (const l of (text || '').split('\n')) {
    let m;
    if ((m = l.match(/^Updated:\s*(.+)$/i))) out.updated = m[1].trim();
    else if ((m = l.match(/^## (.+)$/))) out.list.push(g = { name: m[1].trim(), items: [] });
    else if ((m = l.match(/^[-*] (.+)$/))) {
      if (!g) out.list.push(g = { name: '', items: [] });
      const k = m[1].match(/^\[(.+)\]\((https?:\/\/.+)\)$/);
      g.items.push({ title: k ? k[1] : m[1].trim(), url: k ? k[2] : '', why: '' });
    } else if ((m = l.match(/^\s+[-*] (.+)$/)) && g?.items.length) g.items.at(-1).why ||= m[1].trim();
  }
  return out;
}

// ---------- links between notes ----------

export const links = text => [...noCode(text).matchAll(/\[\[([^\[\]]+)\]\]/g)].map(m => m[1].split('|')[0].split('#')[0].trim()).filter(l => l && !IMAGE.test(l));
const noCode = t => (t || '').replace(/```[\s\S]*?(```|$)/g, '').replace(/`[^`\n]*`/g, '');
export const tagsOf = t => [...new Set([...frontTags(t), ...[...noCode(t).matchAll(/(?:^|[\s(])(#[\p{L}_][\p{L}\p{N}_/-]*)/gmu)].map(m => m[1])])];
export const renameLinks = (text, hit, name) => text.replace(/\[\[([^\[\]|#]+)([^\[\]]*)\]\]/g, (all, l, rest) => hit(l.trim()) ? `[[${name}${rest}]]` : all);
// The note a link means: an exact path, then the end of a path, with the nearest folder winning when names repeat.
const dir = p => p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '';
export function find(name, paths, from = '') {
  const parts = []; for (const x of (/^\.{1,2}\//.test(name) ? dir(from) + name : name).split('/')) x === '..' ? parts.pop() : x && x !== '.' && parts.push(x);
  const n = parts.join('/').toLowerCase(), near = dir(from).toLowerCase(); if (!n) return null;
  const low = paths.map(p => [p, p.toLowerCase()]), hit = low.find(x => x[1] === near + n) || low.find(x => x[1] === n);
  if (hit) return hit[0];
  const shared = p => { let i = 0; while (i < p.length && p[i] === near[i]) i++; return p.slice(0, i).split('/').length; };
  return low.filter(x => x[1].endsWith('/' + n)).sort((a, b) => shared(b[1]) - shared(a[1]) || a[0].length - b[0].length || a[0].localeCompare(b[0]))[0]?.[0] || null;
}
export const resolve = (name, paths, from) => name ? find(name.replace(/\.md$/i, '') + '.md', paths, from) : null;
export const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;
const front = t => t.match(/^---\n([\s\S]*?)\n---(?:\n|$)/)?.[1] || '';
const frontTags = t => { const m = front(t || '').match(/^tags:[ \t]*(.*(?:\n[ \t]*- .*)*)/m); return m ? m[1].replace(/[\[\]"']/g, '').split(/,|\n[ \t]*- /).map(x => x.trim().replace(/^#/, '').replace(/\s+/g, '-')).filter(Boolean).map(x => '#' + x) : []; };
export const cleanPath = s => s.split('/').map(x => x.replace(/[\\:*?"<>|#^\[\]]/g, '').replace(/^\.+/, '').trim()).filter(Boolean).join('/').replace(/\.md$/i, '');
