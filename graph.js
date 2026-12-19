// The graph: one dot per note, one line per link. Drag to move, pinch or scroll to zoom, tap a dot to open it.
import { h } from './md.js';

export function graph(nodes, edges, open) {
  const canvas = h('canvas', { id: 'graph', role: 'img', 'aria-label': `Graph of ${nodes.length} notes and ${edges.length} links` }), g = canvas.getContext('2d');
  const N = nodes.map((n, i) => ({ ...n, x: Math.cos(i * 2.4) * 22 * Math.sqrt(i + 1), y: Math.sin(i * 2.4) * 22 * Math.sqrt(i + 1), vx: 0, vy: 0, deg: 0 }));
  const at = new Map(N.map(n => [n.id, n])), E = edges.map(([a, b]) => [at.get(a), at.get(b)]).filter(e => e[0] && e[1]);
  for (const [a, b] of E) { a.deg++; b.deg++; }
  const byLinks = [...N].sort((a, b) => b.deg - a.deg);
  const size = n => 5 + Math.min(9, Math.sqrt(n.deg) * 2.6);
  let W = 0, H = 0, zoom = 1, px = 0, py = 0, heat = 1, raf = 0, moved = false;
  const touch = new Map();

  function step() {
    for (let i = 0; i < N.length; i++) {
      const a = N[i];
      for (let j = i + 1; j < N.length; j++) {
        const b = N[j], dx = a.x - b.x || .1, dy = a.y - b.y || .1, d = dx * dx + dy * dy;
        if (d > 160000) continue;
        const f = 900 / (d + 60) * heat; a.vx += dx * f * .05; a.vy += dy * f * .05; b.vx -= dx * f * .05; b.vy -= dy * f * .05;
      }
      a.vx -= a.x * .006 * heat; a.vy -= a.y * .006 * heat;
    }
    for (const [a, b] of E) { const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 80) / d * .05 * heat; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f; }
    for (const n of N) { n.x += n.vx *= .82; n.y += n.vy *= .82; }
    heat *= .985;
  }
  function draw() {
    const css = getComputedStyle(canvas), r = devicePixelRatio || 1;
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
    g.translate(W / 2 + px, H / 2 + py); g.scale(zoom, zoom);
    g.strokeStyle = css.outlineColor; g.lineWidth = 1.2 / zoom; g.beginPath();
    for (const [a, b] of E) { g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }
    g.stroke();
    g.font = `600 ${12 / zoom}px system-ui,sans-serif`; g.textAlign = 'center';
    const taken = [];                     // names that would overlap wait until you zoom in
    for (const n of byLinks) {
      g.fillStyle = n.daily ? css.caretColor : css.color; g.beginPath(); g.arc(n.x, n.y, size(n), 0, 7); g.fill();
      const name = n.label.length > 24 ? n.label.slice(0, 23) + '…' : n.label, w = g.measureText(name).width / 2 + 4 / zoom, y = n.y + size(n) + 14 / zoom, hgt = 15 / zoom;
      if (!taken.some(t => Math.abs(t[0] - n.x) < t[2] + w && Math.abs(t[1] - y) < hgt)) {
        taken.push([n.x, y, w]); g.globalAlpha = .85; g.fillStyle = css.borderTopColor; g.fillText(name, n.x, y); g.globalAlpha = 1; }
    }
  }
  function tick() {
    raf = 0; if (!canvas.isConnected) return ro.disconnect();
    if (heat > .02) { step(); raf = requestAnimationFrame(tick); }
    draw();
  }
  const again = () => { if (!raf) raf = requestAnimationFrame(tick); };
  const ro = new ResizeObserver(() => { const r = devicePixelRatio || 1; W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = W * r; canvas.height = H * r; again(); });
  ro.observe(canvas);
  for (let i = 0; i < (N.length > 400 ? 30 : 160); i++) step();       // settle before the first look
  const far = Math.max(60, ...N.map(n => Math.hypot(n.x, n.y))); zoom = Math.min(1.4, Math.max(.2, 165 / far));

  const scaleAt = (k, x, y) => { const z = Math.min(5, Math.max(.1, zoom * k)), f = z / zoom; px = x - (x - px) * f; py = y - (y - py) * f; zoom = z; again(); };
  const mid = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left - W / 2, e.clientY - r.top - H / 2]; };
  canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); if (!touch.size) moved = false; touch.set(e.pointerId, mid(e)); };
  canvas.onpointermove = e => {
    const was = touch.get(e.pointerId); if (!was) return;
    const now = mid(e);
    if (touch.size === 1) { if (!moved && Math.hypot(now[0] - was[0], now[1] - was[1]) < 6) return; px += now[0] - was[0]; py += now[1] - was[1]; }
    else { const o = [...touch].find(([k]) => k !== e.pointerId)[1], d0 = Math.hypot(was[0] - o[0], was[1] - o[1]), d1 = Math.hypot(now[0] - o[0], now[1] - o[1]); if (d0 > 5) scaleAt(d1 / d0, (now[0] + o[0]) / 2, (now[1] + o[1]) / 2); }
    moved = true; touch.set(e.pointerId, now); again();
  };
  canvas.onpointerup = e => {
    touch.delete(e.pointerId); if (moved || touch.size) return;
    const [x, y] = mid(e), gx = (x - px) / zoom, gy = (y - py) / zoom;
    const near = N.map(n => [Math.hypot(n.x - gx, n.y - gy) - size(n), n]).sort((a, b) => a[0] - b[0])[0];
    if (near && near[0] < 18 / zoom) open(near[1].id);
  };
  canvas.onpointercancel = e => touch.delete(e.pointerId);
  canvas.onwheel = e => { e.preventDefault(); scaleAt(Math.exp(-e.deltaY * .002), ...mid(e)); };
  return canvas;
}
