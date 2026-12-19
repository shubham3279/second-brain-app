import * as S from './store.js';
import * as T from './lib.js';
import { h, render as md, inline } from './md.js';

const $ = id => document.getElementById(id), { conf, state } = S;
const OPEN = 'open-items.md', GOALS = 'goals.md';
let query = '', editing = null, connecting = false;
const toggles = path => (n, raw) => S.write(path, T.toggleLine(S.read(path) ?? '', n, raw));
const href = path => '#note/' + encodeURIComponent(path);

// ---------- actions ----------
const today = () => S.read(T.dailyPath()) ?? T.newDaily();
const log = text => { const d = new Date(); S.write(T.dailyPath(), T.addToSection(today(), 'Log', `- ${T.pad(d.getHours())}:${T.pad(d.getMinutes())} ${text}`)); };
const flip = t => S.write(T.dailyPath(), T.didGoal(today(), t) ? T.undoGoal(today(), t) : T.addToSection(today(), 'Goals', `- [x] ${t}`));
const tick = (path, it) => S.write(path, T.toggleLine(S.read(path) ?? '', it.line, it.raw));
const live = path => T.items(S.read(path)).filter(i => !i.done);

function wiki(raw) {
  const [target, label] = raw.split('|'), name = target.split('#')[0].trim(), p = T.resolve(name, S.paths());
  return h('a', { href: p ? href(p) : '#new/' + encodeURIComponent(name), class: p ? null : 'missing' }, label || target);
}
const form = (id, hint, go, button = 'Add') => h('form', { class: 'add', onsubmit: e => { e.preventDefault(); const i = $(id), v = i.value.trim(); if (v) { i.value = ''; go(v); } } },
  h('input', { id, placeholder: hint, 'aria-label': hint, autocomplete: 'off', enterkeyhint: 'done' }), h('button', { class: 'go' }, button));
const none = t => h('p', { class: 'dim' }, S.files.size || state.lastSync ? t : 'Getting your notes');
const notes = it => it.notes.map(n => h('p', { class: 'dim small' }, inline(n, wiki)));

// ---------- tabs ----------
const views = {
  today() {
    const open = live(OPEN), left = live(GOALS).filter(g => !T.didGoal(S.read(T.dailyPath()), g.title)), text = S.read(T.dailyPath());
    return [
      h('h2', null, new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })),
      h('div', { class: 'capture' }, h('label', { for: 'capture' }, 'What’s happening?'), form('capture', 'Add to today’s note', log)),
      h('h3', null, 'Open items'),
      open.length ? open.map(i => h('div', { class: 'item' }, h('button', { class: 'tick', 'aria-label': 'Mark done: ' + i.title, onclick: () => tick(OPEN, i) }), h('div', null, h('b', null, inline(i.title, wiki)), notes(i)))) : none('All clear.'),
      form('newopen', 'Add an open item', v => S.write(OPEN, T.addItem(S.read(OPEN), 'Open items', v))),
      h('h3', null, 'Goals not touched today'),
      left.length ? left.map(g => h('div', { class: 'item' }, h('div', null, h('b', null, g.title)), h('button', { onclick: () => flip(g.title) }, 'Did it'))) : none(live(GOALS).length ? 'You moved every goal today.' : 'No goals yet.'),
      h('h3', null, 'Today’s note'),
      text ? md(text.replace(/^# .*\n+/, ''), { wiki, toggle: (n, raw) => { const t = S.read(T.dailyPath()); S.write(T.dailyPath(), T.toggleLine(t, n + t.split('\n').length - t.replace(/^# .*\n+/, '').split('\n').length, raw)); } }) : none('Nothing written yet.'),
      h('div', { class: 'row gap' }, h('button', { onclick: () => edit(T.dailyPath(), T.newDaily()) }, 'Edit today’s note')),
    ];
  },
  feed() {
    const f = T.groups(S.read('feed.md'));
    return [h('h2', null, 'Feed'), f.updated && h('p', { class: 'dim' }, 'Updated ' + f.updated),
      f.list.length ? f.list.map(g => [h('h3', null, g.name), g.items.map(i => h('div', { class: 'item' }, h('div', null,
        h('b', null, i.url ? h('a', { href: i.url, target: '_blank', rel: 'noopener noreferrer' }, i.title) : i.title), h('p', { class: 'dim' }, i.why))))]) : h('p', { class: 'gap' }, none('Nothing here yet. Claude fills this in.'))];
  },
  goals() {
    const all = T.items(S.read(GOALS)), on = all.filter(g => !g.done), done = all.filter(g => g.done);
    const days = [6, 5, 4, 3, 2, 1, 0].map(n => { const d = T.daysAgo(n); return { text: S.read(T.dailyPath(d)), l: d.toLocaleDateString('en', { weekday: 'narrow' }), name: d.toLocaleDateString('en', { weekday: 'long' }) }; });
    return [h('h2', null, 'Goals'), h('p', { class: 'dim' }, 'The last seven days, from your daily notes.'),
      on.length ? on.map(g => { const did = T.didGoal(S.read(T.dailyPath()), g.title); return h('div', { class: 'goal' }, h('b', null, g.title), notes(g),
        h('div', { class: 'week', role: 'img', 'aria-label': 'Worked on: ' + (days.filter(d => T.didGoal(d.text, g.title)).map(d => d.name).join(', ') || 'no days yet') }, days.map(d => h('i', { class: T.didGoal(d.text, g.title) ? 'on' : null }, d.l))),
        h('div', { class: 'row' }, h('button', { class: did ? null : 'go', onclick: () => flip(g.title) }, did ? 'Undo today' : 'Did it today'), h('button', { onclick: () => tick(GOALS, g) }, 'Finish goal'))); }) : h('div', { class: 'gap' }, none('No goals yet.')),
      form('newgoal', 'Add a goal', v => S.write(GOALS, T.addItem(S.read(GOALS), 'Goals', v))),
      done.length > 0 && [h('h3', null, 'Finished'), done.map(g => h('div', { class: 'item' }, h('div', null, h('b', null, g.title)), h('button', { onclick: () => tick(GOALS, g) }, 'Reopen')))],
      h('div', { class: 'row gap' }, h('button', { onclick: () => edit(GOALS, '# Goals\n') }, 'Edit as text'))];
  },
  ideas() {
    const f = T.groups(S.read('ideas.md')), list = f.list.flatMap(g => g.items), have = new Set(T.items(S.read(OPEN)).map(i => i.title));
    return [h('h2', null, 'Ideas'), f.updated && h('p', { class: 'dim' }, 'Updated ' + f.updated),
      list.length ? list.map(i => h('div', { class: 'item' }, h('div', null, h('b', null, i.title), h('p', { class: 'dim' }, i.why),
        h('div', { class: 'row gap' }, h('button', { disabled: have.has(i.title), onclick: () => S.write(OPEN, T.addItem(S.read(OPEN), 'Open items', i.title)) }, have.has(i.title) ? 'Added' : 'Add to Today'),
          h('button', { onclick: e => navigator.clipboard.writeText(`Help me start this: ${i.title}. ${i.why}`).then(() => e.target.textContent = 'Copied', () => e.target.textContent = 'Could not copy') }, 'Copy for Claude'))))) : h('div', { class: 'gap' }, none('Nothing here yet. Claude fills this in.'))];
  },
  notes() {
    const list = h('div', { id: 'list' });
    fill(list);
    return [h('h2', null, 'Notes'), h('div', { class: 'row gap' }, h('button', { class: 'go', onclick: () => location.hash = 'new/' }, 'New note')),
      h('input', { id: 'search', class: 'gap', type: 'search', placeholder: 'Search notes', 'aria-label': 'Search notes', value: query, autocomplete: 'off', oninput: e => { query = e.target.value; fill($('list')); } }), list];
  },
  note(path) {
    const text = S.read(path);
    if (text === undefined) return [back(), h('h2', { class: 'gap' }, T.title(path)), none('This note isn’t here. It may have been deleted.')];
    const refs = S.paths().filter(p => p !== path && T.links(S.read(p)).some(l => T.resolve(l, S.paths()) === path));
    return [h('div', { class: 'row' }, back(), h('button', { class: 'go', onclick: () => edit(path) }, 'Edit')),
      h('p', { class: 'dim small gap' }, path), !/^# /m.test(text) && h('h2', null, T.title(path)), md(text, { wiki, toggle: toggles(path) }),
      refs.length > 0 && [h('h3', null, 'Linked from'), refs.map(p => row(p))],
      h('div', { class: 'row gap' }, h('button', { class: 'danger', onclick: e => { const b = e.target; if (b.dataset.sure) { S.remove(path); location.hash = 'notes'; } else { b.dataset.sure = 1; b.textContent = 'Tap again to delete'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Delete note'; }, 4000); } } }, 'Delete note'))];
  },
  new(name) {
    return [back(), h('h2', { class: 'gap' }, 'New note'), h('p', { class: 'dim' }, 'Use a slash to put it in a folder, like maths/graphs.'),
      h('form', { class: 'add', onsubmit: e => { e.preventDefault(); const c = T.cleanPath($('newname').value); if (!c) return; const p = S.paths().find(x => x.toLowerCase() === c.toLowerCase() + '.md'); p ? location.hash = href(p) : edit(c + '.md', `# ${T.title(c)}\n\n`, true); } },
        h('input', { id: 'newname', placeholder: 'Name', 'aria-label': 'Note name', value: name, autocomplete: 'off' }), h('button', { class: 'go' }, 'Create'))];
  },
  settings() {
    const wait = S.waiting();
    return [back(), h('h2', { class: 'gap' }, 'Settings'),
      h('label', { class: 'field' }, 'Sidekick’s name', h('input', { id: 'myname', value: conf.name, maxlength: 24, onchange: e => { conf.name = e.target.value.trim() || 'Sidekick'; S.saveConf(); top(); } })),
      h('h3', null, 'Notes repo'), h('p', null, conf.repo),
      h('p', { class: 'dim small' }, (state.lastSync ? 'Last synced ' + new Date(state.lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Not synced since opening') + (wait ? `. ${wait} waiting to save.` : '. Everything is saved.')),
      state.message && h('p', { class: 'gap' }, state.message),
      h('div', { class: 'row gap' }, h('button', { class: 'go', onclick: () => S.sync() }, 'Sync now'), h('button', { onclick: () => location.hash = 'key' }, 'Change key')),
      h('h3', null, 'This device'), h('p', { class: 'dim' }, wait ? `${wait} ${wait === 1 ? 'note has' : 'notes have'} changes that only exist here. Sync before removing.` : 'Removes your key and the copy of your notes from this device. GitHub keeps everything.'),
      h('div', { class: 'row gap' }, h('button', { class: 'danger', disabled: wait > 0, onclick: async () => { await S.signOut(); location.hash = ''; draw(); } }, 'Remove from this device'))];
  },
  key() {
    const owner = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : '', msg = h('p', { class: 'gap', role: 'status' });
    return [conf.key && back(), h('h2', null, conf.key ? 'Change key' : 'Connect your notes'),
      h('p', { class: 'dim' }, 'Your notes live in your own private GitHub repo. The key stays on this device and is only sent to GitHub.'),
      h('ol', { class: 'steps' }, h('li', null, 'Open ', h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener noreferrer' }, 'GitHub’s new key page')), h('li', null, 'Give it access to only your notes repo'), h('li', null, 'Under permissions, set Contents to Read and write'), h('li', null, 'Generate it, copy it and paste it here')),
      h('form', { onsubmit: async e => {
        e.preventDefault(); const b = e.submitter || e.target.querySelector('button'), old = { ...conf }, repo = $('repo').value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/(\.git)?\/*$/, ''), key = $('key').value.trim();
        if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return msg.textContent = 'Write the repo as owner/name.';
        if (!/^\w{20,}$/.test(key)) return msg.textContent = 'That doesn’t look like a whole key. Copy it again.';
        if (old.key && repo !== old.repo) return msg.textContent = 'To switch repos, first remove this device in Settings.';
        b.disabled = true; msg.textContent = 'Connecting'; connecting = true; Object.assign(conf, { repo, key });
        await S.sync(); connecting = false;
        if (state.status === 'ok') { await S.saveConf(); location.hash = 'today'; draw(); return; }
        Object.assign(conf, old); const m = state.message || 'You seem to be offline.'; const el = document.querySelector('[role=status]'); if (el) el.textContent = m; b.disabled = false;
      } }, h('label', { class: 'field' }, 'Repo', h('input', { id: 'repo', value: conf.repo || (owner ? owner + '/second-brain' : ''), placeholder: 'owner/second-brain', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' })),
        h('label', { class: 'field' }, 'Access key', h('input', { id: 'key', type: 'password', autocomplete: 'off', placeholder: 'github_pat_…' })), h('div', { class: 'row gap' }, h('button', { class: 'go' }, 'Connect')), msg)];
  },
};
const back = () => h('button', { onclick: () => history.length > 1 ? history.back() : location.hash = 'notes' }, 'Back');
const plain = t => t.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^#{1,6} .*$/gm, '').replace(/[#*`>\[\]]/g, '').replace(/\s+/g, ' ').trim();
function row(p, q) {
  let s = plain(S.read(p)); const at = q ? s.toLowerCase().indexOf(q) : -1;
  if (at > 30) s = '…' + s.slice(at - 20);
  const folder = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '', m = p.match(/^daily\/(\d{4})-(\d\d)-(\d\d)\.md$/);
  return h('a', { class: 'note', href: href(p) }, h('b', null, m ? T.longDate(new Date(+m[1], m[2] - 1, +m[3])) : T.title(p)), h('span', null, (folder && !m ? folder + ' · ' : '') + (s.slice(0, 140) || 'Empty')));
}
function fill(list) {
  const q = query.trim().toLowerCase(), all = S.paths().filter(p => !['CLAUDE.md', 'README.md', 'feed.md', 'ideas.md'].includes(p)), words = q.split(/\s+/).filter(Boolean);
  const hit = p => { const t = (p + '\n' + S.read(p)).toLowerCase(); return words.every(w => t.includes(w)); };
  const score = p => T.title(p).toLowerCase().includes(q) ? 0 : 1;
  if (q) { const r = all.filter(hit).sort((a, b) => score(a) - score(b) || a.localeCompare(b)); list.replaceChildren(...(r.length ? r.slice(0, 200).map(p => row(p, words[0])) : [h('p', { class: 'dim gap' }, 'No notes match.')])); return; }
  const daily = all.filter(p => p.startsWith('daily/')).sort().reverse(), rest = all.filter(p => !p.startsWith('daily/')).sort((a, b) => a.localeCompare(b));
  list.replaceChildren(...(rest.length ? rest.map(p => row(p)) : [h('div', { class: 'gap' }, none('No notes yet.'))]), ...(daily.length ? [h('h3', null, 'Daily'), ...daily.map(p => row(p))] : []));
}

// ---------- editor ----------
function edit(path, start = '', fresh = false) {
  editing = { path, start, fresh }; S.held.add(path);
  if (location.hash === '#edit') draw(); else fresh ? location.replace('#edit') : location.hash = 'edit';
}
function editor() {
  const { path, start } = editing;
  const t = h('textarea', { id: 'text', 'aria-label': 'Note text', oninput: () => S.write(path, t.value) });
  t.value = S.read(path) ?? start;
  return h('section', { id: 'editor' }, h('div', { class: 'row' }, h('button', { class: 'go', onclick: () => { const f = editing.fresh; if (f && S.read(path) === undefined) S.write(path, t.value); f ? location.replace(href(path)) : history.back(); } }, 'Done'), h('span', { class: 'dim small' }, path)), t);
}

// ---------- drawing ----------
function top() {
  $('name').textContent = conf.name;
  const n = S.waiting(), s = state.status;
  $('status').textContent = !conf.key ? 'Your notes, your goals' : s === 'syncing' ? 'Syncing' : s === 'offline' ? (n ? `Offline, ${n} waiting to save` : 'Offline, using saved notes') : s === 'error' ? (state.message || 'Something went wrong') : n ? 'Saving' : 'All saved';
  $('tabs').hidden = !conf.key; $('gear').hidden = !conf.key;
}
let shown = '';
function draw() {
  top();
  let [name, ...r] = location.hash.slice(1).split('/'), arg = '';
  try { arg = decodeURIComponent(r.join('/')); } catch {}
  if (name !== 'edit' && editing) { S.held.delete(editing.path); editing = null; S.later(200); }
  if (!conf.key || connecting || name === 'key') name = 'key';
  else if (name === 'edit' && !editing) name = 'notes';
  else if (name !== 'edit' && !Object.hasOwn(views, name)) name = 'today';
  const id = name + '/' + arg, same = id === shown, main = $('main');
  if (same && (name === 'edit' || name === 'key')) return;
  const keep = {}, at = document.activeElement, focus = same && main.contains(at) && at.id ? [at.id, at.selectionStart, at.selectionEnd] : null, y = main.scrollTop;
  if (same) main.querySelectorAll('input[id]').forEach(i => keep[i.id] = i.value);
  main.replaceChildren(name === 'edit' ? editor() : h('section', null, views[name](arg).flat(Infinity)));
  for (const [k, v] of Object.entries(keep)) if ($(k)) $(k).value = v;
  if (focus && $(focus[0])) { const e = $(focus[0]); e.focus({ preventScroll: true }); try { e.setSelectionRange(focus[1], focus[2]); } catch {} }
  main.scrollTop = same ? y : 0; shown = id;
  const tab = name === 'note' || name === 'new' || name === 'edit' ? 'notes' : name;
  $('tabs').querySelectorAll('a').forEach(a => a.hash === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}
let due = 0;
S.onChange(() => { if (!due) due = requestAnimationFrame(() => { due = 0; draw(); }); });
addEventListener('hashchange', draw);
addEventListener('online', () => S.sync());
addEventListener('offline', () => { state.status = 'offline'; top(); });
let day = T.dayKey();
const wake = () => { if (document.hidden) return; if (day !== T.dayKey()) { day = T.dayKey(); draw(); } S.sync(); };
document.addEventListener('visibilitychange', wake);
setInterval(wake, 60000);
$('status').onclick = () => S.sync();

S.open().then(() => { draw(); S.sync(); }, () => { $('main').replaceChildren(h('section', null, h('h2', null, 'Can’t open storage'), h('p', null, 'This browser is blocking storage for this page. Turn off private browsing and try again.'))); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
