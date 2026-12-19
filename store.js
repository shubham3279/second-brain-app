// Notes on this device (IndexedDB) and syncing them with a GitHub repo.
// Each file: { path, text, base, sha }. base is the text last seen on GitHub; text !== base means it still has to be sent.
import { merge, IMAGE, find } from './lib.js';

export const files = new Map();
const pics = new Map();                 // image path -> its id on GitHub; the image itself is fetched when needed
export const state = { status: 'idle', message: '', lastSync: 0 };
export const conf = { repo: '', key: '', name: 'Pie' };
export const held = new Set();          // notes with a half-typed character: left alone until it lands
let db, changed = () => {}, timer = 0, running = null, again = false;
export const onChange = f => changed = f;

// ---------- device storage ----------
const tx = (store, mode, f) => new Promise((ok, no) => {
  const t = db.transaction(store, mode), r = f(t.objectStore(store));
  t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error);
});
const keep = f => tx('files', 'readwrite', s => s.put({ ...f })).catch(() => { state.status = 'error'; state.message = 'This device could not save. Free up some space.'; changed(); });
const drop = path => tx('files', 'readwrite', s => s.delete(path)).catch(() => {});
export const saveConf = () => tx('meta', 'readwrite', s => s.put({ ...conf }, 'conf'));

export async function open() {
  db = await new Promise((ok, no) => {
    const r = indexedDB.open('second-brain', 2);
    r.onupgradeneeded = () => { const d = r.result, has = n => d.objectStoreNames.contains(n); if (!has('files')) d.createObjectStore('files', { keyPath: 'path' }); if (!has('meta')) d.createObjectStore('meta'); if (!has('blobs')) d.createObjectStore('blobs'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  Object.assign(conf, await tx('meta', 'readonly', s => s.get('conf')) || {});
  if (conf.name === 'Sidekick') conf.name = 'Pie';
  for (const f of await tx('files', 'readonly', s => s.getAll())) files.set(f.path, f);
  for (const [p, sha] of await tx('meta', 'readonly', s => s.get('pics')) || []) pics.set(p, sha);
  navigator.storage?.persist?.().catch(() => {});
}

export async function signOut() {
  clearTimeout(timer);
  conf.key = ''; files.clear(); pics.clear(); shown.clear();
  await tx('blobs', 'readwrite', s => s.clear()); await tx('meta', 'readwrite', s => s.delete('pics'));
  await tx('files', 'readwrite', s => s.clear()); await saveConf();
  state.status = 'idle'; state.message = ''; state.lastSync = 0;
}

// ---------- editing ----------
const dirty = f => f.gone || f.text !== f.base;
export const waiting = () => [...files.values()].filter(dirty).length;
export const paths = () => [...files.values()].filter(f => !f.gone).map(f => f.path);
export const read = path => { const f = files.get(path); return f && !f.gone ? f.text : undefined; };

export function write(path, text, wait) {
  const f = files.get(path) || { path, base: undefined, sha: undefined };
  if (f.text === text && !f.gone) return;
  f.text = text; f.gone = false;
  files.set(path, f); keep(f); changed(); later(wait);
}
export function remove(path) {
  const f = files.get(path); if (!f) return;
  if (!f.sha) { files.delete(path); drop(path); } else { f.gone = true; keep(f); }
  changed(); later();
}
export const later = (ms = 1500) => { clearTimeout(timer); timer = setTimeout(sync, ms); };

// ---------- GitHub ----------
class Fail extends Error { constructor(status, text) { super(text); this.status = status; } }
async function api(path, opt = {}) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 30000);
  try {
    const r = await fetch(`https://api.github.com/repos/${conf.repo}${path}`, {
      ...opt, cache: 'no-store', signal: stop.signal,
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${conf.key}`, 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (!r.ok) throw new Fail(r.status, (await r.json().catch(() => ({}))).message || '');
    return await r.json();
  } finally { clearTimeout(t); }
}
const enc = s => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 8192) o += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(o); };
const dec = s => new TextDecoder().decode(bytes(s));
const bytes = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
const url = p => '/contents/' + p.split('/').map(encodeURIComponent).join('/');
const fresh = f => f.sentAt && Date.now() - f.sentAt < 120000;   // GitHub can briefly list the version before our last save

async function pull() {
  let tree;
  try { tree = await api('/git/trees/HEAD?recursive=1'); }
  catch (e) { if (e.status === 409) tree = { tree: [] }; else throw e; }   // 409: empty repo
  const remote = new Map(tree.tree.filter(x => x.type === 'blob' && /\.md$/i.test(x.path)).map(x => [x.path, x.sha]));
  const seen = tree.tree.filter(x => x.type === 'blob' && IMAGE.test(x.path)).map(x => [x.path, x.sha]);
  if (JSON.stringify(seen) !== JSON.stringify([...pics])) { pics.clear(); for (const [p, s] of seen) pics.set(p, s); tx('meta', 'readwrite', s => s.put(seen, 'pics')).catch(() => {}); }
  const want = [...remote].filter(([p, sha]) => {
    const f = files.get(p);
    return !held.has(p) && (!f || (f.sha !== sha && !(fresh(f) && f.old?.includes(sha))));
  });
  const next = async () => {
    for (let x; (x = want.pop());) {
      const [path, sha] = x, text = dec((await api('/git/blobs/' + sha)).content);
      if (held.has(path)) continue;
      const f = files.get(path) || { path };
      const mine = f.text !== undefined && f.text !== f.base;
      f.text = mine ? merge(f.base ?? '', f.text, text) : text;
      f.gone = false;                                       // changed elsewhere after a delete here: the note wins
      f.base = text; f.sha = sha; delete f.sentAt;
      files.set(path, f); await keep(f);
    }
  };
  await Promise.all(Array.from({ length: 6 }, next));
  if (!tree.truncated) for (const f of [...files.values()]) {
    if (remote.has(f.path) || !f.sha || held.has(f.path) || (fresh(f) && f.old?.includes(undefined))) continue;
    if (f.text !== f.base && !f.gone) { f.sha = undefined; f.base = undefined; keep(f); }   // deleted elsewhere, edited here: keep it
    else { files.delete(f.path); drop(f.path); }
  }
}

async function push() {
  for (const f of [...files.values()].filter(f => dirty(f) && !held.has(f.path))) {
    if (f.gone) {
      await api(url(f.path), { method: 'DELETE', body: JSON.stringify({ message: `Delete ${f.path}`, sha: f.sha }) });
      if (f.gone) { files.delete(f.path); drop(f.path); } else { f.sha = f.base = undefined; keep(f); }
      continue;
    }
    const text = f.text, before = f.sha;
    const r = await api(url(f.path), { method: 'PUT', body: JSON.stringify({ message: `Update ${f.path}`, content: enc(text), ...(before ? { sha: before } : {}) }) });
    f.old = [...(fresh(f) ? f.old || [] : []), before]; f.sha = r.content.sha; f.base = text; f.sentAt = Date.now();
    await keep(f);
  }
}

// ---------- images ----------
const shown = new Map(), types = { svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
async function blob(path, sha) {
  const have = await tx('blobs', 'readonly', s => s.get(sha)); if (have) return have;
  const ext = path.split('.').pop().toLowerCase(), b = new Blob([bytes((await api('/git/blobs/' + sha)).content)], { type: types[ext] || 'image/' + ext });
  await tx('blobs', 'readwrite', s => s.put(b, sha)).catch(() => {});
  return b;
}
// An address for showing an image named in a note, or null if there is no such image.
export async function image(name, from) {
  let n = name; try { n = decodeURIComponent(name); } catch {}
  const path = find(n, [...pics.keys()], from); if (!path) return null;
  const sha = pics.get(path);
  if (!shown.has(sha)) shown.set(sha, blob(path, sha).then(b => URL.createObjectURL(b)).catch(e => { shown.delete(sha); throw e; }));
  return shown.get(sha);
}
let filling = false;
async function fill() {                  // keep images for offline reading, a few at a time
  if (filling || navigator.connection?.saveData) return; filling = true;
  try { const got = new Set(await tx('blobs', 'readonly', s => s.getAllKeys())), list = [...pics].filter(x => !got.has(x[1])); const next = async () => { for (let x; (x = list.pop());) await blob(...x); }; await Promise.all([next(), next(), next()]); } catch {}
  filling = false;
}

const explain = e =>
  e.status === 401 ? 'GitHub did not accept the access key. It may have expired.'
  : e.status === 404 ? 'GitHub can’t find that repo with this key. Check the repo name and the key’s access.'
  : e.status === 403 || e.status === 429 ? (/rate/i.test(e.message) ? 'GitHub asked us to slow down. Trying again soon.' : 'The key can’t save notes. It needs Contents: Read and write.')
  : e.status === 409 || e.status === 422 ? 'GitHub has a newer version of a note. Trying again soon.'
  : 'GitHub did not answer. Trying again soon.';

export function sync() {
  if (!conf.key || !conf.repo) return Promise.resolve();
  if (running) { again = true; return running; }
  return running = (async () => {
    clearTimeout(timer); state.status = 'syncing'; changed();
    try {
      for (let n = 0; ; n++) {
        await pull(); changed();
        try { await push(); break; }
        catch (e) { if ((e.status !== 409 && e.status !== 422) || n > 2) throw e; for (const f of files.values()) delete f.sentAt; await new Promise(r => setTimeout(r, 600 * (n + 1))); }
      }
      state.status = 'ok'; state.message = ''; state.lastSync = Date.now(); fill();
    } catch (e) {
      const off = !e.status && !navigator.onLine || e instanceof TypeError || e.name === 'AbortError';
      state.status = off ? 'offline' : 'error'; state.message = off ? '' : explain(e);
    }
    running = null; changed();
    if (again) { again = false; later(300); }
  })();
}
