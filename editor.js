// The note editor: markdown that formats itself as you type, and shows its symbols only where the cursor is.
import * as C from './vendor/editor.js';
import { h } from './md.js';
import * as T from './lib.js';
const { EditorState, EditorView, Decoration, WidgetType, syntaxTree, tags: t } = C;

let known = () => true, opened = null;
const fromOutside = C.Annotation.define();
const mode = m => new C.LanguageSupport(C.StreamLanguage.define(m));
const lang = (name, alias, support) => C.LanguageDescription.of({ name, alias, support });
const codeLanguages = [
  lang('cpp', ['c', 'c++', 'h', 'hpp'], C.cpp()), lang('python', ['py'], C.python()), lang('systemverilog', ['sv', 'verilog', 'v'], mode(C.verilog)),
  lang('bash', ['sh', 'shell', 'zsh'], mode(C.shell)), lang('tcl', [], mode(C.tcl)),
];
const style = C.HighlightStyle.define([
  { tag: t.strong, fontWeight: '700' }, { tag: t.emphasis, fontStyle: 'italic' }, { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.monospace, fontFamily: 'ui-monospace,Menlo,monospace', fontSize: '.92em' }, { tag: [t.processingInstruction, t.url], color: 'var(--dim)' },
  { tag: [t.keyword, t.modifier, t.definitionKeyword], color: 'var(--c1)' }, { tag: [t.string, t.special(t.string)], color: 'var(--c2)' },
  { tag: [t.number, t.bool, t.atom], color: 'var(--c3)' }, { tag: t.comment, color: 'var(--dim)', fontStyle: 'italic' }, { tag: [t.typeName, t.function(t.variableName)], color: 'var(--c4)' },
]);

class Bullet extends WidgetType { eq() { return true; } toDOM() { return h('span', { class: 'cm-dot' }, '•'); } ignoreEvent() { return false; } }
class Rule extends WidgetType { eq() { return true; } toDOM() { return h('span', { class: 'cm-rule' }); } ignoreEvent() { return false; } }
class Box extends WidgetType {
  constructor(on) { super(); this.on = on; }
  eq(o) { return o.on === this.on; }
  toDOM(view) {
    const b = h('span', { class: 'cm-box' + (this.on ? ' on' : ''), role: 'checkbox', 'aria-checked': String(this.on) });
    b.onmousedown = e => { e.preventDefault(); const p = view.posAtDOM(b); view.dispatch({ changes: { from: p + 1, to: p + 2, insert: this.on ? ' ' : 'x' } }); };
    return b;
  }
}
class Maths extends WidgetType {
  constructor(s, block) { super(); this.s = s; this.block = block; }
  eq(o) { return o.s === this.s && o.block === this.block; }
  toDOM() { const e = h(this.block ? 'div' : 'span', { class: this.block ? 'cm-maths' : null }); C.katex.render(this.s, e, { displayMode: this.block, throwOnError: false }); return e; }
  ignoreEvent() { return false; }
}

class Picture extends WidgetType {
  constructor(src, size, alt) { super(); this.key = src + '|' + (size || ''); this.make = v => opened.picture(src, size, alt, () => v.requestMeasure()); }
  eq(o) { return o.key === this.key; }
  toDOM(v) { return this.make(v); }
  ignoreEvent() { return false; }
}

const hide = Decoration.replace({}), mark = c => Decoration.mark({ class: c }), line = c => Decoration.line({ class: c });
const touches = (state, from, to) => state.selection.ranges.some(r => r.from <= to && r.to >= from);
const inCode = (tree, pos) => { for (let n = tree.resolveInner(pos, 1); n; n = n.parent) if (/Code/.test(n.name)) return true; return false; };

function decorate(view) {
  const { state } = view, { doc } = state, out = [], tree = syntaxTree(state);
  const near = (a, b) => view.hasFocus && touches(state, a, b);
  const nearLine = p => { const l = doc.lineAt(p); return near(l.from, l.to); };
  const lines = (a, b, c) => { for (let p = a; p <= b;) { const l = doc.lineAt(p); out.push(line(c).range(l.from)); p = l.to + 1; } };
  const head = propsEnd(doc.sliceString(0, 5000));
  if (head && touches(state, 0, head)) lines(0, head, 'cm-props');
  // Numbered subsections (## 2.1 Name) and everything under them sit one step in, up to the next section or divider.
  let depth = 0;
  for (let n = tree.topNode.firstChild; n && n.from <= view.viewport.to; n = n.nextSibling) {
    const m = n.name.match(/^ATXHeading(\d)/);
    if (m) { const s = doc.sliceString(n.from, n.to).match(/^#+\s+\d+((?:\.\d+)+)/); if (s) depth = Math.min(s[1].split('.').length - 1, 2); else if (m[1] < 3) depth = 0; }
    else if (n.name === 'HorizontalRule') depth = 0;
    if (depth && n.to >= view.viewport.from) lines(n.from, n.to, 'cm-in' + depth);
  }
  for (const { from, to } of view.visibleRanges) {
    tree.iterate({ from, to, enter(n) {
      if (head && n.from < head) return n.to > head;
      const N = n.name, up = n.node.parent;
      if (N === 'Image') return false;
      if (/^ATXHeading/.test(N)) out.push(line('cm-h cm-h' + N.at(-1)).range(doc.lineAt(n.from).from));
      else if (N === 'HeaderMark' && /^ATX/.test(up.name)) { if (!nearLine(n.from)) out.push(hide.range(n.from, Math.min(n.to + 1, doc.lineAt(n.from).to))); }
      else if (N === 'EmphasisMark' || N === 'StrikethroughMark' || (N === 'CodeMark' && up.name === 'InlineCode')) { if (!near(up.from, up.to)) out.push(hide.range(n.from, n.to)); }
      else if (N === 'InlineCode') out.push(mark('cm-icode').range(n.from, n.to));
      else if (N === 'FencedCode') {
        lines(n.from, n.to, 'cm-code');
        // <placeholders> in syntax templates, but not #include <x>, template <x> or vector<int>
        for (const m of doc.sliceString(n.from, n.to).matchAll(/(?<!\w|include[ \t]*|template[ \t]*)<[a-z][\w -]*>/gi)) out.push(mark('cm-slot').range(n.from + m.index, n.from + m.index + m[0].length));
      }
      else if (N === 'Blockquote') lines(n.from, n.to, 'cm-quote');
      else if (N === 'QuoteMark') { if (!nearLine(n.from)) out.push(hide.range(n.from, n.to + (doc.sliceString(n.to, n.to + 1) === ' '))); }
      else if (N === 'HorizontalRule') { if (!nearLine(n.from)) out.push(Decoration.replace({ widget: new Rule() }).range(n.from, n.to)); }
      else if (N === 'ListMark') {
        const task = /^\s*[-*+] \[[ xX]\] /.test(doc.sliceString(doc.lineAt(n.from).from, n.to + 5));
        if (task) { if (!near(n.from, n.to + 4)) out.push(hide.range(n.from, n.to + 1)); }
        else if (/[-*+]/.test(doc.sliceString(n.from, n.to)) && !near(n.from, n.to)) out.push(Decoration.replace({ widget: new Bullet() }).range(n.from, n.to));
      }
      else if (N === 'TaskMarker') {
        const on = /x/i.test(doc.sliceString(n.from, n.to));
        if (!near(n.from - 2, n.to)) out.push(Decoration.replace({ widget: new Box(on) }).range(n.from, n.to));
        if (on) out.push(line('cm-done').range(doc.lineAt(n.from).from));
      }
      else if (N === 'Link') {
        const m = doc.sliceString(n.from, n.to).match(/^\[([^\[\]]*)\]\((\S*)\)$/);
        if (m && m[1]) {
          const end = n.from + 1 + m[1].length;
          out.push(Decoration.mark({ class: 'cm-link', attributes: { 'data-url': m[2] } }).range(n.from + 1, end));
          if (!near(n.from, n.to)) out.push(hide.range(n.from, n.from + 1), hide.range(end, n.to));
        }
        return false;
      }
      else if (N === 'URL') out.push(Decoration.mark({ class: 'cm-link', attributes: { 'data-url': doc.sliceString(n.from, n.to) } }).range(n.from, n.to));
    } });
    const text = doc.sliceString(from, to);
    const each = (re, f) => { for (const m of text.matchAll(re)) { const a = from + m.index; if (a >= head && !inCode(tree, a)) f(m, a, a + m[0].length); } };
    const pic = (a, b, src, size, alt) => { if (!near(a, b)) out.push(Decoration.replace({ widget: new Picture(src, size, alt) }).range(a, b)); };
    each(/!\[\[([^\[\]\n]+)\]\]/g, (m, a, b) => { const [src, size] = m[1].split('|'); if (T.IMAGE.test(src.trim())) pic(a, b, src.trim(), size); });
    each(/!\[([^\[\]\n]*)\]\(([^()\s]+)\)/g, (m, a, b) => { const [alt, size] = m[1].split('|'); pic(a, b, m[2], size, alt); });
    each(/(?<!!)\[\[([^\[\]\n]+)\]\]/g, (m, a, b) => {
      const bar = m[1].indexOf('|'), s = a + 2 + (bar >= 0 ? bar + 1 : 0);
      if (near(a, b)) return out.push(mark('cm-link').range(a, b));
      if (s < b - 2) out.push(hide.range(a, s), Decoration.mark({ class: 'cm-link' + (known(m[1]) ? '' : ' missing'), attributes: { 'data-wiki': m[1] } }).range(s, b - 2), hide.range(b - 2, b));
    });
    each(/==(?=\S)([^=\n]+)==/g, (m, a, b) => { out.push(mark('cm-mark').range(a, b)); if (!near(a, b)) out.push(hide.range(a, a + 2), hide.range(b - 2, b)); });
    each(/(^|[\s(])(#[\p{L}_][\p{L}\p{N}_/-]*)/gmu, (m, a, b) => out.push(Decoration.mark({ class: 'cm-tag', attributes: { 'data-tag': m[2] } }).range(a + m[1].length, b)));
    each(/(?<![\\$])\$(?![\s$])([^$\n]+?)(?<![\s\\])\$(?![\d$])/g, (m, a, b) => { if (!near(a, b)) out.push(Decoration.replace({ widget: new Maths(m[1]) }).range(a, b)); });
  }
  return Decoration.set(out, true);
}
const preview = C.ViewPlugin.fromClass(class {
  constructor(v) { this.decorations = decorate(v); }
  update(u) { if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = decorate(u.view); }
}, { decorations: v => v.decorations });

// $$ blocks $$ span lines, so they need a field of their own.
export const propsEnd = s => s.startsWith('---\n') ? (i => i < 0 ? 0 : i + 4)(s.indexOf('\n---', 3)) : 0;
class Props extends WidgetType {
  constructor(tags) { super(); this.tags = tags; }
  eq(o) { return o.tags.join() === this.tags.join(); }
  toDOM(v) { return h('div', { class: 'props' }, h('button', { type: 'button', onmousedown: e => { e.preventDefault(); e.stopPropagation(); v.dispatch({ selection: { anchor: 4 } }); v.focus(); } }, 'Properties'), this.tags.map(x => h('span', { class: 'cm-tag', 'data-tag': x }, x))); }
  ignoreEvent() { return false; }
}
const blocks = state => {
  const out = [], s = state.doc.toString(), head = propsEnd(s);
  if (head && !touches(state, 0, head)) out.push(Decoration.replace({ widget: new Props(T.tagsOf(s.slice(0, head))), block: true }).range(0, head));
  for (const m of s.matchAll(/^\$\$([\s\S]+?)\$\$[ \t]*$/gm)) {
    const a = m.index, b = a + m[0].length;
    if (m[1].trim() && !touches(state, a, b) && !inCode(syntaxTree(state), a)) out.push(Decoration.replace({ widget: new Maths(m[1].trim(), true), block: true }).range(a, b));
  }
  return Decoration.set(out);
};
const blockMaths = C.StateField.define({ create: blocks, update: (v, tr) => tr.docChanged || tr.selection ? blocks(tr.state) : v, provide: f => EditorView.decorations.from(f) });

// opts: text, notes() -> [{label, detail}], tags() -> [string], exists(link), change(text), go(link), tag(name), focus(bool)
export function makeEditor(parent, opts) {
  const suggest = ctx => {
    const w = ctx.matchBefore(/\[\[[^\[\]\n]*/);
    if (w) return { from: w.from + 2, filter: true, validFor: /^[^\[\]\n]*$/, options: opts.notes().map(n => ({ ...n, type: 'text', apply: (v, c, from, to) => {
      const shut = v.state.sliceDoc(to, to + 2) === ']]', s = c.label;
      v.dispatch({ changes: { from, to, insert: shut ? s : s + ']]' }, selection: { anchor: from + s.length + 2 } });
    } })) };
    const g = ctx.matchBefore(/(?:^|\s)#[\p{L}\p{N}_/-]+/u);
    return g ? { from: g.from + g.text.indexOf('#'), validFor: /^#[^\s]*$/, options: opts.tags().map(label => ({ label, type: 'keyword' })) } : null;
  };
  const hit = e => e.target.closest?.('[data-wiki],[data-url],[data-tag]');
  let pressed = null;
  known = opts.exists; opened = opts;
  const view = new EditorView({ parent, state: EditorState.create({ doc: opts.text, selection: { anchor: Math.min(opts.text.length, propsEnd(opts.text) && propsEnd(opts.text) + 1) }, extensions: [
    C.history(), EditorView.lineWrapping, C.placeholder('Start writing. Type [[ to link a note.'),
    C.markdown({ base: C.markdownLanguage, codeLanguages, addKeymap: true }), C.syntaxHighlighting(style), preview, blockMaths,
    C.autocompletion({ override: [suggest], icons: false, interactionDelay: 0 }),
    C.keymap.of([...C.completionKeymap, { key: 'Mod-b', run: v => wrap(v, '**') }, { key: 'Mod-i', run: v => wrap(v, '*') }, { key: 'Tab', run: C.indentMore, shift: C.indentLess }, ...C.defaultKeymap, ...C.historyKeymap]),
    EditorView.contentAttributes.of({ autocapitalize: 'sentences', autocorrect: 'on', spellcheck: 'true', 'aria-label': 'Note text' }),
    EditorView.updateListener.of(u => { if (u.docChanged && !u.transactions.some(x => x.annotation(fromOutside))) opts.change(u.state.doc.toString()); if (u.focusChanged) opts.focus(u.view.hasFocus); }),
    EditorView.domEventHandlers({
      // A tap on a link opens it, unless the cursor is already inside it.
      mousedown(e, v) { const x = hit(e); pressed = null; if (!x || e.button) return false; const p = v.posAtDOM(x); if (v.hasFocus && touches(v.state, p, p + x.textContent.length)) return false; pressed = x; e.preventDefault(); return true; },
      click(e) { const x = hit(e); if (!x || x !== pressed) return false; pressed = null; const d = x.dataset; d.wiki ? opts.go(d.wiki) : d.tag ? opts.tag(d.tag) : /^https?:\/\//i.test(d.url) && open(d.url, '_blank', 'noopener'); return true; },
    }),
  ] }) });
  return view;
}

// Brings in a change made elsewhere without moving the cursor.
export function replaceText(view, text) {
  const old = view.state.doc.toString();
  if (old === text) return;
  let a = 0, b = old.length, c = text.length;
  while (a < b && a < c && old[a] === text[a]) a++;
  while (b > a && c > a && old[b - 1] === text[c - 1]) { b--; c--; }
  view.dispatch({ changes: { from: a, to: b, insert: text.slice(a, c) }, annotations: fromOutside.of(true) });
}

function wrap(v, s, end = s) {
  const { from, to } = v.state.selection.main, n = s.length, d = v.state;
  if (d.sliceDoc(from - n, from) === s && d.sliceDoc(to, to + end.length) === end) v.dispatch({ changes: [{ from: from - n, to: from }, { from: to, to: to + end.length }] });
  else v.dispatch({ changes: [{ from, insert: s }, { from: to, insert: end }], selection: { anchor: from + n, head: to + n } });
  return true;
}
const eachLine = (v, f) => {
  const { from, to } = v.state.selection.main, changes = [];
  for (let p = from; p <= to;) { const l = v.state.doc.lineAt(p), r = f(l.text); if (r !== l.text) { let k = 0; while (k < r.length && k < l.text.length && r.at(-1 - k) === l.text.at(-1 - k)) k++; changes.push({ from: l.from, to: l.to - k, insert: r.slice(0, r.length - k) }); } p = l.to + 1; }
  const set = v.state.changes(changes), s = v.state.selection.main;
  v.dispatch({ changes: set, selection: { anchor: set.mapPos(s.anchor, 1), head: set.mapPos(s.head, 1) } });
};
export const tools = [
  ['[[ ]]', 'Link a note', v => { const { from, to } = v.state.selection.main; if (from !== to) return wrap(v, '[[', ']]'); v.dispatch({ changes: { from, insert: '[[' }, selection: { anchor: from + 2 } }); C.startCompletion(v); }],
  ['H', 'Heading', v => eachLine(v, l => { const m = l.match(/^(#{1,6}) /); return !m ? '# ' + l : m[1].length < 3 ? '#' + l : l.slice(m[0].length); })],
  ['B', 'Bold', v => wrap(v, '**')], ['I', 'Italic', v => wrap(v, '*')],
  ['•', 'Bullet list', v => eachLine(v, l => /^\s*[-*+] (?!\[[ xX]\] )/.test(l) ? l.replace(/^(\s*)[-*+] /, '$1') : l.replace(/^(\s*)(?:[-*+] \[[ xX]\] )?/, '$1- '))],
  ['☑', 'Checkbox', v => eachLine(v, l => /^\s*[-*+] \[[ xX]\] /.test(l) ? l.replace(/^(\s*)[-*+] \[[ xX]\] /, '$1') : l.replace(/^(\s*)(?:[-*+] )?/, '$1- [ ] '))],
  ['→', 'Indent', v => C.indentMore(v)], ['←', 'Outdent', v => C.indentLess(v)],
  ['#', 'Tag', v => { const { from } = v.state.selection.main; v.dispatch({ changes: { from, insert: '#' }, selection: { anchor: from + 1 } }); }],
  ['</>', 'Code', v => { const { from, to } = v.state.selection.main; if (v.state.sliceDoc(from, to).includes('\n')) v.dispatch({ changes: [{ from, insert: '```\n' }, { from: to, insert: '\n```' }] }); else wrap(v, '`'); }],
  ['∑', 'Maths', v => wrap(v, '$')], ['↶', 'Undo', v => C.undo(v)], ['↷', 'Redo', v => C.redo(v)],
];
