import * as S from './store.js';
import * as T from './lib.js';
import { h, inline } from './md.js';
import * as N from './notes.js';
const { wiki } = N;

const $ = id => document.getElementById(id), { conf, state } = S;
const OPEN = 'open-items.md', GOALS = 'goals.md';
let connecting = false;
const edit = (path, start) => { if (S.read(path) === undefined) S.write(path, start); location.hash = N.href(path); };

// ---------- actions ----------
const dayText = d => S.read(T.dailyPath(d)) ?? T.newDaily(d);
const flip = (t, d = new Date()) => S.write(T.dailyPath(d), T.didGoal(dayText(d), t) ? T.undoGoal(dayText(d), t) : T.addToSection(dayText(d), 'Goals', `- [x] ${t}`));
const tick = (path, it) => S.write(path, T.toggleLine(S.read(path) ?? '', it.line, it.raw));
const live = path => T.items(S.read(path)).filter(i => !i.done);

const form = (id, hint, go, button = 'Add') => h('form', { class: 'add', onsubmit: e => { e.preventDefault(); const i = $(id), v = i.value.trim(); if (v) { i.value = ''; go(v); } } },
  h('input', { id, placeholder: hint, 'aria-label': hint, autocomplete: 'off', enterkeyhint: 'done' }), h('button', { class: 'go' }, button));
const none = t => h('p', { class: 'dim' }, S.files.size || state.lastSync ? t : 'Getting your notes');
const notes = it => it.notes.map(n => h('p', { class: 'dim small' }, inline(n, wiki)));

// ---------- time blocks ----------
const BLOCKS = 'Blocks', HOUR = 60;                  // HOUR: pixels per hour, same as .timeline in style.css
let day = T.dayKey(), pick = day, tlTop = null;      // tlTop: where the timeline is scrolled to; null picks a good place
const choose = key => { pick = key; tlTop = null; draw(); };
const svg = path => { const s = h('span', { class: 'ico', 'aria-hidden': 'true' }); s.innerHTML = `<svg viewBox="0 0 24 24"><path d="${path}"/></svg>`; return s; };
const bell = () => { const s = svg('M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21.5h4'); s.classList.add('bell'); s.removeAttribute('aria-hidden'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Reminder on'); return s; };
function dayBar(d, isToday) {
  const move = n => choose(T.dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)));
  const add = () => { const n = new Date(), s = isToday ? Math.min(Math.ceil((n.getHours() * 60 + n.getMinutes()) / 30) * 30, 1410) : 540; blockForm(d, { start: s, end: Math.min(s + 60, 1440) }); };
  return h('div', { class: 'daybar' }, h('h2', null, d.toLocaleDateString('en-GB', { weekday: 'long' }), h('small', null, d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }))),
    !isToday && h('button', { id: 'totoday', onclick: () => choose(T.dayKey()) }, 'Today'),
    h('button', { id: 'prevday', class: 'arrow', 'aria-label': 'Previous day', onclick: () => move(-1) }, svg('M15 5l-7 7 7 7')),
    h('button', { id: 'nextday', class: 'arrow', 'aria-label': 'Next day', onclick: () => move(1) }, svg('M9 5l7 7-7 7')),
    h('button', { id: 'addblock', class: 'go plus', 'aria-label': 'Add a block', title: 'Add a block', onclick: add }, svg('M12 5v14M5 12h14')));
}
function timeline(d, isToday) {
  const list = T.lanes(T.blocks(S.read(T.dailyPath(d)), BLOCKS)), n = new Date(), mins = n.getHours() * 60 + n.getMinutes(), px = m => m * HOUR / 60 + 'px';
  let from = null;
  const at = e => Math.max(0, Math.min(1439, (e.clientY - grid.getBoundingClientRect().top) / HOUR * 60)), ghost = h('div', { class: 'ghost', hidden: true });
  const range = (a, b) => { const s = Math.floor(Math.min(a, b) / 15) * 15; return { start: s, end: Math.min(1440, Math.max(s + 15, Math.ceil(Math.max(a, b) / 15) * 15)) }; };
  const grid = h('div', { class: 'grid',
    onpointerdown: e => { from = e.pointerType === 'mouse' && e.button === 0 && e.target === grid ? at(e) : null; },
    onpointermove: e => { if (from === null || !(e.buttons & 1) || Math.abs(at(e) - from) < 12) return; const r = range(from, at(e)); ghost.hidden = false; ghost.style.top = px(r.start); ghost.style.height = px(r.end - r.start); ghost.textContent = T.clock(r.start) + ' to ' + T.clock(r.end); },
    onclick: e => {
      const a = from, b = at(e); from = null; ghost.hidden = true; if (e.target !== grid) return;
      if (a !== null && Math.abs(b - a) >= 12) return blockForm(d, range(a, b));
      const s = Math.floor(b / 30) * 30; blockForm(d, { start: s, end: Math.min(s + 60, 1440) });
    } }, ghost,
    list.map(b => {
      const e = h('button', { id: 'block' + b.line, class: 'block' + (b.done ? ' done' : '') + (b.end - b.start < 45 ? ' short' : '') + (isToday && !b.done && b.start <= mins && mins < b.end ? ' current' : ''), onclick: () => blockForm(d, b) },
        h('b', null, b.title, b.remind != null && bell()), h('span', null, `${T.clock(b.start)} to ${T.clock(b.end)}${b.done ? ', done' : ''}`));
      e.style.cssText = `top:${px(b.start)};height:${Math.max(22, (b.end - b.start) * HOUR / 60 - 2)}px;left:${b.lane / b.lanes * 100}%;width:calc(${100 / b.lanes}% - 3px)`; return e;
    }));
  if (isToday) { const l = h('div', { class: 'nowline', 'aria-hidden': 'true' }); l.style.top = px(mins); grid.append(l); }
  const hours = h('div', { class: 'hours', 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('span', null, i ? T.clock(i * 60) : '')));
  const box = h('div', { id: 'timeline', class: 'timeline', role: 'group', tabindex: '0', 'aria-label': 'Time blocks', onscroll: () => { if (box.isConnected) tlTop = box.scrollTop; } }, hours, grid);
  box.start = Math.max(0, ((isToday ? mins : list[0]?.start ?? 480) - 60) * HOUR / 60);
  return box;
}
// A dialog sits outside the page, so a sync redrawing the page never disturbs what is being typed.
function blockForm(d, b) {
  const path = T.dailyPath(d), field = (label, props) => { const i = h('input', props); return [i, h('label', { class: 'field' }, label, i)]; };
  const [name, nameL] = field('What', { value: b.title || '', required: true, autocomplete: 'off', list: 'blockideas', placeholder: 'Deep work, reading, gym', enterkeyhint: 'done' });
  const [from, fromL] = field('From', { type: 'time', value: T.clock(b.start), required: true }), [to, toL] = field('To', { type: 'time', value: T.clock(b.end % 1440), required: true });
  const times = [...new Set([0, 5, 10, 30, 60, ...(b.remind != null ? [b.remind] : [])])].sort((x, y) => x - y);
  const remind = h('select', { onchange: () => { hint(); if (remind.value) askNotify().then(hint); } }, h('option', { value: '' }, 'No reminder'), times.map(n => h('option', { value: n, selected: b.remind === n }, n === 0 ? 'When it starts' : n === 60 ? '1 hour before' : `${n} minutes before`)));
  const about = h('p', { class: 'dim small', role: 'status' }), hint = () => about.textContent = !remind.value ? '' : (!('Notification' in window) || Notification.permission === 'denied' ? 'Notifications are off for Pie here, so it will remind you inside the app.' : 'Pie has to be open on this device to remind you.') + ' For an alert when it is closed, also add it to your calendar.';
  const calendar = () => { const s = T.mins(from.value), f = T.mins(to.value) || 1440, w = m => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, m); return T.dayKey(x).replaceAll('-', '') + 'T' + T.clock(x.getHours() * 60 + x.getMinutes()).replace(':', '') + '00'; };
    if (!name.value.trim()) return msg.textContent = 'Give the block a name.'; if (!(f > s)) return msg.textContent = 'The end has to be after the start.';
    msg.textContent = ''; open('https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: name.value.trim(), dates: w(s) + '/' + w(f) }), '_blank', 'noopener,noreferrer'); };
  const msg = h('p', { class: 'warn', role: 'alert' }), close = () => box.close(); hint();
  // Change this block's own line, wherever it is now. If it was removed elsewhere, put it back.
  const save = line => { const t = dayText(d); S.write(path, b.raw && t.split('\n').includes(b.raw) ? T.replaceLine(t, b.raw, line) : line === null ? t : T.sortBlocks(T.addToSection(t, BLOCKS, line), BLOCKS)); close(); };
  const box = h('dialog', { class: 'sheet', 'aria-label': b.raw ? 'Edit block' : 'New block', onclose: () => box.remove(), onclick: e => { if (e.target === box) close(); } },
    h('form', { onsubmit: e => {
      e.preventDefault(); const s = T.mins(from.value), f = T.mins(to.value) || 1440, t = name.value.trim();
      if (!t) return msg.textContent = 'Give the block a name.';
      if (f <= s) return msg.textContent = 'The end has to be after the start.';
      save(T.blockLine({ start: s, end: f, title: t, done: b.done, remind: remind.value === '' ? null : +remind.value }));
    } }, h('h3', null, b.raw ? 'Edit block' : 'New block'), nameL, h('datalist', { id: 'blockideas' }, [...live(GOALS), ...live(OPEN)].map(i => h('option', { value: i.title }))),
      h('div', { class: 'times' }, fromL, toL), h('label', { class: 'field' }, 'Remind me', remind), about, msg,
      h('div', { class: 'row gap' }, h('button', { class: 'go' }, 'Save'), b.raw && h('button', { type: 'button', onclick: () => save(T.blockLine({ ...b, done: !b.done })) }, b.done ? 'Not done' : 'Mark done'),
        b.raw && h('button', { type: 'button', class: 'danger', onclick: () => save(null) }, 'Delete'), h('button', { type: 'button', onclick: calendar }, 'Add to Google Calendar'), h('button', { type: 'button', onclick: close }, 'Cancel'))));
  document.body.append(box); box.showModal(); if (!b.raw) name.focus();
}

// ---------- reminders ----------
// They show while Pie is open, also in a background tab. This device remembers which it has shown.
const askNotify = async () => { if ('Notification' in window && Notification.permission === 'default') try { await Notification.requestPermission(); } catch {} };
const TOLD = 'pie-reminded', told = () => { try { return JSON.parse(localStorage.getItem(TOLD)) || []; } catch { return []; } };
async function remindNow() {
  if (!conf.key) return;
  const seen = told(), list = T.due(d => S.read(T.dailyPath(d)), BLOCKS).filter(b => !seen.includes(b.key)); if (!list.length) return;
  try { localStorage.setItem(TOLD, JSON.stringify([...seen, ...list.map(b => b.key)].slice(-200))); } catch {}
  for (const b of list) {
    const when = `${T.clock(b.start)} to ${T.clock(b.end)}`; let sent = false;
    if ('Notification' in window && Notification.permission === 'granted') try {
      const r = await navigator.serviceWorker?.getRegistration(), o = { body: when, tag: b.key, icon: 'icon-192.png' };
      if (r?.active) await r.showNotification(b.title, o); else new Notification(b.title, o); sent = true;
    } catch {}
    if (!sent || !document.hidden) toast(b.title, when);
  }
}
function toast(title, when) {
  const e = h('div', { class: 'toast', role: 'alert' }, h('div', null, h('b', null, title), h('span', null, when)), h('button', { onclick: () => e.remove() }, 'OK'));
  let box = $('toasts'); if (!box) document.body.append(box = h('div', { id: 'toasts' })); box.append(e);
}
setInterval(remindNow, 10000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) remindNow(); });

// ---------- planner ----------
// Months have no page of their own: a quarter's page holds its three months.
const LEVEL = { week: 'Week', quarter: 'Quarter', year: 'Year', five: '5 years' }, INSIDE = { five: 'Years', year: 'Quarters' };
let level = 'week';                                  // the level last looked at, for coming back to the tab
const planHref = p => '#planner/' + p.key;
// A period's goals are its own and those of every period inside it, down to the weeks. Each comes with the period whose file it is in.
const goalsIn = p => [...T.items(S.read(p.path)).map(i => ({ q: p, i })), ...T.childrenOf(p).flatMap(goalsIn)];
const score = p => { const l = goalsIn(p).map(g => g.i); return l.length ? `${l.filter(i => i.done).length} of ${l.length} done` : ''; };
const addPlan = (p, t) => S.write(p.path, T.addItem(S.read(p.path), p.head, t));
function planBar(p) {
  const now = T.thisPeriod(p.level), to = q => location.hash = planHref(q), what = LEVEL[p.level].toLowerCase(), s = score(p);
  return [h('div', { class: 'seg', role: 'group', 'aria-label': 'Plan for' }, Object.keys(LEVEL).map(l => h('a', { href: planHref(T.atLevel(p, l)), 'aria-current': l === p.level ? 'true' : null }, LEVEL[l]))),
    h('div', { class: 'daybar' }, h('h2', null, p.name, h('small', null, p.sub + (s ? ', ' + s : ''))),
      p.key !== now.key && h('button', { id: 'plannow', onclick: () => to(now) }, 'Now'),
      h('button', { id: 'prevplan', class: 'arrow', 'aria-label': 'Previous ' + what, onclick: () => to(T.period(p.level, p.start - p.span)) }, svg('M15 5l-7 7 7 7')),
      h('button', { id: 'nextplan', class: 'arrow', 'aria-label': 'Next ' + what, onclick: () => to(T.period(p.level, p.start + p.span)) }, svg('M9 5l7 7-7 7')))];
}
// Moves a goal, its notes and its tick to another period's file.
function moveGoal(p, it, q, title = it.title) {
  const r = T.takeItem(S.read(p.path) ?? '', it); if (!r) return false;
  let t = T.addItem(S.read(q.path), q.head, title); if (it.done) { const n = t.lastIndexOf('- [ ] '); t = t.slice(0, n) + '- [x] ' + t.slice(n + 6); }
  S.write(q.path, t + r.notes.map(n => n + '\n').join('')); S.write(p.path, r.text); return true;
}
// Dragging by the handle, with a mouse or a finger. The page is not redrawn until the goal is dropped.
let dragging = false;
function dragGoal(e, p, it) {
  if (dragging || e.button > 0) return; e.preventDefault();
  const grip = e.currentTarget, row = grip.closest('.plan'), main = $('main'), y0 = e.clientY + main.scrollTop; let y = e.clientY, x = e.clientX, zone = null, frame = 0;
  dragging = true; grip.setPointerCapture(e.pointerId); row.classList.add('moving');
  const step = () => {
    const box = main.getBoundingClientRect(); main.scrollTop += y < box.top + 60 ? -8 : y > box.bottom - 60 ? 8 : 0;
    row.style.transform = `translateY(${y + main.scrollTop - y0}px)`;
    const z = document.elementFromPoint(x, y)?.closest('[data-drop]') || null; if (z !== zone) { zone?.classList.remove('over'); zone = z; if (z && z.dataset.drop !== p.key) z.classList.add('over'); }
    frame = requestAnimationFrame(step);
  };
  const end = ok => { cancelAnimationFrame(frame); grip.onpointermove = grip.onpointerup = grip.onpointercancel = null; row.classList.remove('moving'); row.style.transform = ''; zone?.classList.remove('over'); dragging = false;
    const q = ok && zone && zone.dataset.drop !== p.key && T.parsePeriod(zone.dataset.drop); if (q) moveGoal(p, it, q); draw(); };
  grip.onpointermove = m => { x = m.clientX; y = m.clientY; }; grip.onpointerup = () => end(true); grip.onpointercancel = () => end(false); step();
}
const planRow = (p, i, drag, label) => h('div', { class: 'item plan' }, h('button', { id: `plan${p.key}-${i.line}`, class: 'tick' + (i.done ? ' on' : ''), role: 'checkbox', 'aria-checked': String(i.done), 'aria-label': i.title, onclick: () => tick(p.path, i) }),
  h('div', null, h('button', { class: 'planname' + (i.done ? ' done' : ''), title: 'Edit', onclick: () => planForm(p, i) }, i.title), label && h('p', { class: 'dim small' }, label), notes(i)),
  drag && h('span', { class: 'grip', 'aria-hidden': 'true', title: 'Drag to another month', onpointerdown: e => dragGoal(e, p, i) }, svg('M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01')));
const planMonth = m => h('div', { class: 'month', 'data-drop': m.key }, h('h3', null, m.name, m.key === T.thisPeriod('month').key && h('em', null, 'Now'), h('small', null, score(m))),
  goalsIn(m).map(g => planRow(g.q, g.i, g.q === m, g.q !== m && g.q.name)), form('newplan-' + m.key, 'Add a goal for ' + m.name, t => addPlan(m, t)),
  h('div', { class: 'weeks', role: 'group', 'aria-label': 'Weeks of ' + m.name }, T.childrenOf(m).map(w => h('a', { href: planHref(w), 'aria-current': w.key === T.thisPeriod('week').key ? 'date' : null }, w.name))));
function planForm(p, it) {
  const next = T.period(p.level, p.start + p.span), text = () => S.read(p.path) ?? '', close = () => box.close();
  const name = h('input', { value: it.title, required: true, autocomplete: 'off', enterkeyhint: 'done' });
  const move = () => { moveGoal(p, it, next); close(); };
  const quarter = p.level === 'quarter' ? p : p.level === 'month' ? T.parentOf(p) : null;     // a goal can sit in a quarter without a month
  const when = quarter && h('select', null, [quarter, ...T.childrenOf(quarter)].map(q => h('option', { value: q.key, selected: q.key === p.key }, q === quarter ? 'Any month' : q.name)));
  const box = h('dialog', { class: 'sheet', 'aria-label': 'Edit goal', onclose: () => box.remove(), onclick: e => { if (e.target === box) close(); } },
    h('form', { onsubmit: e => { e.preventDefault(); const t = name.value.trim(); if (!t) return; if (when && when.value !== p.key && moveGoal(p, it, T.parsePeriod(when.value), t)) return close(); const r = T.renameItem(text(), it, t); if (r === null) addPlan(p, t); else S.write(p.path, r); close(); } },
      h('h3', null, 'Edit goal'), h('label', { class: 'field' }, 'Goal', name), when && h('label', { class: 'field' }, 'Month', when),
      h('div', { class: 'row gap' }, h('button', { class: 'go' }, 'Save'), !it.done && h('button', { type: 'button', onclick: move }, 'Move to ' + next.full),
        h('button', { type: 'button', class: 'danger', onclick: () => { const r = T.takeItem(text(), it); if (r) S.write(p.path, r.text); close(); } }, 'Delete'), h('button', { type: 'button', onclick: close }, 'Cancel'))));
  document.body.append(box); box.showModal();
}

// ---------- tabs ----------
const views = {
  today() { const d = T.fromKey(pick), isToday = pick === T.dayKey(); return [dayBar(d, isToday), timeline(d, isToday)]; },
  planner(arg) {
    const at = T.parsePeriod(arg) || T.thisPeriod(level), p = at.level === 'month' ? T.parentOf(at) : at, list = T.items(S.read(p.path)), up = p.level === 'week' ? null : T.parentOf(p), above = up ? live(up.path) : [], inside = T.childrenOf(p); level = p.level;
    const q = p.level === 'quarter', own = [list.length ? list.map(i => planRow(p, i, q)) : none(q ? 'No goals here yet.' : `No goals for ${p.full} yet.`), form('newplan', 'Add a goal', t => addPlan(p, t))];
    return [planBar(p), q ? h('div', { class: 'month any', 'data-drop': p.key }, h('h3', null, 'Any month'), own.flat()) : own,
      // A month's goals show in its weeks too, and every period lists all the goals inside it. Each goal stays in its own file, so a tick in one place shows in all.
      p.level === 'week' && T.monthsIn(p).map(m => { const l = T.items(S.read(m.path)); return l.length > 0 && [h('h3', null, h('a', { href: planHref(m) }, m.full), ' goals'), l.map(i => planRow(m, i))]; }),
      p.level === 'quarter' ? inside.map(planMonth) : inside.length > 0 && [h('h3', null, INSIDE[p.level]), inside.map(c => { const l = goalsIn(c); return [h('a', { class: 'note' + (l.length ? ' has' : ''), href: planHref(c) }, h('b', null, c.name, c.key === T.thisPeriod(c.level).key && h('em', null, 'Now')), h('span', null, score(c) || 'No goals yet')), l.length > 0 && h('div', { class: 'inside' }, l.map(g => planRow(g.q, g.i, false, g.q !== c && g.q.name)))]; })],
      above.length > 0 && [h('h3', null, 'Bigger picture: ', h('a', { href: planHref(up) }, up.full)), h('ul', { class: 'above' }, above.map(i => h('li', null, i.title)))]];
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
        h('div', { class: 'row gap' }, h('button', { disabled: have.has(i.title), onclick: () => S.write(OPEN, T.addItem(S.read(OPEN), 'Open items', i.title)) }, have.has(i.title) ? 'Added' : 'Add to open items'),
          h('button', { onclick: e => navigator.clipboard.writeText(`Help me start this: ${i.title}. ${i.why}`).then(() => e.target.textContent = 'Copied', () => e.target.textContent = 'Could not copy') }, 'Copy for Claude'))))) : h('div', { class: 'gap' }, none('Nothing here yet. Claude fills this in.'))];
  },
  ...N.views,
  settings() {
    const wait = S.waiting();
    return [back(), h('h2', { class: 'gap' }, 'Settings'),
      h('label', { class: 'field' }, 'Its name', h('input', { id: 'myname', value: conf.name, maxlength: 24, onchange: e => { conf.name = e.target.value.trim() || 'Pie'; S.saveConf(); top(); } })),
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

// ---------- drawing ----------
function top() {
  $('name').textContent = conf.name;
  const n = S.waiting(), s = state.status;
  $('status').textContent = !conf.key ? 'Your notes, your goals' : s === 'syncing' ? 'Syncing' : s === 'offline' ? (n ? `Offline, ${n} waiting to save` : 'Offline, using saved notes') : s === 'error' ? (state.message || 'Something went wrong') : n ? 'Saving' : 'All saved';
  document.querySelectorAll('[data-status]').forEach(e => e.textContent = s === 'ok' && !n ? e.dataset.folder || 'Saved' : $('status').textContent);
  $('tabs').hidden = !conf.key; $('gear').hidden = !conf.key;
}
let shown = '';
function draw(force) {
  if (dragging) return;
  top();
  let [name, ...r] = location.hash.slice(1).split('/'), arg = '';
  try { arg = decodeURIComponent(r.join('/')); } catch {}
  if (!conf.key || connecting || name === 'key') name = 'key';
  else if (!Object.hasOwn(views, name)) name = 'today';
  const id = name + '/' + arg, same = id === shown, main = $('main');
  if (same && name === 'key') return;
  if (same && !force && (name === 'graph' || (name === 'note' && N.refresh()))) return;
  if (!same) N.close();
  document.body.dataset.view = name;
  const keep = {}, at = document.activeElement, focus = same && main.contains(at) && at.id ? [at.id, at.selectionStart, at.selectionEnd] : null, y = main.scrollTop;
  if (same) main.querySelectorAll('input[id]').forEach(i => keep[i.id] = i.value);
  main.replaceChildren(N.views[name] ? h('section', { class: 'wide' }, views[name](arg)) : h('section', null, views[name](arg).flat(Infinity)));
  top();
  for (const [k, v] of Object.entries(keep)) if ($(k)) $(k).value = v;
  if (focus && $(focus[0])) { const e = $(focus[0]); e.focus({ preventScroll: true }); try { e.setSelectionRange(focus[1], focus[2]); } catch {} }
  main.scrollTop = same ? y : 0; shown = id;
  if (!same) tlTop = null;
  const tl = $('timeline'); if (tl) tl.scrollTop = tlTop ?? tl.start;
  const tab = N.views[name] ? 'notes' : name;
  $('tabs').querySelectorAll('a').forEach(a => a.hash === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}
let due = 0;
S.onChange(() => { if (!due) due = requestAnimationFrame(() => { due = 0; draw(); }); });
addEventListener('hashchange', () => draw());
N.onRedraw(() => draw(true));
document.body.append(N.toolbar());
// Keep the toolbar above the on-screen keyboard.
const vv = visualViewport, fit = () => { const up = vv.height < innerHeight - 80; document.body.style.height = up ? vv.height + 'px' : ''; if (up) scrollTo(0, 0); };
vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit);
addEventListener('online', () => S.sync());
addEventListener('offline', () => { state.status = 'offline'; top(); });
const wake = () => { if (document.hidden) return; if (day !== T.dayKey()) { const was = day; day = T.dayKey(); if (pick === was) choose(day); else draw(); } S.sync(); };
document.addEventListener('visibilitychange', () => { wake(); update(); });
setInterval(wake, 60000);
$('status').onclick = () => S.sync();

S.open().then(() => { draw(); S.sync(); }, () => { $('main').replaceChildren(h('section', null, h('h2', null, 'Can’t open storage'), h('p', null, 'This browser is blocking storage for this page. Turn off private browsing and try again.'))); });
// New versions: look for one whenever the app comes to the front, then reload into it once nothing is being typed.
let worker = null, stale = false;
const busy = () => !document.hidden && (document.querySelector('dialog') || document.activeElement?.matches('input, textarea, [contenteditable=true]'));
const swap = () => { if (stale && !busy()) { stale = false; location.reload(); } };
function update() { swap(); if (!document.hidden) worker?.update().catch(() => {}); }
if ('serviceWorker' in navigator) {
  const old = navigator.serviceWorker.controller;      // none on the very first visit, when the page is already the newest
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (old) { stale = true; swap(); } });
  navigator.serviceWorker.register('sw.js').then(r => worker = r, () => {});
  setInterval(swap, 5000);
}
