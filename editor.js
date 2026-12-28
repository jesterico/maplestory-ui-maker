'use strict';
/* Window editor. The server (render.py) draws every button; this file only places the results.
   Node: {id, type:'window'|'box'|'text'|'button'|'control'|'image'|'group', name, x, y, hidden, locked, ...}. x/y are whole canvas
   pixels, never relative to a parent. Lists run bottom to top. Windows and groups have children: a window is a picture
   that carries what lies on it, a group is picked as a whole and has no position of its own, unless it has a layout: then x/y/w/h are its frame.
   Both can have a layout (see "auto layout"), which then places their children in list order.
   Controls (tabs, scrollbars...) have value (selected tab, percent, or 1 = checked) and look (state shown); w is null for tabs
   as wide as their captions.
   pin [h, v] says what a layer keeps its distance to when the window or frame it lies on changes size: 0 = left/top, 1 = right/bottom,
   2 = both (it stretches), 3 = the center. See pinOf.
   A drawing made with the pencil is an image with drawing:true. Every line gives it a new picture, so undo finds the old one.
   out ('bg' or 'own') overrides how something is exported, see export_pieces in app.py. */
const URL_APP = 'http://127.0.0.1:8747/';
const GRID_FROM = 8;  // pixel grid shows from 800%
const ZOOMS = [.1, .25, .5, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];  // whole numbers from 100% up keep pixels square
const STATES = ['normal', 'mouseOver', 'pressed', 'disabled'];
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const clone = o => structuredClone(o);
const newId = () => crypto.randomUUID().slice(0, 8);

const ICONS = {
  select: '<path d="M3 2l4 11 1.8-4.6L13.5 6.500z" fill="currentColor"/>',
  hand: '<path d="M5 8V4a1 1 0 012 0v3-4a1 1 0 012 0v4-3a1 1 0 012 0v4-2a1 1 0 012 0v4c0 3-1.500 4.500-4 4.500S5.500 13 4.500 11.500L2.800 9A1 1 0 014.400 7.800L5 8.600"/>',
  button: '<rect x="1.500" y="4.500" width="13" height="7" rx="1.500"/><path d="M5 8h6"/>',
  window: '<rect x="2" y="2.500" width="12" height="11" rx="1"/><path d="M2 5.500h12"/>',
  box: '<rect x="2.500" y="4" width="11" height="8"/>',
  text: '<path d="M3.500 5V3h9v2M8 3v10M6 13h4"/>',
  dirnone: '<rect x="2" y="2.500" width="4" height="4" rx=".7"/><rect x="9.500" y="5" width="4" height="4" rx=".7"/><rect x="4.500" y="10" width="4" height="4" rx=".7"/>',
  dirv: '<rect x="2" y="2" width="6" height="4.500" rx=".7"/><rect x="2" y="9.500" width="6" height="4.500" rx=".7"/><path d="M12 2.500v11M10 11.500l2 2 2-2"/>',
  dirh: '<rect x="2" y="2" width="4.500" height="6" rx=".7"/><rect x="9.500" y="2" width="4.500" height="6" rx=".7"/><path d="M2.500 12h11M11.500 10l2 2-2 2"/>',
  dirgrid: '<rect x="2" y="2" width="4.500" height="4.500" rx=".7"/><rect x="9.500" y="2" width="4.500" height="4.500" rx=".7"/><rect x="2" y="9.500" width="4.500" height="4.500" rx=".7"/><rect x="9.500" y="9.500" width="4.500" height="4.500" rx=".7"/>',
  image: '<rect x="2" y="2.500" width="12" height="11" rx="1"/><circle cx="5.500" cy="6" r="1"/><path d="M2.500 12l3.500-3 2 1.500L11 7l3 3"/>',
  pencil: '<path d="M2.500 13.500l.800-3.300 7.700-7.700 2.500 2.500-7.700 7.700zM9.300 4.200l2.500 2.500"/>',
  eraser: '<path d="M6 13.500L2.500 10 9 3.500 13.500 8 8 13.500zM5.500 7l4.500 4.500M6 13.500h7.500"/>',
  picker: '<path d="M8.500 5.500l2 2-5.700 5.700-2.300.300.300-2.300zM7.500 4.500l4 4M9.500 6.500l1.300-1.300M10 5l2-2a1.200 1.200 0 011.500 1.500l-2 2"/>',
  control: '<rect x="1.500" y="2.500" width="13" height="4.500" rx="1"/><path d="M9.500 4l1.200 1.300L12 4"/><rect x="1.500" y="9.500" width="4.500" height="4.500" rx=".7"/><path d="M2.700 11.700l1 1 1.600-1.900M8.500 11.800h6"/>',
  library: '<path d="M2 13.500v-11h3v11zM5 13.500v-9h3v9z"/><path d="M9 4.200l2.600-.800 2.900 9.500-2.600.800z"/>',
  tri: '<path d="M3 5.500h10L8 11.500z" fill="currentColor"/>',
  folder: '<path d="M1.500 12.500v-9h4.500l1.500 2h7v7z"/>',
  group: '<path d="M2 4V2h2M12 2h2v2M14 12v2h-2M4 14H2v-2M5 5h4v4H5zM7.500 9v2h4V7H9"/>',
  alignl: '<path d="M2.500 2v12"/><rect x="5" y="4" width="8" height="3"/><rect x="5" y="9.500" width="5" height="3"/>', alignc: '<path d="M8 2v2M8 7v2.500M8 12.500V14"/><rect x="3.500" y="4" width="9" height="3"/><rect x="5" y="9.500" width="6" height="3"/>',
  alignr: '<path d="M13.500 2v12"/><rect x="3" y="4" width="8" height="3"/><rect x="6" y="9.500" width="5" height="3"/>', alignt: '<path d="M2 2.500h12"/><rect x="4" y="5" width="3" height="8"/><rect x="9.500" y="5" width="3" height="5"/>',
  alignm: '<path d="M2 8h2M7 8h2.500M12.500 8H14"/><rect x="4" y="3.500" width="3" height="9"/><rect x="9.500" y="5" width="3" height="6"/>', alignb: '<path d="M2 13.500h12"/><rect x="4" y="3" width="3" height="8"/><rect x="9.500" y="6" width="3" height="5"/>',
  eye: '<path d="M1.500 8S4 4 8 4s6.500 4 6.500 4S12 12 8 12 1.500 8 1.500 8z"/><circle cx="8" cy="8" r="1.700"/>',
  eyeoff: '<path d="M1.500 8S4 4 8 4s6.500 4 6.500 4S12 12 8 12 1.500 8 1.500 8zM3 13L13 3"/>',
  lock: '<rect x="3.500" y="7" width="9" height="6.500" rx="1"/><path d="M5.500 7V5a2.500 2.500 0 015 0v2"/>',
  unlock: '<rect x="3.500" y="7" width="9" height="6.500" rx="1"/><path d="M5.500 7V5a2.500 2.500 0 014.800-1"/>',
  caret: '<path d="M4.500 6.500L8 10l3.500-3.500"/>',
  menu: '<path d="M2.500 4.500h11M2.500 8h11M2.500 11.500h11"/>',
  undo: '<path d="M6 3L3 6l3 3M3 6h6a3.500 3.500 0 010 7H6"/>',
  redo: '<path d="M10 3l3 3-3 3M13 6H7a3.500 3.500 0 000 7h3"/>',
  sizefixed: '<path d="M2.500 4.500v7M13.500 4.500v7M2.500 8h11"/>', sizehug: '<path d="M2.500 5l3 3-3 3M13.500 5l-3 3 3 3"/>', sizefill: '<path d="M2 8h12M4.500 5.500L2 8l2.500 2.500M11.500 5.500L14 8l-2.500 2.500"/>',
  smart: '<path d="M8 1v14M2.500 3.500h11v3h-11zM5 9.500h6v3H5z"/>',
  ruler: '<path d="M1.500 5h13v6h-13zM4.500 5v2.500M7 5v3.500M9.500 5v2.500M12 5v3.500"/>',
  grid: '<path d="M2.500 2.500h11v11h-11zM6.200 2.500v11M9.800 2.500v11M2.500 6.200h11M2.500 9.800h11"/>',
  fit: '<path d="M2.500 6V2.500H6M10 2.500h3.500V6M13.500 10v3.500H10M6 13.500H2.500V10M5.500 6.500h5v3h-5z"/>',
  left: '<path d="M2 3h12M2 6.300h8M2 9.700h12M2 13h6"/>', center: '<path d="M2 3h12M4 6.300h8M2 9.700h12M5 13h6"/>',
  right: '<path d="M2 3h12M6 6.300h8M2 9.700h12M8 13h6"/>', justify: '<path d="M2 3h12M2 6.300h12M2 9.700h12M2 13h12"/>',
};
function icon(name, size = 16) {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.300" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}
const iconButton = (name, title, onclick, size) => el('button', { className:'ico', title, ariaLabel:title, onclick }, icon(name, size));

let LIBRARY = [], STYLES = [], PARTS = [], CONTROLS = [], FONTS = [], TEXT = {}, ICON_NAMES = [], projects = [];
let doc = { name:'Untitled', rev:0, nodes:[], guides:[] }, assets = {};
let sel = new Set(), tool = 'select', hover = null, shut = new Set(), clipboard = [], pasted = null;
let scale = 1, pan = { x:0, y:0 }, showGrid = true, showRulers = localStorage.rulers !== 'off', smart = localStorage.smart !== 'off', mouse = null, guide = null, marks = [], marquee = null;

/* ---- server ---- */
async function post(url, body) {
  let res;
  try { res = await fetch(url, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) }); }
  catch { throw Error('The app is not running. Start it again and keep its black window open.'); }
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
let toastTimer;
function toast(msg, good) { $('toast').textContent = msg; $('toast').className = good ? 'good' : ''; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 6000); }
/** checks: { key: label } = boxes to tick; then the answer is the list of ticked keys. False = canceled. */
function ask(msg, yes, checks = {}, radios = {}, chosen) {
  const d = $('dlg');
  d.querySelector('p').textContent = msg; d.querySelector('.main').textContent = yes;
  $('checks').replaceChildren(...Object.entries(radios).map(([value, label]) => el('label', {}, el('input', { type:'radio', name:'pick', value, checked:value === chosen }), label)), ...Object.entries(checks).map(([value, label]) => el('label', {}, el('input', { type:'checkbox', value }), label)));
  d.returnValue = ''; d.showModal();
  return new Promise(ok => d.onclose = () => ok(d.returnValue === 'yes' && [...$('checks').querySelectorAll(':checked')].map(i => i.value)));
}

/* ---- document ---- */
const styleOf = n => STYLES.find(s => s.name === n.style);
const partOf = n => PARTS.find(p => p.name === n.style) ?? CONTROLS.find(c => c.name === n.style);
const isPart = n => n.type === 'window' || n.type === 'box' || n.type === 'control';  // drawn from pieces, with a size of its own
const autoName = t => 'Bt' + ((t.match(/[A-Za-z0-9]+/g) || ['Blank']).map(w => w[0].toUpperCase() + w.slice(1)).join('')).slice(0, 60);
const nameOf = n => n.name || (n.type === 'button' ? autoName(n.text) : n.type === 'image' ? 'Image' : n.type === 'group' ? 'Group' : n.type === 'control' ? partOf(n).layer
  : n.text.split('\n')[0].trim() || (n.type === 'text' ? 'Text' : partOf(n).label));
/** Every node, bottom to top, with inherited hidden/locked and its chain of parents (outermost first). */
function* walk(list = doc.nodes, up = [], hidden = false, locked = false) {
  for (const n of list) {
    const h = hidden || !!n.hidden, l = locked || !!n.locked;
    yield { n, list, up, hidden:h, locked:l };
    if (n.children) yield* walk(n.children, [...up, n], h, l);
  }
}
const find = id => { for (const w of walk()) if (w.n.id === id) return w; };
/** A group without a frame of its own: it is as large as what's in it. */
const loose = n => n.type === 'group' && !n.layout;
/** Everything in n that has a position: what moves along with it. */
const leaves = n => [...(loose(n) ? [] : [n]), ...(n.children || []).flatMap(leaves)];
/** What gives n its size: a window or frame counts as itself, even if something on it sticks out. */
const solid = n => loose(n) ? n.children.flatMap(solid) : [n];
const holdsWindow = n => leaves(n).some(l => l.type === 'window');
/** Selected nodes, without those already inside a selected group. */
const picked = () => [...walk()].filter(w => sel.has(w.n.id) && !w.up.some(p => sel.has(p.id))).map(w => w.n);
const editable = () => { const locked = new Set([...walk()].filter(w => w.locked).map(w => w.n.id)); return picked().filter(n => !locked.has(n.id)); };
function box(nodes) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const n of nodes.flatMap(solid)) { const [w, h] = sizeOf(n); a = Math.min(a, n.x); b = Math.min(b, n.y); c = Math.max(c, n.x + w); d = Math.max(d, n.y + h); }
  return a === Infinity ? null : { x:a, y:b, w:c - a, h:d - b };
}
function prune(list = doc.nodes) {  // groups left empty disappear
  for (let i = list.length - 1; i >= 0; i--) if (list[i].children) { prune(list[i].children); if (list[i].type === 'group' && !list[i].children.length) list.splice(i, 1); }
}

/* ---- undo and saving ---- */
const state = () => JSON.stringify([doc.nodes, doc.guides]);
let past = [state()], at = 0, lastTag = null, lastTime = 0;
/** Record the current document as one undo step. Quick edits with the same tag merge into one step. */
function commit(tag) {
  relayout();
  const now = state();
  if (now === past[at]) return;
  const more = tag && tag === lastTag && Date.now() - lastTime < 800 && at > 0;
  lastTag = tag; lastTime = Date.now();
  past.length = more ? at : at + 1;
  past.push(now);
  if (past.length > 300) past.shift();
  at = past.length - 1;
  touched();
}
function travel(step) {
  if (past[at + step] === undefined) return;
  at += step; lastTag = null; base = null;
  [doc.nodes, doc.guides] = JSON.parse(past[at]); guide = null;
  const ids = new Set([...walk()].map(w => w.n.id));
  sel = new Set([...sel].filter(id => ids.has(id)));
  touched();
}
/* Saving. The server only takes a save on top of the newest version (rev). If Claude or another tab saved in between, that is merged in first.
   shared = the version of doc.rev, as text. */
let dirty = false, saveTimer, saving = Promise.resolve(), shared = state();
function touched() { dirty = true; $('saved').textContent = 'Saving...'; clearTimeout(saveTimer); saveTimer = setTimeout(save, 500); refresh(); }
/** Things on screen that hold on to layers: a newer version waits until these are done. */
const occupied = () => drag || dragged || !$('pop').hidden || $('dlg').open || $('layers').querySelector('input');
function save() {
  clearTimeout(saveTimer);
  return saving = saving.then(async () => {
    while (dirty) {
      dirty = false;
      const used = {}, mine = state();
      for (const { n } of walk()) if (n.type === 'image') for (const src of srcs(n)) used[src] = assets[src];
      try {
        const out = await post('/api/store', { name:doc.name, doc:{ rev:doc.rev, nodes:doc.nodes, guides:doc.guides, assets:used } });
        if (out.conflict) {
          dirty = true;
          const theirs = (await post('/api/open', { name:doc.name })).doc;
          if (occupied()) { clearTimeout(saveTimer); saveTimer = setTimeout(save, 300); return; }
          take(theirs);
          continue;
        }
        doc.rev = out.rev; shared = mine;
        if (!projects.includes(doc.name)) projects.unshift(doc.name);
        $('saved').textContent = dirty ? 'Saving...' : 'All changes saved';
        return;  // what changed meanwhile has its own timer
      } catch (e) { dirty = true; $('saved').textContent = 'Not saved'; toast(e.message); saveTimer = setTimeout(save, 5000); return; }
    }
  });
}
/** Go on from a newer version, with my unsaved changes on top. It counts as one undo step. */
function take(theirs) {
  if (theirs.rev === doc.rev) return;
  const step = now => { if (now !== past[at]) { past.length = at + 1; past.push(now); if (past.length > 300) past.shift(); at = past.length - 1; } };
  const to = [theirs.nodes, theirs.guides || []];
  assets = { ...assets, ...theirs.assets };
  complete(to[0]); step(state());
  [doc.nodes, doc.guides] = merge(JSON.parse(shared), [doc.nodes, doc.guides], to);
  doc.rev = theirs.rev; shared = JSON.stringify(to); guide = base = lastTag = null;
  const ids = new Set([...walk()].map(w => w.n.id));
  sel = new Set([...sel].filter(id => ids.has(id)));
  step(state());
  if (!projects.includes(doc.name)) projects.unshift(doc.name);
  if (state() !== shared) touched(); else { clearTimeout(saveTimer); dirty = false; $('saved').textContent = 'All changes saved'; refresh(); }
}
/** Every second: did Claude change this project? Waits its turn behind a save, so the two never cross. */
async function news() {
  try {
    const name = doc.name, { rev } = await post('/api/news', { name });
    if (rev > doc.rev && name === doc.name && !occupied()) await (saving = saving.then(async () => {
      if (rev <= doc.rev || name !== doc.name) return;
      const theirs = (await post('/api/open', { name })).doc;
      if (name !== doc.name || occupied()) return;
      const first = !doc.nodes.length;
      take(theirs); toast('Claude changed this project. Ctrl+Z takes it back.', true);
      if (first) Promise.all([...walk()].map(w => art(w.n))).then(() => fit());
    }).catch(() => {}));
  } catch { /* the app is closed: saving says so */ }
  setTimeout(news, 1000);
}
/** Fill in what projects from older versions lack. */
function complete(nodes) {
  for (const { n } of walk(nodes)) if (isPart(n)) {
    if (!partOf(n)) { toast(`The art "${n.style}" no longer exists, so "${n.text}" uses another one.`); n.style = (PARTS.find(p => p.kind === n.type) ?? CONTROLS[0]).name; }
    n.cfg = { ...partOf(n).defaults, ...n.cfg };
  } else if (n.type === 'group' && n.layout && !n.w) Object.assign(n, box(n.children), { layout:{ ...n.layout, pad:[0, 0, 0, 0], hug:[true, true] } });  // made before groups had a frame
  else if (n.type === 'text') n.cfg = { ...TEXT, ...n.cfg };
  else if (n.type === 'button') {
    if (!styleOf(n)) { toast(`The style ${n.style} no longer exists, so "${nameOf(n)}" uses ${STYLES[0].name}.`); n.style = STYLES[0].name; }
    n.cfg = { ...clone(styleOf(n).defaults), ...n.cfg };  // projects from older versions may lack newer settings
  }
}
function load(name, data) {
  doc = { name, rev:data.rev || 0, nodes:data.nodes || [], guides:data.guides || [] }; assets = { ...assets, ...data.assets };  // older ones stay, so images can be pasted between projects
  complete(doc.nodes);
  past = [shared = state()]; guide = null; at = 0; lastTag = null; sel.clear(); dirty = false; shown.clear();
  $('project').value = name; $('saved').textContent = doc.rev ? 'All changes saved' : 'Saves automatically';
  Promise.all([...walk()].map(w => art(w.n))).then(() => fit());  // before refresh, which would start the same work unwaited
  refresh();
}
async function openProject(name) {
  await save();
  if (dirty && !await ask('Your last changes are not saved. Leave this project anyway?', 'Leave')) return;
  try { load(name, (await post('/api/open', { name })).doc); } catch (e) { toast(e.message); }
}
async function newProject() {
  await save();
  if (dirty && !await ask('Your last changes are not saved. Leave this project anyway?', 'Leave')) return;
  load(freshName(), {});
}
const freshName = () => { let n = 'Untitled', i = 2; while (projects.some(p => p.toLowerCase() === n.toLowerCase())) n = `Untitled ${i++}`; return n; };
async function renameProject(name) {
  name = name.trim();
  if (name !== doc.name) try {
    await save();
    if (!doc.rev && projects.some(p => p.toLowerCase() === name.toLowerCase())) throw Error(`There is already a project named "${name}".`);
    await post('/api/rename', { old:doc.name, new:name });
    projects = projects.map(p => p === doc.name ? name : p); doc.name = name;
  } catch (e) { toast(e.message); }
  $('project').value = doc.name;
}

/* ---- pictures ---- */
const cache = new Map(), shown = new Map(), busy = new Set(), images = new Map();
const srcs = n => n.states ? Object.values(n.states) : [n.src];  // a button from the game has a picture per state
const keyOf = n => JSON.stringify([n.type, n.style, n.text, n.cfg, n.w, n.h, n.value, n.look]);
function picture(src) {
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(Error('This image could not be read.')); i.src = src; });
}
/** Make sure the node's current look is loaded; shown keeps the last finished one so nothing flickers. */
async function art(n) {
  if (n.type === 'image') {
    for (const src of srcs(n)) if (!images.has(src)) try { images.set(src, await picture(assets[src])); draw(); } catch (e) { toast(e.message); }
    return;
  }
  if (n.type === 'group' || busy.has(n.id)) return;
  const key = keyOf(n);
  if (cache.has(key)) { shown.set(n.id, cache.get(key)); return settle(); }
  busy.add(n.id);
  try {
    let got;
    if (n.type === 'button') {
      got = (await post('/api/render', { style:n.style, cfg:n.cfg, items:[{ name:'x', text:n.text }] })).items[0];
      got.pics = Object.fromEntries(await Promise.all(STATES.map(async s => [s, await picture(got.states[s])])));
      delete got.states;
    } else {
      got = await post('/api/draw', { style:n.style, text:n.text, cfg:n.cfg, w:n.w, h:n.h, value:n.value, look:n.look });
      got.pics = { normal:await picture(got.image) }; delete got.image;
    }
    got.key = key;
    cache.set(key, got);
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    shown.set(n.id, got);
  } catch (e) { toast(e.message); return; }
  finally { busy.delete(n.id); }
  settle(); draw(); syncProps();
  const now = find(n.id)?.n;
  if (now && keyOf(now) !== key) return art(now);  // it changed while this was loading
}
/** Known at once for fixed sizes, so the frame never lags behind the mouse; only auto width needs the rendered picture. */
function sizeOf(n) {
  if (n.type === 'text') return shown.get(n.id)?.size ?? [10, 7];
  if (n.type !== 'button') return [n.w ?? shown.get(n.id)?.size[0] ?? 80, n.h];
  const { min, size } = styleOf(n), { width, height } = n.cfg;
  return [width === null ? shown.get(n.id)?.size[0] ?? 40 : Math.max(min[0], width), Math.max(min[1], height ?? size[1])];
}

/** Some states of the game's buttons are a pixel larger or smaller than the normal one. */
function drawnSize(n, pic) {
  const [w, h] = sizeOf(n), own = n.states?.[n.state] && pic && images.get(n.src);
  return own ? [Math.round(pic.naturalWidth * w / own.naturalWidth), Math.round(pic.naturalHeight * h / own.naturalHeight)] : [w, h];
}

/** What n looks like now and where: [picture, x, y, w, h], with what sticks out of it. */
function artOf(n) {
  if (drag?.ink && drag.n === n) { const { c, x, y } = drag.ink; return [c, x, y, c.width, c.height]; }
  const got = shown.get(n.id), pic = n.type === 'image' ? images.get(n.states?.[n.state] ?? n.src) : got?.pics[n.state || 'normal'], [w, h] = drawnSize(n, pic), pad = got?.pad || 0, [l, t, r, b] = pad.length ? pad : [pad, pad, pad, pad];
  return pic && [pic, n.x - l, n.y - t, w + l + r, h + t + b];
}

/* ---- canvas ---- */
const cv = $('canvas'), cx = cv.getContext('2d');
const dpr = () => devicePixelRatio || 1;
const toWorld = e => { const r = cv.getBoundingClientRect(); return { x:((e.clientX - r.left) * dpr() - pan.x) / scale, y:((e.clientY - r.top) * dpr() - pan.y) / scale }; };
let queued = false;
function draw() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
function paint() {
  queued = false; markHover();
  const W = cv.width, H = cv.height, sx = x => Math.round(pan.x + x * scale), sy = y => Math.round(pan.y + y * scale), line = Math.max(1, Math.round(dpr()));
  cx.setTransform(1, 0, 0, 1, 0, 0);
  cx.fillStyle = '#1e2026'; cx.fillRect(0, 0, W, H);
  cx.imageSmoothingEnabled = scale < 1; cx.imageSmoothingQuality = 'high';
  nameTags();
  const put = a => a && cx.drawImage(a[0], sx(a[1]), sy(a[2]), sx(a[1] + a[3]) - sx(a[1]), sy(a[2] + a[4]) - sy(a[2]));
  for (const { n, hidden } of walk()) {
    if (n.children) drawTag(tags.find(t => t.fixed && t.n === n));
    if (hidden || n.type === 'group') continue;
    put(artOf(n));
  }
  if (drag?.isNew) put(artOf(drag.n));  // not in the list before its first line is done
  tags.filter(t => !t.fixed).forEach(drawTag);
  if (showGrid && scale >= GRID_FROM) {
    cx.fillStyle = 'rgba(140,146,160,.28)';
    for (let x = pan.x % scale; x < W; x += scale) cx.fillRect(x, 0, 1, H);
    for (let y = pan.y % scale; y < H; y += scale) cx.fillRect(0, y, W, 1);
  }
  const frame = (b, color, t = line) => { cx.strokeStyle = color; cx.lineWidth = t; cx.strokeRect(sx(b.x) - t / 2, sy(b.y) - t / 2, sx(b.x + b.w) - sx(b.x) + t, sy(b.y + b.h) - sy(b.y) + t); };
  const nodes = picked();
  if (hover && !sel.has(hover)) { const f = find(hover), b = f && box([f.n]); if (b) frame(b, '#4aa3ff', line); }
  for (const n of nodes) { const b = box([n]); if (b) frame(b, '#4aa3ff', nodes.length > 1 || PENS.includes(tool) ? line : line * 2); }
  const pens = PENS.includes(tool), all = pens ? null : box(nodes);  // no handles and sizes in the way of the pencil
  if (all) {
    if (nodes.length > 1) frame(all, '#4aa3ff', line);
    for (const h of handles()) { const s = 7 * dpr(); cx.fillStyle = '#fff'; cx.fillRect(h.px - s / 2, h.py - s / 2, s, s); cx.strokeStyle = '#4aa3ff'; cx.lineWidth = line; cx.strokeRect(h.px - s / 2, h.py - s / 2, s, s); }
    const t = `${all.w} x ${all.h}`; cx.font = `${11 * dpr()}px "Segoe UI",sans-serif`;
    const tw = cx.measureText(t).width + 10 * dpr(), tx = (sx(all.x) + sx(all.x + all.w) - tw) / 2, ty = sy(all.y + all.h) + 9 * dpr();
    cx.fillStyle = '#4aa3ff'; cx.fillRect(tx, ty, tw, 17 * dpr()); cx.fillStyle = '#06213d'; cx.textBaseline = 'middle'; cx.fillText(t, tx + 5 * dpr(), ty + 9 * dpr());
  }
  for (const g of marks) {
    const x = g.axis === 'x', at = (x ? sx : sy)(g.at), a = (x ? sy : sx)(g.from), z = (x ? sy : sx)(g.to), bar = (p, q, w, h) => x ? cx.fillRect(p, q, w, h) : cx.fillRect(q, p, h, w), cap = 4 * dpr();
    cx.fillStyle = '#ff5ca8'; bar(at, a, line, z - a);
    if (g.ends) for (const e of [a, z - line]) bar(at - cap, e, cap * 2 + line, line);
  }
  for (const g of marks) if (g.px) {
    const x = g.axis === 'x', at = (x ? sx : sy)(g.at) + 7 * dpr(), mid = ((x ? sy : sx)(g.from) + (x ? sy : sx)(g.to)) / 2, H2 = 15 * dpr();
    cx.font = `${11 * dpr()}px "Segoe UI",sans-serif`; cx.textBaseline = 'middle';
    const tw = cx.measureText(g.px).width + 8 * dpr(), [tx, ty] = x ? [at, mid - H2 / 2] : [mid - tw / 2, at];
    cx.fillStyle = '#ff5ca8'; cx.fillRect(tx, ty, tw, H2); cx.fillStyle = '#3d0620'; cx.fillText(g.px, tx + 4 * dpr(), ty + H2 / 2 + dpr());
  }
  if (marquee) { cx.fillStyle = 'rgba(74,163,255,.15)'; cx.fillRect(sx(marquee.x), sy(marquee.y), marquee.w * scale, marquee.h * scale); frame(marquee, '#4aa3ff', line); }
  if (pens && spot) {
    const got = picking() && colorAt(spot), d = dpr();
    if (!picking()) { const o = (pen.size - 1) >> 1, b = { x:spot.x - o, y:spot.y - o, w:pen.size, h:pen.size }; frame({ x:b.x, y:b.y, w:b.w, h:b.h }, '#fff', line); }
    else if (got) {  // the color under the mouse, next to it
      const x = sx(spot.x + 1) + 12 * d, y = sy(spot.y + 1) + 12 * d;
      cx.fillStyle = '#0f1013'; cx.fillRect(x, y, 82 * d, 24 * d); cx.fillStyle = got; cx.fillRect(x + 4 * d, y + 4 * d, 16 * d, 16 * d);
      cx.fillStyle = '#e8e9ed'; cx.font = `${11 * d}px "Segoe UI",sans-serif`; cx.textBaseline = 'middle'; cx.fillText(got, x + 26 * d, y + 13 * d);
    }
  }
  if (showRulers) {
    for (const g of doc.guides) {
      const at = (g.axis === 'x' ? sx : sy)(g.at), on = g === guide && !sel.size;
      cx.fillStyle = on ? '#ffb52e' : '#2dd4bf'; g.axis === 'x' ? cx.fillRect(at, 0, line, H) : cx.fillRect(0, at, W, line);
      if (drag?.g === g && mouse) { cx.font = `${11 * dpr()}px "Segoe UI",sans-serif`; cx.textBaseline = 'bottom'; cx.fillText(g.at, g.axis === 'x' ? at + 5 * dpr() : mouse.x + 12 * dpr(), g.axis === 'x' ? mouse.y - 8 * dpr() : at - 3 * dpr()); }
    }
    rulers(all);
  }
}
/** Same numbers as the X and Y fields. The selection and the mouse are marked on both. */
const RULER = 20;
const onRuler = e => { const r = cv.getBoundingClientRect(); return showRulers && (e.clientX - r.left < RULER || e.clientY - r.top < RULER); };
function rulers(all) {
  const d = dpr(), R = Math.round(RULER * d), dot = Math.max(1, Math.round(d)), W = cv.width, H = cv.height;
  let step = 1;
  for (let i = 0; step * scale < 50 * d; i++) step = [1, 2, 5][i % 3] * 10 ** Math.floor(i / 3);
  const small = [10, /^2/.test(step) ? 4 : 5, 2].map(v => step / v).find(v => Number.isInteger(v) && v * scale >= 5 * d) ?? step;
  cx.font = `${9 * d}px "Segoe UI",sans-serif`; cx.textBaseline = 'middle';
  for (const [axis, size, from, long] of [['x', 'w', pan.x, W], ['y', 'h', pan.y, H]]) {
    const at = v => Math.round(from + v * scale), ends = all ? [all[axis], all[axis] + all[size]] : [];
    const bar = (a, len, off, thick, color) => { cx.fillStyle = color; axis === 'x' ? cx.fillRect(a, off, len, thick) : cx.fillRect(off, a, thick, len); };
    const label = (v, color, before) => {
      const t = String(v), w = cx.measureText(t).width, a = before ? at(v) - w - 3 * d : at(v) + 3 * d;
      cx.save(); cx.fillStyle = color;
      if (axis === 'x') cx.translate(a, 7 * d); else { cx.translate(7 * d, a + w); cx.rotate(-Math.PI / 2); }
      cx.fillText(t, 0, 0); cx.restore();
    };
    bar(0, long, 0, R, '#282b33');
    if (all) bar(at(ends[0]), at(ends[1]) - at(ends[0]), 0, R, 'rgba(74,163,255,.22)');
    for (let v = Math.floor(-from / scale / small) * small; at(v) < long; v += small) {
      const big = v % step === 0;
      bar(at(v), dot, big ? R - 8 * d : R - 4 * d, big ? 8 * d : 4 * d, '#6b7080');
      if (big && !ends.some(e => Math.abs(at(e) - at(v)) < 34 * d)) label(v || 0, '#a4a8b5');
    }
    ends.forEach((v, i) => { bar(at(v), dot, 0, R, '#4aa3ff'); label(v, '#7dbdff', !i); });
    if (mouse) bar(Math.round(mouse[axis]), dot, 0, R, '#ffb52e');
    bar(0, long, R - dot, dot, '#3d414d');
  }
  cx.fillStyle = '#282b33'; cx.fillRect(0, 0, R, R); cx.fillStyle = '#3d414d'; cx.fillRect(R - dot, 0, dot, R); cx.fillRect(0, R - dot, R, dot);
}
/** Which guide, or which kind of new one, the mouse is on: the top ruler gives horizontal ones. */
function guideAt(e) {
  if (!showRulers || space || e.ctrlKey || e.metaKey) return null;
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (x < RULER && y < RULER) return null;
  if (x < RULER || y < RULER) return { axis:x < RULER ? 'x' : 'y' };
  if (tool !== 'select' || handleAt(e)) return null;
  return doc.guides.findLast(g => Math.abs((g.axis === 'x' ? x * dpr() - pan.x : y * dpr() - pan.y) - g.at * scale) <= 4 * dpr()) ?? null;
}
function toggleSmart() { smart = !smart; localStorage.smart = smart ? 'on' : 'off'; $('smart').setAttribute('aria-pressed', smart); }
function toggleRulers() { showRulers = !showRulers; localStorage.rulers = showRulers ? 'on' : 'off'; $('rulers').setAttribute('aria-pressed', showRulers); draw(); }
new ResizeObserver(() => { const r = $('stage').getBoundingClientRect(); cv.width = Math.round(r.width * dpr()); cv.height = Math.round(r.height * dpr()); paint(); }).observe($('stage'));

function zoomTo(s, px = cv.width / 2, py = cv.height / 2) {
  const wx = (px - pan.x) / scale, wy = (py - pan.y) / scale;
  scale = s; pan = { x:Math.round(px - wx * s), y:Math.round(py - wy * s) };
  if (s !== 1) zoomedTo = s;
  $('zoom').textContent = Math.round(s * 100) + '%'; $('actual').setAttribute('aria-pressed', s === 1); draw();
}
let zoomedTo = 2;  // where 1:1 goes back to
const zoomStep = (dir, px, py) => zoomTo(dir > 0 ? ZOOMS.find(z => z > scale) || ZOOMS.at(-1) : ZOOMS.findLast(z => z < scale) || ZOOMS[0], px, py);
function fit(nodes = doc.nodes, max = 8) {
  const b = box(nodes), m = 60 * dpr();
  if (!b) { scale = 2; pan = { x:RULER * dpr(), y:RULER * dpr() }; return zoomTo(2, 0, 0); }
  const s = ZOOMS.findLast(z => z <= max && b.w * z <= cv.width - m && b.h * z <= cv.height - 2 * m) || ZOOMS[0];
  zoomTo(s); pan = { x:Math.round(cv.width / 2 - (b.x + b.w / 2) * s), y:Math.round(cv.height / 2 - (b.y + b.h / 2) * s) }; draw();
}

/* ---- auto layout ----
   p.layout = {dir:'v'|'h'|'grid', ax, ay (0 start, 1 center, 2 end), gap, gapY (between lines), auto (spread out instead of
   gap), wrap, cols, pad:[left, top, right, bottom], hug:[w, h] (as large as its contents)}. Works on windows and on groups, which get a frame for it.
   Children: free = ignores the layout, fill:[w, h] = takes the space that is left. */
const flows = p => p.children.filter(n => !n.hidden && !n.free && box([n]));
const parentOf = n => find(n.id)?.up.at(-1);
const inFlow = n => !n.free && !n.hidden && !!parentOf(n)?.layout;
const center = b => ({ x:b.x + b.w / 2, y:b.y + b.h / 2 });
const shift = (n, dx, dy) => { for (const l of leaves(n)) { l.x += dx; l.y += dy; } };
/** Room inside of a window, without border, title and footer, or of a group. */
const insetOf = p => p.type === 'window' ? partOf(p).inset : [0, 0, 0, 0];
function inside(p) { const i = insetOf(p); return { x:p.x + i[0], y:p.y + i[1], w:Math.max(0, p.w - i[0] - i[2]), h:Math.max(0, p.h - i[1] - i[3]) }; }
/** True while the size of n is unknown because its picture is still being drawn. */
const waiting = n => (n.type === 'text' || n.w === null || (n.type === 'button' && n.cfg.width === null)) && shown.get(n.id)?.key !== keyOf(n);

function relayout(list = doc.nodes) {
  let changed = false;
  for (const n of list) if (n.children) { changed = relayout(n.children) || changed; if (n.layout) changed = arrange(n) || changed; }
  return changed;
}
/** A picture arrived, so sizes may have changed: lay out again as part of the same undo step. */
function settle() { if (!drag && relayout()) { past[at] = state(); touched(); } }
function arrange(p) {
  const L = p.layout, items = flows(p), { hug, pad } = L;
  if (!items.length || items.flatMap(solid).some(waiting)) return false;
  let changed = false;
  const size = items.map(n => { const b = box([n]); return [b.w, b.h]; });
  const area = () => { const i = inside(p); return [Math.max(0, i.w - pad[0] - pad[2]), Math.max(0, i.h - pad[1] - pad[3])]; };
  let room = area().map((v, a) => hug[a] ? Infinity : v);
  const m = L.dir === 'v' ? 1 : 0, c = 1 - m, grid = L.dir === 'grid', wrap = L.dir === 'h' && L.wrap && room[0] < Infinity;
  const sum = a => a.reduce((x, y) => x + y, 0), spaced = (a, gap) => sum(a) + gap * Math.max(0, a.length - 1);

  if (!grid && !wrap) {
    const fit = (i, axis, v) => {
      const [lo, hi] = limits(items[i]); v = Math.min(hi[axis], Math.max(lo[axis], v));
      if (v !== size[i][axis]) { resize(items[i], axis ? null : v, axis ? v : null, true); if (items[i].layout) arrange(items[i]); size[i] = sizeOf(items[i]); changed = true; }
    };
    const fills = axis => items.flatMap((n, i) => n.fill?.[axis] && room[axis] < Infinity ? [i] : []);
    for (const i of fills(c)) fit(i, c, room[c]);
    const grow = fills(m);
    let rest = room[m] - L.gap * (items.length - 1) - sum(size.filter((_, i) => !grow.includes(i)).map(s => s[m]));
    grow.forEach((i, k) => { const v = Math.max(0, Math.floor(rest / (grow.length - k))); fit(i, m, v); rest -= v; });
  }
  let lines = [items.map((_, i) => i)];
  if (grid) lines = Array.from({ length:Math.ceil(items.length / L.cols) }, (_, k) => lines[0].slice(k * L.cols, (k + 1) * L.cols));
  if (wrap) {
    const all = lines[0]; lines = [[]];
    for (const i of all) { const line = lines.at(-1); if (line.length && spaced([...line, i].map(j => size[j][0]), L.gap) > room[0]) lines.push([i]); else line.push(i); }
  }
  const cols = grid ? Array.from({ length:Math.min(L.cols, items.length) }, (_, k) => Math.max(...lines.flatMap(l => l[k] === undefined ? [] : [size[l[k]][0]]))) : null;
  const main = lines.map(l => spaced(cols || l.map(i => size[i][m]), L.gap)), cross = lines.map(l => Math.max(...l.map(i => size[i][c])));
  const need = []; need[m] = Math.max(...main); need[c] = spaced(cross, L.gapY);

  if (hug[0] || hug[1]) {
    const i = insetOf(p), [lo, hi] = limits(p);
    const to = [0, 1].map(a => hug[a] ? Math.min(hi[a], Math.max(lo[a], need[a] + pad[a] + pad[a + 2] + i[a] + i[a + 2])) : [p.w, p.h][a]);
    if (to[0] !== p.w || to[1] !== p.h) { resize(p, to[0], to[1], true); changed = true; }
  }
  room = area();
  const start = { x:inside(p).x + pad[0], y:inside(p).y + pad[1] };
  const al = [L.ax, L.ay], off = (free, a) => Math.floor(Math.max(0, free) * a / 2);
  let at2 = off(room[c] - need[c], al[c]);
  lines.forEach((line, k) => {
    const spread = L.auto && !grid && line.length > 1 && room[m] > main[k] ? room[m] - main[k] : 0;
    let along = spread ? 0 : off(room[m] - (grid ? need[m] : main[k]), al[m]);
    line.forEach((i, j) => {
      const pos = [];
      pos[m] = along + (cols ? off(cols[j] - size[i][0], al[0]) : 0) + (spread ? Math.floor(spread * j / (line.length - 1)) : 0);
      pos[c] = at2 + off(cross[k] - size[i][c], al[c]);
      const b = box([items[i]]), dx = start.x + pos[0] - b.x, dy = start.y + pos[1] - b.y;
      if (dx || dy) { shift(items[i], dx, dy); changed = true; }
      along += (cols ? cols[j] : size[i][m]) + L.gap;
    });
    at2 += cross[k] + L.gapY;
  });
  return changed;
}
/** Give n the place in its layout that matches where it lies. moving = everything being dragged. */
function slot(n, moving = [n]) {
  const { list, up } = find(n.id), p = up.at(-1), L = p.layout, c = center(box([n]));
  const others = flows(p).filter(o => !moving.includes(o)), before = o => {
    const b = box([o]), q = center(b);
    return L.dir === 'v' ? q.y < c.y : L.dir === 'h' && !L.wrap ? q.x < c.x : b.y + b.h <= c.y || (b.y <= c.y && q.x < c.x);
  };
  const next = others[others.filter(before).length];
  list.splice(list.indexOf(n), 1); list.splice(next ? list.indexOf(next) : list.length, 0, n);
}
/** Turn a layout on, changed or off. A new one starts from how things already lie, so little moves. */
function setLayout(p, dir) {
  const win = p.type === 'window';
  if (!dir) { delete p.layout; if (!win) for (const k of ['x', 'y', 'w', 'h', 'fill']) delete p[k]; for (const n of p.children) { delete n.free; delete n.fill; } return; }
  if (p.layout) return p.layout.dir = dir;
  const body = win && inside(p);
  for (const n of p.children) { const b = box([n]); if (win && b && !hits(center(b), body)) n.free = true; }  // on the title or footer
  const items = flows(p), b = items.map(n => box([n])), row = b.filter(q => q.y < Math.min(...b.map(o => o.y + o.h)));  // side by side with the topmost
  if (dir === 'auto') dir = row.length < 2 ? 'v' : row.length === b.length ? 'h' : 'grid';
  const pos = new Map(items.map((n, i) => [n, b[i]]));
  const order = (x, y) => { const s = pos.get(x), t = pos.get(y); return dir === 'v' ? s.y - t.y : dir === 'h' ? s.x - t.x : s.y + s.h <= center(t).y ? -1 : t.y + t.h <= center(s).y ? 1 : s.x - t.x; };
  items.sort(order); p.children = [...items, ...p.children.filter(n => !items.includes(n))];
  const gapOf = (s, t, axis, len) => t ? Math.max(0, pos.get(t)[axis] - pos.get(s)[axis] - pos.get(s)[len]) : 4, cols = Math.max(1, row.length);
  const all = items.length ? box(items) : null, l = all && win ? Math.max(0, all.x - body.x) : 0, t = all && win ? Math.max(0, all.y - body.y) : 0;
  const gapY = dir === 'grid' ? gapOf(items[0], items[cols], 'y', 'h') : 4;
  if (!win) Object.assign(p, all || box(p.children));
  p.layout = { dir, ax:0, ay:0, gap:items.length < 2 ? 4 : dir === 'v' ? gapOf(items[0], items[1], 'y', 'h') : gapOf(items[0], items[1], 'x', 'w'), gapY, auto:false, wrap:false, cols:dir === 'grid' && cols > 1 ? cols : 4, pad:[l, t, l, t], hug:[!win, !win] };
}
function autoLayout() {  // Shift+A
  const nodes = editable();
  if (!nodes.length) return;
  if (nodes.length > 1 || !nodes[0].children) { if (nodes.some(n => holdsWindow(n))) return toast('Auto layout works inside a window, not on several windows.'); group(false); }
  const p = editable()[0];
  setLayout(p, p.layout ? null : 'auto'); commit(); refresh();
}

/* ---- drawing ---- */
const PENS = ['pencil', 'eraser', 'picker'], MOST = 2000;  // a drawing is no larger than any other picture
const pen = { color:'#000000', size:1, ...JSON.parse(localStorage.pen ?? '{}') };
let spot = null;  // the pixel under the mouse, while one of these tools is on
const pixel = p => ({ x:Math.floor(p.x), y:Math.floor(p.y) });
const picking = () => tool === 'picker' || (tool === 'pencil' && alt && !drag);
/** A canvas that can stand in for a loaded picture. */
const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width:w, height:h, naturalWidth:w, naturalHeight:h });
const probe = sheet(1, 1).getContext('2d', { willReadFrequently:true });
/** The color of the art at a pixel, whatever the zoom, without the grid and frames. Null where there is nothing. */
function colorAt({ x, y }) {
  probe.clearRect(0, 0, 1, 1); probe.imageSmoothingEnabled = false;
  for (const { n, hidden } of walk()) { const a = !hidden && n.type !== 'group' && artOf(n); if (a) probe.drawImage(a[0], a[1] - x, a[2] - y, a[3], a[4]); }
  const [r, g, b, solid] = probe.getImageData(0, 0, 1, 1).data;
  return solid ? '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('') : null;
}
function setPen(change) { Object.assign(pen, change); localStorage.pen = JSON.stringify(pen); penBar(); draw(); }
const drawingNow = () => { const n = picked(); return n.length === 1 && n[0].drawing ? n[0] : null; };
/** The pencil goes on in the selected drawing. Without one, or on another window, it starts a new layer there. */
function startDrawing(p) {
  const at = pixel(p), erase = tool === 'eraser', open = [...walk()].filter(w => !w.hidden && !w.locked);
  if (picking()) { const color = colorAt(at); if (color) { setPen({ color }); setTool('pencil'); } return; }
  const home = open.findLast(w => (w.n.type === 'window' || (w.n.game && w.n.children)) && hits(p, box([w.n])))?.n;
  let n = drawingNow();
  if (n && !open.some(w => w.n === n)) return toast(`"${nameOf(n)}" is hidden or locked.`);
  if (erase) n ??= open.findLast(w => w.n.drawing && hits(p, box([w.n])))?.n;
  else if (n && home && !find(n.id).up.includes(home)) n = null;
  if (erase && !n) return toast('The eraser works on drawings. Select one in the layers list.');
  if (n && !images.has(n.src)) return;  // still loading
  const isNew = !n, ink = { c:sheet(n?.w ?? 1, n?.h ?? 1), x:n?.x ?? at.x, y:n?.y ?? at.y, erase };
  if (isNew) {
    const names = new Set([...walk()].map(w => nameOf(w.n))); let i = 1; while (names.has(`Drawing ${i}`)) i++;
    n = { id:newId(), type:'image', drawing:true, name:`Drawing ${i}`, x:at.x, y:at.y, w:1, h:1 };
    if (home?.layout) n.free = true;  // auto layout doesn't move it
  } else { const g = ink.c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(images.get(n.src), 0, 0, n.w, n.h); }
  ink.used = [ink.x, ink.y, ink.x + ink.c.width, ink.y + ink.c.height];
  sel = new Set([n.id]);
  drag = { mode:'draw', n, ink, isNew, home, at }; dab(ink, at); refresh();
}
function dab(ink, at) {
  const s = pen.size, o = (s - 1) >> 1, x = at.x - o, y = at.y - o;
  if (ink.erase) return ink.c.getContext('2d').clearRect(x - ink.x, y - ink.y, s, s);
  const u = ink.used, now = [Math.min(u[0], x), Math.min(u[1], y), Math.max(u[2], x + s), Math.max(u[3], y + s)];
  if (now[2] - now[0] > MOST || now[3] - now[1] > MOST) return;
  ink.used = now;
  if (x < ink.x || y < ink.y || x + s > ink.x + ink.c.width || y + s > ink.y + ink.c.height) {  // more paper, with some to spare
    const l = Math.min(ink.x, x - 64), t = Math.min(ink.y, y - 64), c = sheet(Math.max(ink.x + ink.c.width, x + s + 64) - l, Math.max(ink.y + ink.c.height, y + s + 64) - t);
    c.getContext('2d').drawImage(ink.c, ink.x - l, ink.y - t); Object.assign(ink, { c, x:l, y:t });
  }
  const g = ink.c.getContext('2d'); g.fillStyle = pen.color; g.fillRect(x - ink.x, y - ink.y, s, s);
}
/** Every pixel from a to b, so a fast mouse leaves no gaps. */
function linePixels(a, b) {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  return Array.from({ length:n }, (_, i) => ({ x:Math.round(a.x + (b.x - a.x) * (i + 1) / n), y:Math.round(a.y + (b.y - a.y) * (i + 1) / n) }));
}
/** The line is done: cut off the empty paper and keep it as the layer's new picture. */
function endDrawing({ n, ink, isNew, home }) {
  const { c } = ink, rows = new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer);
  let l = c.width, t = c.height, r = 0, b = 0;
  rows.forEach((v, i) => { if (v) { const x = i % c.width, y = (i - x) / c.width; if (x < l) l = x; if (x >= r) r = x + 1; if (y < t) t = y; b = y + 1; } });
  if (!r) {  // all of it erased
    const { list } = find(n.id); list.splice(list.indexOf(n), 1); prune(); sel.clear();
  } else {
    const cut = sheet(r - l, b - t), src = crypto.randomUUID(); cut.getContext('2d').drawImage(c, -l, -t);
    const data = cut.toDataURL(), to = { x:ink.x + l, y:ink.y + t, w:r - l, h:b - t };
    if (data === assets[n.src] && Object.keys(to).every(k => n[k] === to[k])) return;  // nothing changed
    assets[src] = data; images.set(src, cut); Object.assign(n, to, { src });
    if (isNew) { (home?.children ?? doc.nodes).push(n); if (home) shut.delete(home.id); }
  }
  commit();
}
/** Color, size and which layer is drawn on, above the tools. */
function penBar() {
  const bar = $('pen'), n = drawingNow();
  bar.hidden = !PENS.includes(tool);
  bar.querySelector('[type=color]').value = pen.color;
  for (const [label, v] of [['Color code', pen.color], ['Pencil size', pen.size]]) { const i = bar.querySelector(`[aria-label="${label}"]`); if (document.activeElement !== i) i.value = v; }
  bar.querySelector('.on').textContent = tool === 'picker' ? 'Click a color on the canvas' : n ? `On: ${nameOf(n)}` : tool === 'eraser' ? 'Click a drawing' : 'Starts a new layer';
  bar.querySelector('button').hidden = tool !== 'pencil'; bar.querySelector('button').disabled = !n;
}

/* ---- pointer ---- */
const hits = (p, b, m = 0) => b && p.x >= b.x - m && p.y >= b.y - m && p.x < b.x + b.w + m && p.y < b.y + b.h + m;
let tags = [];  // the names on the canvas, in its pixels; y = the bottom
const TAG = 14;
/** Windows and outermost groups always show their name, a group inside another thing only while selected or under the mouse. */
function nameTags() {
  const d = dpr(), all = [...walk()].map((w, i) => ({ ...w, i, fixed:w.n.type === 'window' || !w.up.length })).filter(w => !w.hidden && (w.n.type === 'window' || (w.n.type === 'group' && (w.fixed || sel.has(w.n.id) || hover === w.n.id))));
  tags = []; cx.font = `${11 * d}px "Segoe UI",sans-serif`;
  for (const w of [...all.filter(w => w.fixed).reverse(), ...all.filter(w => !w.fixed)]) {
    const b = box([w.n]); if (!b) continue;
    const most = Math.max(40 * d, b.w * scale), full = nameOf(w.n), x = Math.round(pan.x + b.x * scale); let text = full, cut = full.length, y = Math.round(pan.y + b.y * scale) - 4 * d;
    while (cut > 1 && cx.measureText(text).width > most) text = full.slice(0, --cut).trimEnd() + '…';
    const wide = cx.measureText(text).width;
    while (tags.some(t => x < t.x + t.w && x + wide > t.x && y - TAG * d < t.y && y > t.y - TAG * d)) y -= TAG * d;  // a window at the corner of its group: the names go above each other
    tags.push({ ...w, x, y, w:wide, text });
  }
}
function drawTag(t) { if (!t) return; cx.font = `${11 * dpr()}px "Segoe UI",sans-serif`; cx.textBaseline = 'bottom'; cx.fillStyle = sel.has(t.n.id) || hover === t.n.id ? '#4aa3ff' : '#a4a8b5'; cx.fillText(t.text, t.x, t.y); }
/** The name under p, unless something lies on top of it. */
function tagAt(p, over = [...walk()].findLastIndex(w => !w.hidden && !w.locked && !loose(w.n) && hits(p, box([w.n])))) {
  const x = pan.x + p.x * scale, y = pan.y + p.y * scale, t = tags.filter(t => t.fixed && !t.locked && t.i > over && x >= t.x - 2 && x <= t.x + t.w + 2 && y >= t.y - TAG * dpr() && y <= t.y + 2).sort((a, b) => b.i - a.i)[0];
  return t && find(t.n.id)?.n;
}
/** Topmost node under p. Groups are picked whole, unless deep, or you are already working inside one. Windows never hide what's on them. */
function pick(p, deep) {
  const w = [...walk()].findLast(w => !w.hidden && !w.locked && !loose(w.n) && hits(p, box([w.n])));
  const named = tagAt(p);
  if (named) return named;
  if (!w || deep) return w?.n;
  const chain = [...w.up.filter(u => u.type === 'group'), w.n], inside = new Set(picked().flatMap(n => find(n.id).up.map(u => u.id)));
  let i = 0;
  while (i < chain.length - 1 && inside.has(chain[i].id)) i++;
  return chain[i];
}
const fixed = (n, axis) => partOf(n).min[axis] === partOf(n).max[axis];  // a line has only one height
function handles() {
  const n = editable();
  if (n.length !== 1 || loose(n[0]) || n[0].type === 'text' || tool !== 'select') return [];
  const b = box(n), out = [];
  for (const [hx, hy] of [[-1,-1],[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0]]) {
    if (isPart(n[0]) && ((hx && fixed(n[0], 0)) || (hy && fixed(n[0], 1)))) continue;
    const thin = axis => [b.w, b.h][axis] * scale < 30 * dpr() && !(isPart(n[0]) && fixed(n[0], axis));  // no room between the corners
    if ((!hx && thin(0)) || (!hy && thin(1))) continue;
    out.push({ hx, hy, px:pan.x + (b.x + b.w * (hx + 1) / 2) * scale, py:pan.y + (b.y + b.h * (hy + 1) / 2) * scale });
  }
  return out;
}
/** The handle under the mouse, or the edge: that works like the handle in its middle. */
function handleAt(e) {
  const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * dpr(), y = (e.clientY - r.top) * dpr();
  const all = handles(), near = all.find(h => Math.abs(h.px - x) <= 6 * dpr() && Math.abs(h.py - y) <= 6 * dpr());
  if (near || !all.length) return near;
  const b = box(editable()), l = pan.x + b.x * scale, t = pan.y + b.y * scale, w = b.w * scale, h = b.h * scale;
  const side = (v, from, size) => { const d = v - from, into = size < 10 * dpr() ? -1 : Math.min(3 * dpr(), size / 6); return d >= -4 * dpr() && d <= into ? -1 : d >= size - into && d <= size + 4 * dpr() ? 1 : 0; };  // small things keep room to be moved
  const hx = all.some(a => a.hx) && y >= t && y <= t + h ? side(x, l, w) : 0, hy = all.some(a => a.hy) && x >= l && x <= l + w ? side(y, t, h) : 0;
  return hx || hy ? { hx, hy } : undefined;
}
/* Smart guides: what moves is pulled onto edges and centers of the others, and to the same spacing as they have. */
const SIDES = [['x', 'w', 'y', 'h'], ['y', 'h', 'x', 'w']];
/** What a box can line up with: all that is on screen, except the ids in skip. */
function around(skip) {
  const view = { x:-pan.x / scale, y:-pan.y / scale, w:cv.width / scale, h:cv.height / scale };
  const seen = b => b && b.x < view.x + view.w && b.x + b.w > view.x && b.y < view.y + view.h && b.y + b.h > view.y;
  return smart ? [...walk()].filter(w => !w.hidden && !loose(w.n) && !skip.has(w.n.id)).map(w => ({ ...box([w.n]), n:w.n, up:w.up })).filter(seen) : [];
}
/** Neighbors of b in a row (axis 0) or column (1), and the gaps between the others there. Only things on the same window count. */
function rowOf(b, others, axis) {
  const [p, s, q, t] = SIDES[axis], c = center(b), end = o => o[p] + o[s];
  const home = picked().some(holdsWindow) ? undefined : others.findLast(o => o.n.type === 'window' && hits(c, o))?.n;
  const row = others.filter(o => o.up.findLast(u => !loose(u)) === home && o[q] < b[q] + b[t] && o[q] + o[t] > b[q]).sort((a, z) => a[p] - z[p]);
  const before = row.filter(o => center(o)[p] < c[p]).reduce((a, o) => a && end(a) >= end(o) ? a : o, null), after = row.find(o => center(o)[p] > c[p]) ?? null, gaps = [];
  let last = row[0];
  for (const o of row) { if (o[p] > end(last) && !(last === before && o === after)) gaps.push([last, o]); if (end(o) > end(last)) last = o; }
  return { before, after, gaps, size:([a, z]) => z[p] - end(a) };
}
/** How far to move b. xs/ys: which of its lines may snap (0, .5, 1). spaced: also to equal spacing. */
function snap(b, others, xs, ys, spaced) {
  const reach = 6 * dpr() / scale;
  const [dx, dy] = [xs, ys].map((lines, axis) => {
    const [p, s] = SIDES[axis], to = [];
    if (showRulers) for (const g of doc.guides) if (g.axis === p && g !== drag?.g) for (const f of lines) to.push(g.at - b[p] - b[s] * f);
    for (const o of others) for (const t of [0, .5, 1]) for (const f of lines) to.push(o[p] + o[s] * t - b[p] - b[s] * f);
    if (spaced && lines.length) {
      const { before:l, after:r, gaps, size } = rowOf(b, others, axis);
      if (l && r) to.push((l[p] + l[s] + r[p] - b[s]) / 2 - b[p]);
      for (const g of gaps) { if (l) to.push(l[p] + l[s] + size(g) - b[p]); if (r) to.push(r[p] - size(g) - b[s] - b[p]); }
    }
    return to.filter(d => Number.isInteger(d) && Math.abs(d) <= reach).reduce((a, d) => a === null || Math.abs(d) < Math.abs(a) ? d : a, null) ?? 0;
  });
  return { dx, dy };
}
/** The lines to show for b where it is now: { axis, at, from, to }, with px = a distance to write next to it, ends = drawn as a gap. */
function lineUp(b, others, xs, ys, spaced) {
  const out = [];
  [xs, ys].forEach((lines, axis) => {
    const [p, s, q, t] = SIDES[axis], told = new Set();
    for (const at of new Set(lines.map(f => b[p] + b[s] * f))) {
      const on = others.filter(o => [0, .5, 1].some(f => o[p] + o[s] * f === at));
      if (!on.length) continue;
      out.push({ axis:p, at, from:Math.min(b[q], ...on.map(o => o[q])), to:Math.max(b[q] + b[t], ...on.map(o => o[q] + o[t])) });
      const up = Math.max(...on.map(o => o[q] + o[t]).filter(v => v < b[q])), down = Math.min(...on.map(o => o[q]).filter(v => v > b[q] + b[t]));  // the nearest one on each side
      for (const [from, to] of [[up, b[q]], [b[q] + b[t], down]]) if (Number.isFinite(to - from) && !told.has(from + ',' + to)) { told.add(from + ',' + to); out.push({ axis:p, at, from, to, px:to - from }); }
    }
    if (!spaced || !lines.length) return;
    const { before, after, gaps, size } = rowOf(b, others, axis), mine = [before && [before, b], after && [b, after]].filter(g => g && size(g) > 0), equal = new Set();
    for (const g of mine) { const same = [...mine, ...gaps].filter(o => size(o) === size(g)); if (same.length > 1) same.forEach(o => equal.add(o)); }
    for (const g of equal) {
      const lo = Math.max(b[q], ...g.map(o => o[q])), hi = Math.min(b[q] + b[t], ...g.map(o => o[q] + o[t]));
      out.push({ axis:q, at:lo < hi ? (lo + hi) / 2 : center(b)[q], from:g[0][p] + g[0][s], to:g[1][p], px:size(g), ends:true });
    }
  });
  return out.filter(m => !m.px || m.ends || !out.some(o => o.ends && o.px === m.px && o.from === m.from && o.to === m.to));  // say it once
}
const limits = n => isPart(n) ? [partOf(n).step ? [partOf(n).min[0] + partOf(n).step * (n.text.split('\n').length - 1), partOf(n).min[1]] : partOf(n).min, partOf(n).max] : n.type === 'button' ? [styleOf(n).min, [2000, 500]] : [[1, 1], [2000, 2000]];
let drag = null, space = false, alt = false;
cv.onpointerdown = e => {
  cv.focus(); closePop(); base = null; guide = null;
  const g = !e.button && guideAt(e);
  if (g) { cv.setPointerCapture(e.pointerId); sel.clear(); drag = { mode:'guide', g, sx:e.clientX, sy:e.clientY }; if (g.at !== undefined) guide = g; return refresh(); }
  if (e.button > 1 || (!e.button && onRuler(e))) return;
  cv.setPointerCapture(e.pointerId);
  const p = toWorld(e);
  if (e.button === 1 || space || tool === 'hand') { e.preventDefault(); drag = { mode:'pan', x:e.clientX, y:e.clientY, pan:{ ...pan } }; return cursor(); }
  if (PENS.includes(tool)) return e.button ? undefined : startDrawing(p);
  if (MAKE[tool]) return place(tool, p, e);
  const h = handleAt(e);
  if (h) { const n = editable()[0]; drag = { mode:'resize', h, n, b:box([n]), p }; return; }
  let n = pick(p, e.ctrlKey || e.metaKey);
  // Dragging inside the current selection moves it even if something else is on top.
  if (n && !e.shiftKey && !sel.has(n.id) && !e.ctrlKey) sel = new Set([n.id]);
  else if (n && e.shiftKey) sel.has(n.id) ? sel.delete(n.id) : sel.add(n.id);
  else if (n && !sel.has(n.id)) sel = new Set([n.id]);
  if (!n && !e.shiftKey) sel.clear();
  drag = n && sel.has(n.id) ? { mode:'move', p, sx:e.clientX, sy:e.clientY, alt:e.altKey } : n ? null : { mode:'marquee', p, base:new Set(sel) };
  refresh();
};
cv.onpointermove = e => {
  const p = toWorld(e), r = cv.getBoundingClientRect(); alt = e.altKey;
  spot = PENS.includes(tool) && !onRuler(e) ? pixel(p) : null; if (spot) draw();
  if (showRulers) { mouse = { x:(e.clientX - r.left) * dpr(), y:(e.clientY - r.top) * dpr() }; draw(); }
  if (!drag) {
    const g = guideAt(e);
    if (g || onRuler(e)) { hover = null; cv.style.cursor = !g ? 'default' : g.axis === 'x' ? 'ew-resize' : 'ns-resize'; return draw(); }
  }
  if (!drag) {
    const h = tool === 'select' && !space && handleAt(e), was = hover;
    hover = tool === 'select' && !space && !h ? pick(p, e.ctrlKey || e.metaKey)?.id ?? null : null;
    cursor(h);
    if (was !== hover) draw();
    return;
  }
  if (drag.mode === 'pan') { pan = { x:Math.round(drag.pan.x + (e.clientX - drag.x) * dpr()), y:Math.round(drag.pan.y + (e.clientY - drag.y) * dpr()) }; return draw(); }
  if (drag.mode === 'draw') {
    const all = e.getCoalescedEvents?.() ?? [];
    for (const q of all.length ? all : [e]) { const to = pixel(toWorld(q)); for (const at of linePixels(drag.at, to)) dab(drag.ink, at); drag.at = to; }
    return draw();
  }
  if (drag.mode === 'guide') {
    const { g } = drag, x = g.axis === 'x';
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 3) return;
    drag.moved = true;
    if (!doc.guides.includes(g)) doc.guides.push(g);
    g.at = Math.round(p[g.axis]); guide = g;
    if (!e.shiftKey) { const s = snap({ x:g.at, y:g.at, w:0, h:0 }, around(new Set()), x ? [0] : [], x ? [] : [0]); g.at += x ? s.dx : s.dy; }  // to edges and middles of layers
    drag.out = (x ? e.clientX - r.left : e.clientY - r.top) < RULER || e.clientX > r.right || e.clientY > r.bottom;
    cv.style.cursor = drag.out ? 'not-allowed' : x ? 'ew-resize' : 'ns-resize';
    return draw();
  }
  if (drag.mode === 'marquee') {
    const a = drag.p;
    marquee = { x:Math.min(a.x, p.x), y:Math.min(a.y, p.y), w:Math.abs(a.x - p.x), h:Math.abs(a.y - p.y) };
    const m = marquee, touch = n => { const b = box([n]); return b && b.x < m.x + m.w && b.x + b.w > m.x && b.y < m.y + m.h && b.y + b.h > m.y; };
    // Things on a window are caught one by one; the window itself only when all of it is inside.
    const inside = n => { const b = box([n]); return b.x >= m.x && b.y >= m.y && b.x + b.w <= m.x + m.w && b.y + b.h <= m.y + m.h; };
    const caught = list => list.flatMap(n => n.hidden || n.locked ? [] : n.type !== 'window' ? (touch(n) ? [n] : []) : inside(n) ? [n] : caught(n.children));
    sel = new Set([...drag.base, ...caught(doc.nodes).map(n => n.id)]);
    return refresh();
  }
  if (drag.mode === 'move') {
    if (!drag.from) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 3) return;
      if (drag.alt) duplicate(true);
      const nodes = editable();
      if (!nodes.length) return drag = null;
      drag.flow = nodes.filter(inFlow);
      drag.parts = nodes.flatMap(leaves); drag.from = drag.parts.map(n => [n.x, n.y]); drag.b = box(nodes); hover = null;
    }
    let dx = Math.round(p.x - drag.p.x), dy = Math.round(p.y - drag.p.y);
    if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? dy = 0 : dx = 0;
    marks = [];
    if (!e.ctrlKey && !drag.flow.length) {
      const others = around(new Set(drag.parts.map(n => n.id))), at = () => ({ ...drag.b, x:drag.b.x + dx, y:drag.b.y + dy }), lines = [dx, dy].map(d => e.shiftKey && !d ? [] : [0, .5, 1]);
      const s = snap(at(), others, ...lines, true);
      dx += s.dx; dy += s.dy; marks = lineUp(at(), others, ...lines, true);
    }
    const follow = () => drag.parts.forEach((n, i) => { n.x = drag.from[i][0] + dx; n.y = drag.from[i][1] + dy; });
    follow();
    if (drag.flow.length) { for (const n of drag.flow) slot(n, drag.flow); relayout(); follow(); }  // the others make room
    draw(); return syncProps();
  }
  if (drag.mode === 'resize') {
    if (drag.start && Math.hypot(e.clientX - drag.start[0], e.clientY - drag.start[1]) < 4) return;  // just a click so far
    drag.start = null; drag.last = { clientX:e.clientX, clientY:e.clientY };
    const { h, n, b } = drag, r = { ...b }, [min, max] = limits(n), both = e.altKey && !inFlow(n);  // Alt: the opposite side moves as much, so the middle stays. A layout decides the place itself.
    const wx = Math.round(p.x - drag.p.x), wy = Math.round(p.y - drag.p.y);
    if (h.hx > 0) r.w += wx; if (h.hx < 0) { r.x += wx; r.w -= wx; }
    if (h.hy > 0) r.h += wy; if (h.hy < 0) { r.y += wy; r.h -= wy; }
    marks = [];
    const others = !e.ctrlKey && !e.shiftKey && r.w > 0 && r.h > 0 && around(new Set([n.id]));
    if (others) {
      const s = snap(r, others, h.hx ? [h.hx > 0 ? 1 : 0] : [], h.hy ? [h.hy > 0 ? 1 : 0] : []);
      if (h.hx > 0) r.w += s.dx; else if (h.hx < 0) { r.x += s.dx; r.w -= s.dx; }
      if (h.hy > 0) r.h += s.dy; else if (h.hy < 0) { r.y += s.dy; r.h -= s.dy; }
    }
    if (both) { r.w += r.w - b.w; r.h += r.h - b.h; }
    if (e.shiftKey && n.type === 'image' && h.hx && h.hy) { r.h = Math.round(r.w * b.h / b.w); if (h.hy < 0) r.y = b.y + b.h - r.h; }
    r.w = Math.min(max[0], Math.max(min[0], r.w)); r.h = Math.min(max[1], Math.max(min[1], r.h));
    if (both) { r.x = b.x + Math.floor((b.w - r.w) / 2); r.y = b.y + Math.floor((b.h - r.h) / 2); }
    else { if (h.hx < 0) r.x = b.x + b.w - r.w; if (h.hy < 0) r.y = b.y + b.h - r.h; }
    resizeByHand(n, h.hx ? r.w : null, h.hy ? r.h : null); shift(n, r.x - n.x, r.y - n.y);
    relayout();
    if (others) marks = lineUp(box([n]), around(new Set([n.id])), ...[h.hx, h.hy].map(v => !v ? [] : both ? [0, 1] : [v > 0 ? 1 : 0]));
    draw(); syncProps();
  }
};
for (const t of ['keydown', 'keyup']) addEventListener(t, e => {
  if (e.key !== 'Alt' || drag || !(hover || spot)) return;
  e.preventDefault(); alt = t === 'keydown'; cursor(); draw();  // no jump to the browser's menu
});
for (const t of ['keydown', 'keyup']) addEventListener(t, e => {  // pressing or letting go of a key counts right away, without moving the mouse
  if (drag?.mode !== 'resize' || !/^(Alt|Shift|Control)$/.test(e.key)) return;
  e.preventDefault();
  if (drag.last) cv.onpointermove({ ...drag.last, altKey:e.altKey, shiftKey:e.shiftKey, ctrlKey:e.ctrlKey });
});
cv.onpointerup = cv.onpointercancel = () => {
  const d = drag; drag = null; marquee = null; marks = [];
  if (d?.mode === 'draw') endDrawing(d);
  if (d?.out) removeGuide(d.g);
  else if (d?.mode === 'guide') commit();
  if (d?.mode === 'move' && d.from) adopt(picked());
  if (d?.made) { adopt([d.n]); if (d.n.type === 'text') d.n.cfg.color = inkAt(d.n); }
  if (d?.mode === 'move' || d?.mode === 'resize' || d?.made) commit();
  cursor(); refresh();
  if (d?.made && 'text' in d.n) edit();
};
cv.ondblclick = e => {
  const n = tool === 'select' && !onRuler(e) && !guideAt(e) && pick(toWorld(e), true);
  if (!n) return;
  sel = new Set([n.id]); refresh();
  if (n.drawing) return setTool('pencil');
  const row = tagAt(toWorld(e)) === n && $('layers').querySelector(`[data-id="${n.id}"] .lname`);
  if (row) return rename(row, n);  // on its name
  if ('text' in n) edit();
};
function edit() { const t = $('props').querySelector('[data-first]'); t?.focus(); t?.select(); }
cv.onpointerleave = () => { if (!drag) { hover = mouse = spot = null; draw(); } };
let wheelSum = 0;
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const r = cv.getBoundingClientRect(), k = e.deltaMode === 1 ? 33 : 1;
  if (e.ctrlKey || e.metaKey) {
    if (Math.sign(e.deltaY) !== Math.sign(wheelSum)) wheelSum = 0;
    wheelSum += e.deltaY * k;  // touchpads send many tiny steps
    if (Math.abs(wheelSum) >= 30) { zoomStep(-wheelSum, (e.clientX - r.left) * dpr(), (e.clientY - r.top) * dpr()); wheelSum = 0; }
  } else {
    const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
    pan.x = Math.round(pan.x - dx * k * dpr()); pan.y = Math.round(pan.y - dy * k * dpr()); draw();
  }
}, { passive:false });
/** Two arrows, one behind the other. The tip of the front one points. */
const COPYING = (arrow => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" stroke-width="1.2" stroke-linejoin="round">${arrow(9, 5, '#fff', '#000')}${arrow(2, 2, '#000', '#fff')}</svg>`)}") 2 2, copy`)(
  (x, y, fill, line) => `<path transform="translate(${x} ${y})" d="M0 0v16l4.200-4 2.600 6 2.800-1.200-2.600-5.800h5.800z" fill="${fill}" stroke="${line}"/>`);
function cursor(h) {
  cv.style.cursor = drag?.mode === 'pan' ? 'grabbing' : space || tool === 'hand' ? 'grab' : MAKE[tool] || PENS.includes(tool) ? 'crosshair'
    : h ? (h.hx && h.hy ? (h.hx === h.hy ? 'nwse-resize' : 'nesw-resize') : h.hx ? 'ew-resize' : 'ns-resize')
    : (drag ? drag.mode === 'move' && drag.alt : alt && hover) ? COPYING : 'default';  // Alt+drag makes a copy
}

/* ---- actions ---- */
/** Pinned sides of k, which lies on p. Title buttons stay in the right corner, and what's on the footer of a window with a layout stays there. */
const pinOf = (k, p) => k.pin ?? (isTitleButton(k) ? [1, 0] : [0, p.layout && p.type === 'window' && k.free && center(box([k])).y > p.y + p.h - partOf(p).inset[3] ? 1 : 0]);
const isTitleButton = n => n.type === 'control' && partOf(n).kind === 'title button';
const canStretch = (k, axis) => !loose(k) && k.type !== 'text' && !(isPart(k) && fixed(k, axis));
/** While dragging or typing a size, always start from how things were: going through a tiny size must not lose anything. */
let base = null;
function resizeByHand(n, w, h) {
  const axes = [w !== null, h !== null].join();
  if (base?.axes !== axes) base = { axes, of:new Map() };
  if (!base.of.has(n)) base.of.set(n, leaves(n).map(l => [l, l.x, l.y, l.w, l.h, l.cfg?.width, l.cfg?.height]));
  for (const [l, x, y, lw, lh, cw, ch] of base.of.get(n)) { Object.assign(l, { x, y }); if (l.type === 'button') Object.assign(l.cfg, { width:cw, height:ch }); else if (l.type !== 'text') Object.assign(l, { w:lw, h:lh }); }
  resize(n, w, h);
}
/** The room n lies in, for aligning: the inside of its window or frame, or that window's title bar or footer if it's there. */
function roomOf(n) {
  const p = find(n.id).up.findLast(u => !loose(u));
  if (!p) return null;
  const r = inside(p), y = center(box([n])).y;
  return p.type !== 'window' || hits({ x:r.x, y }, { ...r, w:1 }) ? r : y < r.y ? { ...r, y:p.y, h:r.y - p.y } : { ...r, y:r.y + r.h, h:p.y + p.h - r.y - r.h };
}
/** One layer: to what it lies on. Several: to each other. axis 0 = x, to 0/1/2 = start, center, end. */
function align(axis, to) {
  const nodes = editable().filter(n => !inFlow(n) && box([n])), all = picked().length > 1 ? box(picked()) : null;
  for (const n of nodes) {
    const b = box([n]), r = all ?? roomOf(n), k = axis ? ['y', 'h'] : ['x', 'w'];
    if (r) shift(n, ...[0, 1].map(a => a === axis ? r[k[0]] + Math.floor((r[k[1]] - b[k[1]]) * to / 2) - b[k[0]] : 0));
  }
  commit(); refresh();
}
const closeOf = w => w.children.find(n => n.type === 'control' && n.style.startsWith('BtClose'));
function toggleClose(w) {
  const old = closeOf(w), p = partOf({ style:'BtClose' });
  if (old) w.children.splice(w.children.indexOf(old), 1);
  else w.children.push({ id:newId(), type:'control', style:p.name, x:w.x + w.w - 18, y:w.y + 6, text:'', cfg:{}, w:p.size[0], h:p.size[1], value:0, ...(w.layout ? { free:true } : {}) });
  commit(); refresh();
}
/** auto = done by a layout. By hand, a size stops hugging or filling. */
function resize(n, w, h, auto) {
  if (!auto) for (const flag of [n.layout?.hug, n.fill]) if (flag) { if (w !== null) flag[0] = false; if (h !== null) flag[1] = false; }
  if (n.children) for (const k of n.children) if (!inFlow(k) && box([k])) {
    const pin = pinOf(k, n), by = [w, h].map((v, a) => v === null ? 0 : v - [n.w, n.h][a]), old = [n.w, n.h];
    shift(k, ...by.map((d, a) => pin[a] === 1 ? d : pin[a] === 3 ? Math.floor((old[a] + d) / 2) - Math.floor(old[a] / 2) : 0));
    const to = by.map((d, a) => pin[a] === 2 && d && canStretch(k, a) ? Math.min(limits(k)[1][a], Math.max(limits(k)[0][a], sizeOf(k)[a] + d)) : null);
    if (to[0] !== null || to[1] !== null) { resize(k, ...to, true); if (k.layout) arrange(k); }
  }
  if (n.type === 'button') {
    if (w !== null) n.cfg.width = w;
    if (h !== null) n.cfg.height = h === styleOf(n).size[1] ? null : h;
    art(n);
  } else { if (w !== null) n.w = w; if (h !== null) n.h = h; if (isPart(n)) art(n); }
}
let nextControl = 'BtClose';  // what the control tool places
const last = {};  // the look you used last, per type
const fromPart = (type, name) => () => { const p = partOf({ style:last[type]?.style ?? name }); return { style:p.name, text:type === 'window' && p.text ? 'WINDOW' : p.text ? 'LABEL' : '', cfg:clone(last[type]?.cfg ?? p.defaults), w:p.size[0], h:p.size[1], ...(type === 'window' ? { children:[] } : {}) }; };
const MAKE = {
  window:fromPart('window', 'window'), box:fromPart('box', 'beige'),
  control:() => { const p = partOf({ style:nextControl }); return { style:p.name, text:p.kind === 'tabs' ? 'ONE\nTWO\nTHREE' : p.text ? 'SELECT' : '', cfg:clone(p.defaults), w:p.size[0], h:p.size[1], value:0 }; },
  text:() => ({ text:'TEXT', cfg:clone(last.text?.cfg ?? TEXT) }),
  button:() => { const style = last.button?.style ?? 'orange_01'; return { style, text:'OK', cfg:{ ...clone(last.button?.cfg ?? STYLES.find(s => s.name === style).defaults), width:null, height:null } }; },
};
/** Put a new layer at p. Windows and boxes can be dragged to size right away. */
function place(type, p, e) {
  const n = { id:newId(), type, x:Math.round(p.x), y:Math.round(p.y), ...MAKE[type]() };
  doc.nodes.push(n); sel = new Set([n.id]); setTool('select');
  drag = { mode:'placed', made:true, n };
  if (isPart(n)) { const [fw, fh] = [fixed(n, 0), fixed(n, 1)]; Object.assign(drag, { mode:'resize', p, start:[e.clientX, e.clientY], h:{ hx:fw ? 0 : 1, hy:fh ? 0 : 1 }, b:{ x:n.x, y:n.y, w:fw ? n.w : 0, h:fh ? n.h : 0 } }); if (fw && fh) drag.mode = 'placed'; }
  refresh();
}
/** Things dropped on a window, also one of the game, become part of it; dragged off, they leave it. Members of a group stay in the group. */
function adopt(nodes) {
  for (const n of nodes) {
    const { up, list } = find(n.id), b = box([n]), was = up.at(-1);
    if (was?.type === 'window' && was.layout && !n.free && b && hits(center(b), box([was])) && !hits(center(b), inside(was))) n.free = true;  // dropped on the title or footer
    if (!b || holdsWindow(n) || (n.game && n.children) || up.some(u => u.type === 'group')) continue;
    const c = { x:b.x + b.w / 2, y:b.y + b.h / 2 };
    const home = [...walk()].findLast(w => (w.n.type === 'window' || (w.n.game && w.n.children)) && !w.hidden && !w.locked && hits(c, box([w.n])))?.n;
    if (home === up.at(-1)) continue;
    list.splice(list.indexOf(n), 1); (home?.children ?? doc.nodes).push(n);
    delete n.free; delete n.fill;
    if (home?.layout) { if (hits(center(b), inside(home))) slot(n); else n.free = true; }
  }
}
/** Readable text color for where n lies. */
const inkAt = n => { const w = find(n.id).up.findLast(u => u.type === 'window'); return w ? partOf(w).ink : '#ffffff'; };
function add(nodes) { doc.nodes.push(...nodes); adopt(nodes); sel = new Set(nodes.map(n => n.id)); commit(); refresh(); }
const dataUrl = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(Error(`Could not read ${f.name}.`)); r.readAsDataURL(f); });
async function addImages(files, p, into) {
  const made = [];
  p ||= { x:(cv.width / 2 - pan.x) / scale, y:(cv.height / 2 - pan.y) / scale };
  for (const f of files) {
    if (!f.type.startsWith('image/') || f.type.includes('svg')) { toast(`${f.name} is not a supported image.`); continue; }
    try {
      const src = await dataUrl(f);
      const pic = await picture(src);
      const id = [...new Uint8Array(await crypto.subtle.digest('SHA-1', await f.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('');
      assets[id] = src; images.set(id, pic);
      const w = pic.naturalWidth, h = pic.naturalHeight, off = made.length * 10;
      made.push({ id:newId(), type:'image', name:f.name.replace(/\.[^.]+$/, '') || 'Image', x:Math.round(p.x - w / 2) + off, y:Math.round(p.y - h / 2) + off, w, h, src:id });
    } catch (e) { toast(e.message); }
  }
  if (made.length) { paste(made, into && find(into.id)?.n); setTool('select'); }
}
const fresh = (n, d) => { const c = clone(n), each = m => { m.id = newId(); if (!loose(m)) { m.x += d; m.y += d; } m.children?.forEach(each); }; each(c); return c; };
/** Copies look like their originals: show those pictures right away, they also give the copies their size. */
function warm(nodes) { for (const l of nodes.flatMap(leaves)) if (l.type !== 'image') { const got = cache.get(keyOf(l)); if (got) shown.set(l.id, got); } }
/** The one selected group, auto layout or window: that's where nodes are pasted. Pasting again goes to the same place. Not into what was just copied itself. */
function pasteTarget(nodes) {
  const ids = [...sel].sort().join();
  const w = pasted?.ids === ids ? find(pasted.into) : sel.size === 1 && !(nodes.length && clipboard[0].id === ids) && find(ids);
  if (!w || !w.n.children || w.locked || w.hidden || ([...w.up, w.n].some(u => u.type === 'window') && nodes.some(holdsWindow))) return null;
  return w.n;
}
function paste(made, into, here) {
  pasted = null;
  if (!into) return add(made);
  warm(made);
  const room = box([into]), b = box(made), to = into.type === 'window' ? inside(into) : room;
  if (!here && b && !hits(center(b), room)) for (const n of made) shift(n, Math.round(to.x + (to.w - b.w) / 2 - b.x), Math.round(to.y + (to.h - b.h) / 2 - b.y));  // came from elsewhere: in the middle
  for (const n of made) { delete n.free; delete n.fill; if (into.type === 'window' && into.layout && b && !hits(center(box([n])), inside(into))) n.free = true; }  // on the title or footer
  into.children.push(...made); shut.delete(into.id);
  sel = new Set(made.map(n => n.id)); pasted = { ids:[...sel].sort().join(), into:into.id }; commit(); refresh();
}
/** What was copied takes the place of each selected thing: its spot, its layer and how it is pinned. */
function pasteReplace() {
  const old = editable(), made = [];
  if (!clipboard.length) return toast('Copy something first, then select what it should replace.');
  if (!old.length) return toast(sel.size ? 'What you selected is locked.' : 'Select what the copy should replace.');
  if (clipboard.some(holdsWindow) && old.some(n => find(n.id).up.length)) return toast('A window can only replace something that is not inside a window or group.');
  for (const n of old) {
    const { list } = find(n.id), a = box([n]), copies = clipboard.map(c => fresh(c, 0));
    warm(copies);
    const b = box(copies), by = (axis, p, s) => a[p] - b[p] + Math.round((a[s] - b[s]) * ({ 1:1, 3:.5 }[n.pin?.[axis]] ?? 0));  // pinned right or bottom: that edge stays
    const dx = by(0, 'x', 'w'), dy = by(1, 'y', 'h');
    for (const c of copies) { shift(c, dx, dy); for (const k of ['free', 'pin', 'fill']) { delete c[k]; if (n[k] && k !== 'fill') c[k] = clone(n[k]); } }
    if (n.game && !n.children && copies.length === 1) Object.assign(copies[0], { name:n.name, game:n.game });  // still exported under the game's name
    list.splice(list.indexOf(n), 1, ...copies); made.push(...copies);
  }
  sel = new Set(made.map(n => n.id)); commit(); refresh();
}
let lastCopy = null;  // the copies made last, and where their originals were
/** Ctrl+D. While the last copies are still selected it repeats them: the next ones land as far away as those were moved. */
function duplicate(dragging) {
  const nodes = picked(), b = box(nodes), made = [];
  if (!b) return;
  let dx = dragging ? 0 : 10, dy = dx, again = false;
  if (!dragging && lastCopy?.ids === [...sel].sort().join() && (b.x !== lastCopy.x || b.y !== lastCopy.y)) { dx = b.x - lastCopy.x; dy = b.y - lastCopy.y; again = true; }
  for (const n of nodes) { const { list } = find(n.id), c = fresh(n, 0); shift(c, dx, dy); list.splice(list.indexOf(n) + 1, 0, c); made.push(c); }
  warm(made);
  sel = new Set(made.map(n => n.id));
  if (again) adopt(made.filter(n => !inFlow(n)));  // may have left its window, or reached another
  lastCopy = { ids:[...sel].sort().join(), x:b.x, y:b.y };
  if (!dragging) commit();
}
function removeGuide(g) { doc.guides = doc.guides.filter(o => o !== g); guide = null; commit(); refresh(); }
function remove() { if (guide && !sel.size) return removeGuide(guide); for (const n of editable()) { const { list } = find(n.id); list.splice(list.indexOf(n), 1); } prune(); sel.clear(); commit(); refresh(); }
function group(done = true, out) {
  const nodes = editable();
  if (!nodes.length) return;
  const { list } = find(nodes.at(-1).id), top = nodes.at(-1), g = { id:newId(), type:'group', name:'Group', children:nodes, ...(out ? { out } : {}), ...(nodes.every(n => n.free) ? { free:true } : {}) };
  for (const n of nodes) { delete n.free; delete n.fill; }
  list.splice(list.indexOf(top) + 1, 0, g);
  for (const n of nodes) for (const w of [...walk()]) if (w.list !== g.children && w.list.includes(n)) { w.list.splice(w.list.indexOf(n), 1); break; }
  prune(); sel = new Set([g.id]); if (done) { commit(); refresh(); }
}
function ungroup() {
  const out = [];
  for (const g of editable()) if (g.type === 'group') { const { list } = find(g.id); for (const n of g.children) { delete n.free; delete n.fill; if (g.free) n.free = true; } list.splice(list.indexOf(g), 1, ...g.children); out.push(...g.children); } else out.push(g);
  sel = new Set(out.map(n => n.id)); commit(); refresh();
}
function reorder(dir, all) {
  const nodes = editable();
  for (const n of dir > 0 ? nodes.reverse() : nodes) {
    const { list } = find(n.id), i = list.indexOf(n), j = all ? (dir > 0 ? list.length - 1 : 0) : Math.min(list.length - 1, Math.max(0, i + dir));
    if (!all && nodes.includes(list[j])) continue;
    list.splice(i, 1); list.splice(j, 0, n);
  }
  commit(); refresh();
}
function nudge(dx, dy) {
  for (const n of editable()) {
    if (!inFlow(n)) { shift(n, dx, dy); continue; }
    // In a layout the arrows change the order instead.
    const p = parentOf(n), others = flows(p), L = p.layout, i = others.indexOf(n);
    const step = L.dir === 'grid' ? Math.sign(dx) + Math.sign(dy) * L.cols : L.dir === 'v' ? Math.sign(dy) : Math.sign(dx), to = others[i + step];
    if (!step || !to) continue;
    p.children.splice(p.children.indexOf(n), 1); p.children.splice(p.children.indexOf(to) + (step > 0 ? 1 : 0), 0, n);
  }
  commit('nudge');
}
function setTool(t) { tool = t; hover = spot = null; penBar(); for (const b of $('tools').querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === t); cursor(); draw(); }

/* ---- keyboard ---- */
const typing = () => { const a = document.activeElement; return (/^(INPUT|SELECT|TEXTAREA)$/.test(a?.tagName) && !/^(checkbox|color|file)$/.test(a.type)) || $('dlg').open; };
/** All that lies next to the selection; the second time, or with nothing selected, everything. */
function selectAll() {
  const ids = list => list.filter(n => !n.locked && !n.hidden).map(n => n.id), first = picked()[0], near = first ? ids(find(first.id).list) : [];
  sel = new Set(near.some(id => !sel.has(id)) ? near : ids(doc.nodes)); refresh();
}
/** Enter: what's in the selected groups and windows. Shift+Enter: what the selection is in. Nothing further that way: the selection stays. */
function step(up) {
  const nodes = picked(), next = up ? nodes.map(parentOf).filter(Boolean) : nodes.flatMap(n => (n.children ?? []).filter(k => !k.locked && !k.hidden));
  if (!next.length) return;
  if (!up) for (const n of nodes) shut.delete(n.id);
  sel = new Set(next.map(n => n.id)); sel = new Set(picked().map(n => n.id)); refresh();  // not also what's inside another one
}
function toggle(key) { const nodes = picked(), on = nodes.some(n => !n[key]); for (const n of nodes) if (on) n[key] = true; else delete n[key]; commit(); refresh(); }
const SHORTCUTS = [['Undo', 'Ctrl+Z'], ['Redo', 'Ctrl+Shift+Z or Ctrl+Y'], ['Select all', 'Ctrl+A'], ['Rename', 'Double-click a name'], ['Select contents, parent', 'Enter, Shift+Enter'], ['Copy, cut, paste', 'Ctrl+C, X, V'], ['Paste into a group', 'Select it, then Ctrl+V'], ['Paste to replace', 'Ctrl+Shift+R or Ctrl+Shift+Alt+V'], ['Duplicate', 'Ctrl+D or Alt+drag'], ['Repeat the last copy', 'Ctrl+D again'], ['Delete', 'Delete'],
  ['Group', 'Ctrl+G'], ['Ungroup', 'Ctrl+Shift+G'], ['Auto layout', 'Shift+A'], ['Align left, center, right', 'Alt+A, H, D'], ['Align top, middle, bottom', 'Alt+W, V, S'], ['Number fields, by 1 or 10', 'Up/Down, Shift+Up/Down'], ['Forward, backward', 'Ctrl+] and Ctrl+['], ['To front, to back', '] and ['], ['Hide or show', 'Ctrl+Shift+H'], ['Lock or unlock', 'Ctrl+Shift+L'],
  ['Pencil, eraser, color picker', 'P, E, I'], ['Pick a color while drawing', 'Alt+click'], ['Add an image', 'Ctrl+I'], ['Resize', 'Drag an edge or a corner'], ['Resize from both sides', 'Alt while resizing'], ['Move 1 or 10 pixels', 'Arrows, Shift+arrows'], ['Zoom', 'Ctrl+wheel, Ctrl++ and Ctrl+-'], ['100%', 'Ctrl+0'], ['Fit everything, selection', 'Shift+1, Shift+2'], ['Rulers and guides', 'Shift+R'], ['Smart guides', 'Ctrl+U'], ['Drag without snapping', 'Ctrl while dragging'], ['New guide', 'Drag out of a ruler'], ['Remove a guide', 'Drag it back, or Delete'], ['Export', 'Ctrl+Shift+E'], ['Save now', 'Ctrl+S']];
addEventListener('keydown', e => {
  const k = /^Key[A-Z]$/.test(e.code) && !/^[a-z]$/i.test(e.key) ? e.code[3].toLowerCase() : e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;  // by key position when typing Hebrew
  if (mod && k === 's') { e.preventDefault(); return save(); }
  if (e.key === 'Escape' && !$('pop').hidden) return closePop();
  const field = document.activeElement, side = e.altKey && !mod && !typing() && { a:[0, 0], h:[0, 1], d:[0, 2], w:[1, 0], v:[1, 1], s:[1, 2] }[k];
  if (side && !drag) { e.preventDefault(); return align(...side); }
  if (mod && 'zydg'.includes(k) && (field.type === 'number' || field.tagName === 'SELECT') && $('props').contains(field)) { field.blur(); cv.focus(); }  // these act on the canvas, also from a number field
  if (mod && e.shiftKey && (k === 'r' || (k === 'v' && e.altKey))) {  // also from a field: Ctrl+Shift+R would reload the page
    e.preventDefault();
    if (!drag && !$('dlg').open) { if (typing()) { field.blur(); cv.focus(); } pasteReplace(); }
    return;
  }
  if (typing()) { if ((e.key === 'Escape' || (e.key === 'Enter' && document.activeElement.tagName !== 'TEXTAREA')) && !$('dlg').open) { document.activeElement.blur(); cv.focus(); } return; }
  if (e.code === 'Space') { if (document.activeElement === cv || document.activeElement === document.body) { e.preventDefault(); space = true; cursor(); } return; }
  const arrows = { ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1] }[e.key];
  const run = arrows && !mod ? () => nudge(arrows[0] * (e.shiftKey ? 10 : 1), arrows[1] * (e.shiftKey ? 10 : 1))
    : mod ? { z:() => travel(e.shiftKey ? 1 : -1), y:() => travel(1), d:() => duplicate(), u:toggleSmart, i:!e.shiftKey && (() => $('file').click()), g:() => e.shiftKey ? ungroup() : group(),
        a:selectAll, h:e.shiftKey && (() => toggle('hidden')), l:e.shiftKey && (() => toggle('locked')), e:e.shiftKey && (() => exportWindows()), c:copy, x:() => { copy(); remove(); },
        '=':() => zoomStep(1), '+':() => zoomStep(1), '-':() => zoomStep(-1), 0:() => zoomTo(1), ']':() => reorder(1), '[':() => reorder(-1) }[k]
    : e.shiftKey && k === 'r' ? toggleRulers : e.shiftKey && k === 'a' ? autoLayout : e.shiftKey && e.code === 'Digit1' ? () => fit() : e.shiftKey && e.code === 'Digit2' ? () => fit(picked(), 32)
    : { c:() => controlMenu(), l:() => libraryMenu(), v:() => setTool('select'), h:() => setTool('hand'), b:() => setTool('button'), w:() => setTool('window'), t:() => setTool('text'), r:() => setTool('box'), i:() => setTool('picker'), p:() => setTool('pencil'), e:() => setTool('eraser'), delete:remove, backspace:remove, ']':() => reorder(1, true), '[':() => reorder(-1, true),
        enter:(field === cv || field === document.body) && (() => step(e.shiftKey)),  // on a focused button, Enter presses it
        escape:() => { if (tool !== 'select') setTool('select'); else { sel.clear(); guide = null; refresh(); } } }[k];
  if (run && !drag) { e.preventDefault(); run(); }
});
addEventListener('keyup', e => { if (e.code === 'Space') { space = false; cursor(); } });
addEventListener('blur', () => { space = alt = false; cursor(); });
function copy() { clipboard = clone(picked()); pasted = null; if (clipboard.length) navigator.clipboard?.writeText('').catch(() => {}); }  // clear the system clipboard, so paste knows this copy is newer
addEventListener('paste', e => {
  if (typing()) return;
  const files = [...e.clipboardData.files];
  if (files.length) return addImages(files, null, pasteTarget([]));
  if (clipboard.length) { const made = clipboard.map(n => fresh(n, 10)), into = pasteTarget(made); paste(made, into); clipboard = clone(made); }
});
addEventListener('beforeunload', e => { if (dirty) { save(); e.preventDefault(); } });
/* ---- tooltips: the browser's own ones take too long to appear ---- */
const tip = el('div', { id:'tip', hidden:true }); document.body.append(tip);
let tipFor = null, tipText = '', tipTimer;
function tipOff() { clearTimeout(tipTimer); tip.hidden = true; if (tipFor && !tipFor.title) tipFor.title = tipText; tipFor = null; }
addEventListener('pointerover', e => {
  const on = e.target.closest?.('[title]');
  if (tipFor && tipFor.contains(e.target) && (!on || on === tipFor || on.contains(tipFor))) { if (tipFor.title) { tipText = tipFor.title; tipFor.title = ''; } return; }
  tipOff();
  if (!on?.title || e.buttons) return;
  tipFor = on; tipText = on.title; on.title = '';  // empty while shown, so the browser's own doesn't come too
  tipTimer = setTimeout(() => {
    if (!on.isConnected) return tipOff();
    tip.textContent = tipText; tip.hidden = false;
    const r = on.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(4, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 4)) + 'px';
    tip.style.top = (r.bottom + h + 8 < innerHeight ? r.bottom + 6 : r.top - h - 6) + 'px';
  }, on.classList.contains('layer') ? 500 : 60);  // names in the layer list are already readable
});
for (const t of ['pointerdown', 'keydown', 'wheel', 'blur']) addEventListener(t, tipOff, { capture:true, passive:true });
document.documentElement.addEventListener('pointerleave', tipOff);

let draggedControl = null;  // from the menu; without this the browser would drop its flat preview picture
$('stage').ondragover = e => { if (draggedControl || [...e.dataTransfer.types].includes('Files')) e.preventDefault(); };
$('stage').ondrop = e => {
  e.preventDefault();
  if (draggedControl) {
    nextControl = draggedControl; draggedControl = null;
    const n = { id:newId(), type:'control', ...MAKE.control() }, p = toWorld(e), [w, h] = [n.w ?? 80, n.h];
    setTool('select'); return add([Object.assign(n, { x:Math.round(p.x - w / 2), y:Math.round(p.y - h / 2) })]);
  }
  addImages([...e.dataTransfer.files], toWorld(e));
};
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => e.preventDefault());  // a missed drop must not replace the page
$('file').onchange = e => { addImages([...e.target.files]); e.target.value = ''; };

/* ---- layers ---- */
let dragged = null;
/** Lights up the row of what the mouse is over on the canvas, or of the closed group it is in. */
function markHover() {
  const f = hover && find(hover), rows = [...$('layers').children], row = f && [f.n, ...f.up.toReversed()].map(n => rows.find(r => r.dataset.id === n.id)).find(Boolean);
  for (const r of rows) r.classList.toggle('over', r === row);
}
function drawLayers() {
  if ($('layers').querySelector('input')) return;  // renaming
  const rows = [], active = new Set(picked().flatMap(n => [n, parentOf(n)]));  // whose line is lit: what's selected, and what that lies in
  const each = (list, up, off, inOrder, more = []) => {  // more: per level, whether another one follows below, so its line goes on
    const shownList = inOrder ? list : [...list].reverse();
    for (const n of shownList) {  // in a layout: same order as on the canvas
      const row = el('div', { className:'layer', draggable:true, title:nameOf(n) }), hide = off || n.hidden;
      row.setAttribute('role', 'treeitem'); row.setAttribute('aria-selected', sel.has(n.id));
      row.classList.toggle('sel', sel.has(n.id)); row.classList.toggle('off', !!hide);
      row.ariaLevel = up.length + 1; row.dataset.id = n.id; row.dataset.type = n.type;
      const goes = [...more, n !== shownList.at(-1)];
      row.style.setProperty('--depth', up.length); row.classList.toggle('leaf', !n.children?.length);
      row.classList.toggle('within', up.some(u => sel.has(u.id)));
      up.forEach((u, i) => {
        const add = kind => { const line = el('i', { className:kind + (active.has(u) ? ' lit' : '') }); line.style.setProperty('--at', i); row.append(line); };
        if (goes[i + 1]) add('line');
        if (i === up.length - 1) add('branch');
      });
      if (n.children?.length) { row.ariaExpanded = !shut.has(n.id); const c = el('button', { className:'caret' + (shut.has(n.id) ? ' shut' : ''), ariaLabel:'Show or hide contents', onclick:e => { e.stopPropagation(); shut.has(n.id) ? shut.delete(n.id) : shut.add(n.id); drawLayers(); } }, icon('tri', 12)); row.append(c); }
      else row.append(el('span', { className:'caret' }));  // keeps the icons of one level in line
      const name = el('span', { className:'lname', textContent:nameOf(n) });
      const flag = (key, on, offIcon, title) => { const b = iconButton(n[key] ? on : offIcon, title, e => { e.stopPropagation(); n[key] = !n[key]; if (!n[key]) delete n[key]; commit(); refresh(); }, 14); b.classList.toggle('on', !!n[key]); return b; };
      const count = n.children?.length && shut.has(n.id) ? [el('span', { className:'count', textContent:n.children.length })] : [];
      row.append(icon(n.type === 'group' ? 'folder' : n.states ? 'button' : n.drawing ? 'pencil' : n.type, 14), name, ...count, el('span', { className:'flags' }, flag('locked', 'lock', 'unlock', n.locked ? 'Unlock' : 'Lock'), flag('hidden', 'eyeoff', 'eye', n.hidden ? 'Show' : 'Hide')));
      row.onclick = e => {
        if (e.shiftKey && sel.size) { const ids = rows.map(r => r.dataset.id), a = ids.indexOf([...sel].at(-1)), b = ids.indexOf(n.id); for (const id of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) sel.add(id); }
        else if (e.ctrlKey || e.metaKey) sel.has(n.id) ? sel.delete(n.id) : sel.add(n.id);
        else sel = new Set([n.id]);
        refresh();
      };
      row.oncontextmenu = e => { e.preventDefault(); if (!sel.has(n.id)) sel = new Set([n.id]); refresh(); contextMenu(e); };
      name.ondblclick = () => rename($('layers').querySelector(`[data-id="${n.id}"] .lname`), n);
      row.onpointerenter = () => { hover = n.id; draw(); }; row.onpointerleave = () => { hover = null; draw(); };
      row.ondragstart = e => { if (!sel.has(n.id)) sel = new Set([n.id]); dragged = picked(); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); };
      row.ondragend = () => { dragged = null; mark(); };
      const where = e => { const r = row.getBoundingClientRect(), t = (e.clientY - r.top) / r.height; return n.children && t > .25 && t < .75 ? 'into' : t < .5 ? 'above' : 'below'; };
      const mark = c => { for (const r of rows) r.classList.remove('above', 'below', 'into'); if (c) row.classList.add(c); };
      row.ondragover = e => { if (dragged) { e.preventDefault(); mark(where(e)); } };
      row.ondrop = e => { if (dragged) { e.preventDefault(); e.stopPropagation(); moveTo(dragged, n, where(e)); } };
      rows.push(row);
      if (n.children && !shut.has(n.id)) each(n.children, [...up, n], hide, !!n.layout, goes);
    }
  };
  each(doc.nodes, [], false);
  $('layers').replaceChildren(...rows);
}
function moveTo(nodes, target, where) {
  const t = find(target.id);
  if (nodes.some(n => n === target || t.up.includes(n))) return;  // not into itself
  if ((where === 'into' ? [...t.up, target] : t.up).some(u => u.type === 'window') && nodes.some(n => holdsWindow(n))) return toast('A window cannot go inside another window.');
  for (const n of nodes) { const { list } = find(n.id); list.splice(list.indexOf(n), 1); }
  const list = where === 'into' ? target.children : t.list;
  list.splice(where === 'into' ? list.length : list.indexOf(target) + ((where === 'above') !== !!t.up.at(-1)?.layout ? 1 : 0), 0, ...nodes);
  prune(); commit(); refresh();
}
function rename(span, n) {
  const i = el('input', { value:nameOf(n), maxLength:64, ariaLabel:'Layer name' });
  span.closest('.layer').draggable = false;
  span.replaceWith(i); i.focus(); i.select();
  let done = false;
  i.onclick = e => e.stopPropagation();
  i.onblur = () => { if (done) return; done = true; const v = i.value.trim(); i.remove(); if (v !== nameOf(n)) { if (v) n.name = v; else delete n.name; commit(); } refresh(); };
  i.onkeydown = e => { if (e.key === 'Escape') i.value = nameOf(n); };
}

/* ---- properties ---- */
let syncs = [], propsFor = '';
const syncProps = () => { for (const f of syncs) f(); };
const sec = (title, ...kids) => el('div', { className:'sec' }, ...(title ? [el('h2', { textContent:title })] : []), ...kids);
const row = (label, ...kids) => el('div', { className:'row' }, ...(label ? [el('span', { className:'l', textContent:label })] : []), ...kids);
/** What all of nodes have in common, or undefined. */
const same = (nodes, f) => { const v = nodes.map(f); return v.every(x => x === v[0]) ? v[0] : undefined; };
/** get gives '' when several selected things differ: a blank box. Then the arrow keys change each from its own value: set gets a function. */
function number(label, get, set, min, max, short) {
  const i = el('input', { type:'number', min, max, step:1, ariaLabel:label });
  i.oninput = () => { if (i.value !== '' && i.validity.valid) { set(+i.value); commit(label); syncProps(); } };
  i.onfocus = () => base = null;
  i.onblur = () => { i.value = get(); base = null; };
  i.onkeydown = e => {
    const by = { ArrowUp:1, ArrowDown:-1 }[e.key];
    if (!by) return;
    e.preventDefault();
    if (i.value === '' && get() === '') { set(v => v + by * (e.shiftKey ? 10 : 1)); commit(label); return syncProps(); }
    i.value = Math.min(i.max === '' ? Infinity : +i.max, Math.max(i.min === '' ? -Infinity : +i.min, (i.value === '' ? get() : +i.value) + by * (e.shiftKey ? 10 : 1)));
    i.oninput();
  };
  syncs.push(() => { if (document.activeElement !== i) i.value = get(); });
  return short ? el('label', {}, short, i) : i;
}
function choice(label, options, get, set) {
  const s = el('select', { className:'grow', ariaLabel:label, onchange:() => { set(s.value); commit(); syncProps(); } }, ...options.map(([v, t]) => el('option', { value:v, textContent:t })));
  syncs.push(() => s.value = get());
  return s;
}
function segments(label, options, get, set) {
  const box = el('div', { className:'seg' }); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
  for (const [v, title, ico] of options) { const b = el('button', { title, ariaLabel:title, onclick:() => { set(v); commit(); syncProps(); } }, ico ? icon(ico) : title); syncs.push(() => b.setAttribute('aria-pressed', get() === v)); box.append(b); }
  return box;
}
const showIf = (e, test) => { syncs.push(() => e.hidden = !test()); return e; };

function drawProps() {
  const nodes = picked(), sig = nodes.map(n => n.id).join() + '|' + at0(nodes);
  if (sig !== propsFor) { propsFor = sig; syncs = []; $('props').replaceChildren(...build(nodes)); }
  syncProps();
}
const at0 = nodes => JSON.stringify([padSides, nodes.map(n => { const { up } = find(n.id); return [n.style, n.layout?.dir, n.layout?.wrap, inFlow(n), up.at(-1)?.layout?.dir, canFill(n), up.map(u => [u.id, u.out])]; })]);
const EMPTY = el('div', { className:'empty dim' }, el('img', { src:'/mushroom.png', alt:'', width:62, height:65 }), 'Select something to see its properties.');  // made once: a new picture would flash while it loads
function build(nodes) {
  if (!nodes.length) return [EMPTY];
  const live = () => nodes.map(n => find(n.id)?.n).filter(Boolean);  // undo swaps the node objects
  const b = () => box(live()) || { x:0, y:0, w:0, h:0 };
  const move = (dx, dy) => { for (const n of live().flatMap(leaves)) { n.x += dx; n.y += dy; } };
  const one = nodes.length === 1 ? nodes[0] : null, get = () => live()[0] || one;
  const size = nodes.every(n => !loose(n) && n.type !== 'text'), holders = nodes.filter(n => n.children), inPanel = holders.length === nodes.length;
  const sized = axis => v => { for (const n of live()) { const [lo, hi] = limits(n).map(l => l[axis]), to = Math.min(hi, Math.max(lo, typeof v === 'function' ? v(sizeOf(n)[axis]) : v)); resizeByHand(n, axis ? null : to, axis ? to : null); } };
  const wh = size ? [['Width', 2000, 'W'], ['Height', nodes.some(n => n.type === 'button') ? 500 : 2000, 'H']].map(([label, max, short], axis) => number(label, () => same(live(), n => sizeOf(n)[axis]) ?? '', sized(axis), 1, max, short)) : [];
  wh.forEach((l, axis) => l.lastChild.disabled = nodes.some(n => isPart(n) && fixed(n, axis)));
  const withMode = wh.map((l, axis) => sharedModes(nodes, axis).length > 1 ? el('div', { className:'size' }, l, modeButton(live, axis)) : l);
  const sizes = !size ? '' : withMode.some((l, i) => l !== wh[i]) ? el('div', { className:'row' }, ...withMode) : row('Size', ...wh), lies = one && find(one.id).up.at(-1), canAlign = !one || (!inFlow(one) && roomOf(one));
  const out = [sec(one ? nameOf(one) : `${nodes.length} selected`,
    ...(canAlign ? [alignRow()] : []),
    row('Position', number('X', () => b().x, v => move(v - b().x, 0), -99999, 99999, 'X'), number('Y', () => b().y, v => move(0, v - b().y), -99999, 99999, 'Y')),
    ...(lies && !loose(lies) && !inFlow(one) ? [pinRow(get)] : []),
    inPanel ? '' : sizes)];
  if (one && inFlow(one)) for (const i of out[0].querySelectorAll('[aria-label=X], [aria-label=Y]')) { i.disabled = true; i.title = 'Placed by auto layout'; }
  if (one) { const h = out[0].firstChild; syncs.push(() => h.textContent = nameOf(get())); }
  if (one?.type === 'image') {
    const pic = () => images.get(get().src);
    out[0].append(showIf(row('', el('button', { textContent:'Original size', onclick:() => { resize(get(), pic().naturalWidth, pic().naturalHeight); commit(); refresh(); } })), () => pic() && (pic().naturalWidth !== get().w || pic().naturalHeight !== get().h)));
    const c = CONTROLS.find(c => c.name === one.name);
    if (c) out[0].append(el('div', { className:'warn', textContent:'This is a flat picture of a ' + c.layer.toLowerCase() + ', so it stretches.' }), el('button', { textContent:'Turn into a real one', onclick:() => {
      const n = get(), was = [n.w, n.h]; nextControl = c.name; delete n.name; delete n.src;
      Object.assign(n, MAKE.control(), { type:'control' }); if (n.w !== null) for (const a of [0, 1]) n['wh'[a]] = Math.min(c.max[a], Math.max(c.min[a], was[a]));
      commit(); refresh();
    } }));
  }
  if (holders.length) out.push(layoutProps(() => live().filter(n => n.children), inPanel ? sizes : '', inPanel ? '' : ` (${holders.length} of ${nodes.length} selected)`));
  if (nodes.every(n => parentOf(n)?.layout)) out.push(childProps(live));
  if (one?.type === 'window') {
    const i = el('input', { type:'checkbox', onchange:() => toggleClose(get()) }); syncs.push(() => i.checked = !!closeOf(get()));
    out.push(sec('Window', el('label', { className:'row' }, i, 'Close button')));
  }
  if (!one || one.type === 'group') out.push(sec('Group', row('', ...(one ? [el('button', { textContent:'Ungroup', title:'Ctrl+Shift+G', onclick:ungroup })]
    : [el('button', { textContent:'Group', title:'Ctrl+G', onclick:() => group() }), el('button', { textContent:'Group into background', title:'Exported as part of the background picture', onclick:() => group(true, 'bg') })])), one ? '' : el('button', { textContent:'Add auto layout (Shift+A)', title:'Puts all of them in one auto layout', onclick:autoLayout })));
  if (one && one.type !== 'window') out.push(...exportProps(get));
  if (one?.states) out.push(stateProps(get));
  if (one?.game) out.push(sec('From the game', el('div', { className:'dim', textContent:one.game })));
  if (one?.type === 'button') out.push(...buttonProps(get, out[0]));
  if (one?.type === 'control') out.push(...controlProps(get));
  if (one && (isPart(one) || one.type === 'text')) out.push(...textProps(get));
  return out;
}
/* ---- export ---- */
/** What becomes a folder: every window, and every group that lies outside them. */
const units = (list = doc.nodes) => list.flatMap(n => n.hidden ? [] : n.type === 'window' ? [n] : n.type !== 'group' ? [] : holdsWindow(n) ? units(n.children) : [n]);
function exportProps(get) {
  const { n, up } = find(get().id), by = up.find(u => u.out), top = units();
  if (by) return [sec('Export', el('div', { className:'dim', textContent:`Exported together with "${nameOf(by)}".` }))];
  if (![n, ...up].some(u => top.includes(u))) return n.hidden ? [] : [sec('Export', el('div', { className:'dim', textContent:'Not exported: it lies outside a window. Drag it onto one, or group it.' }))];
  const options = top.includes(n) ? [['', 'Buttons and controls apart, the rest merged'], ['bg', 'Everything as one image']]
    : n.type === 'group' ? [['', 'Buttons and controls apart, the rest in background'], ['bg', 'Everything in the background'], ['own', 'Everything as one image']]
    : n.type === 'control' ? [['', { tabs:'Its titles, each by itself', scrollbar:'Only its place, or also its parts' }[partOf(n).kind.split(',')[0]] ?? 'Its states and parts'], ['bg', 'In the background'], ['own', 'One image, as shown']]
    : n.type === 'button' || n.states ? [['', '4 state images'], ['bg', 'In the background']] : [['', 'In the background'], ['own', 'Its own image']];
  return [sec('Export', choice('Export as', options, () => get().out ?? '', v => { if (v) get().out = v; else delete get().out; }))];
}
let exporting = false;
/** Before exporting: every size known, and the project saved, because that's what gets exported. */
async function allSaved() {
  for (let i = 0; i < 100 && [...walk()].some(w => !w.n.children && waiting(w.n)); i++) await new Promise(ok => setTimeout(ok, 100));
  await save();
  if (dirty) throw Error('Your last changes are not saved, so nothing was exported.');
}
/** Straight to the browser's downloads, each layer as it looks now. */
async function exportPng(nodes) {
  if (exporting) return;
  exporting = true;
  try {
    await allSaved();
    for (const n of nodes) el('a', { download:nameOf(n) + '.png', href:(await post('/api/png', { name:doc.name, id:n.id })).image }).click();
    toast(`Downloaded ${nodes.map(n => nameOf(n) + '.png').join(', ')}`, true);
  } catch (e) { toast(e.message); } finally { exporting = false; }
}
/** Default: the windows that hold the selection, or all of them. */
async function exportWindows(which) {
  if (exporting) return;
  const all = units(), chosen = which ?? all.filter(u => picked().some(p => p === u || find(p.id).up.includes(u) || leaves(p).includes(u))), list = chosen.length ? chosen : all;
  if (!list.length) return toast('Nothing to export yet. Draw a window first, or group what belongs together.');
  exporting = true;
  try {
    await allSaved();
    const apart = new Set([...walk()].filter(w => !w.hidden && w.n.type === 'control' && [w.n, ...w.up].some(u => list.includes(u)) && ![w.n, ...w.up].some(u => u.out)).map(w => partOf(w.n).kind.split(',')[0]));
    if ([...walk()].some(w => !w.hidden && w.n.states && w.n.game?.startsWith('Basic.img/') && w.up.some(u => list.includes(u)) && ![w.n, ...w.up].some(u => u.out))) apart.add('buttons');
    const basic = Object.fromEntries(Object.entries({ scrollbar:'Scrollbar pictures', tabs:'Tab sprites (the titles are always exported)', buttons:'The game\'s small buttons (close, OK, cancel...)' }).filter(([k]) => apart.has(k)));
    const got = await ask('What do you want to export?' + (Object.keys(basic).length ? ' Every v83 Basic.img already has the parts with a tick box, so they are left out unless you tick them.' : ''), 'Export', basic,
      { png:'PNG pictures, a folder per window', img:'One .img file for v83 (GMS encryption), to import with HaRepacker' }, localStorage.exportAs === 'img' ? 'img' : 'png');
    if (!got) return;
    const also = got.filter(v => v in basic), format = got.includes('img') ? 'img' : 'png';
    localStorage.exportAs = format;
    const { folder } = await post('/api/folder', { start:localStorage.exportFolder });
    if (!folder) return;
    localStorage.exportFolder = folder;
    const req = { name:doc.name, folder, also, format, ids:list.map(n => n.id), names:Object.fromEntries([...walk()].map(w => [w.n.id, nameOf(w.n)])) };
    let out = await post('/api/export-windows', req);
    if (out.exists) {
      if (!await ask(`Already in ${folder}: ${out.exists.join(', ')}. Overwrite?`, 'Overwrite')) return;
      out = await post('/api/export-windows', { ...req, overwrite:true });
    }
    const loose = which ? 0 : doc.nodes.filter(n => !n.children && !n.hidden).length;
    toast([`Exported ${out.exported.join(', ')} to ${out.folder}`, ...(format === 'img' ? ['Import it into UIWindow.img with HaRepacker. It holds only what you exported, so don\'t put it in place of a file of the game.', 'The .json beside it says where everything goes.'] : []), ...out.notes, ...(loose ? [`Not exported: ${loose} layer${loose > 1 ? 's' : ''} outside any window.`] : [])].join('\n'), !out.notes.length);
  } catch (e) { toast(e.message); } finally { exporting = false; }
}

let padSides = false;
const layoutChange = f => { f(); commit(); refresh(); };
function alignRow() {
  const set = (label, axis, keys) => { const s = el('div', { className:'seg' }); s.setAttribute('role', 'group'); s.setAttribute('aria-label', label); s.append(...keys.map(([title, name, key], to) => iconButton(name, `${title} (Alt+${key})`, () => align(axis, to)))); return s; };
  return el('div', { className:'row' }, set('Align horizontally', 0, [['Align left', 'alignl', 'A'], ['Align center', 'alignc', 'H'], ['Align right', 'alignr', 'D']]),
    set('Align vertically', 1, [['Align top', 'alignt', 'W'], ['Align middle', 'alignm', 'V'], ['Align bottom', 'alignb', 'S']]));
}
/** What it keeps its distance to, as two lists and as a picture to click. */
function pinRow(get) {
  const pin = () => pinOf(get(), parentOf(get())), NAMES = [['Left', 'Right', 'Left + right', 'Center'], ['Top', 'Bottom', 'Top + bottom', 'Center']];
  const set = (a, v) => { const p = [...pin()]; p[a] = v; get().pin = p; };
  const list = a => { const s = choice(a ? 'Vertical pin' : 'Horizontal pin', NAMES[a].map((t, i) => [i, t]).filter(([i]) => i !== 2 || canStretch(get(), a)), () => pin()[a], v => set(a, +v)); s.classList.remove('grow'); return s; };
  const pic = el('div', { className:'pins' });
  for (const a of [0, 1]) for (const v of [0, 1, 3]) {
    const title = `Pin to ${NAMES[a][v].toLowerCase()}`, b = el('button', { className:'p' + a + v, title:title + (v < 2 && canStretch(get(), a) ? '\nShift+click: both sides' : ''), ariaLabel:title + (v === 3 ? (a ? ' vertically' : ' horizontally') : ''),
      onclick:e => { const now = pin()[a]; set(a, v < 2 && now === 2 ? 1 - v : v < 2 && e.shiftKey && now === 1 - v && canStretch(get(), a) ? 2 : v); commit(); syncProps(); } });
    syncs.push(() => b.setAttribute('aria-pressed', pin()[a] === v || (v < 2 && pin()[a] === 2))); pic.append(b);
  }
  return el('div', { className:'row', title:'What it keeps its distance to when the window or group changes size' }, el('span', { className:'l', textContent:'Pinned to' }), el('div', { className:'pinlists' }, list(0), list(1)), pic);
}
/** How n can get its width (axis 0) or height (1). Hug = as large as its contents: a layout, or the text of a button or tabs. */
const hugsText = (n, axis) => axis === 0 && (n.type === 'button' || (n.type === 'control' && partOf(n).kind === 'tabs'));
const sizeModes = (n, axis) => isPart(n) && fixed(n, axis) ? [] : ['fixed', ...(n.layout || hugsText(n, axis) ? ['hug'] : []), ...(canFill(n) ? ['fill'] : [])];
const sizeMode = (n, axis) => canFill(n) && n.fill?.[axis] ? 'fill' : n.layout?.hug[axis] || (hugsText(n, axis) && (n.type === 'button' ? n.cfg.width : n.w) === null) ? 'hug' : 'fixed';
function setSizeMode(n, axis, mode) {
  if (hugsText(n, axis) && mode !== 'fill') { const w = mode === 'hug' ? null : sizeOf(n)[0]; if (n.type === 'button') n.cfg.width = w; else n.w = w; }
  if (n.layout) n.layout.hug[axis] = mode === 'hug';
  if (canFill(n)) (n.fill ||= [false, false])[axis] = mode === 'fill';
  if (n.type === 'button') last.button = clone(n);
}
const MODES = { fixed:'Fixed', hug:'Hug', fill:'Fill' };
/** The ones all of nodes can have. */
const sharedModes = (nodes, axis) => sizeModes(nodes[0], axis).filter(m => nodes.every(n => sizeModes(n, axis).includes(m)));
function modeButton(live, axis) {
  const what = axis ? 'height' : 'width', name = el('span'), b = el('button', { onclick:() => {
    if (!$('pop').hidden) return closePop();
    const nodes = live(), now = same(nodes, n => sizeMode(n, axis)), long = same(nodes, n => sizeOf(n)[axis]), full = { fixed:`Fixed ${what}` + (long === undefined ? '' : ` (${long})`), hug:'Hug contents', fill:'Fill container' };
    openPop('menu modes', b, sharedModes(nodes, axis).map(m => {
      const off = m === 'fill' && nodes.some(n => parentOf(n).layout.hug[axis]), i = el('button', { disabled:off, title:off ? 'What it lies in hugs its contents here, so there is nothing to fill' : '', className:axis ? 'tall' : '',
        onclick:() => { closePop(); layoutChange(() => live().forEach(n => setSizeMode(n, axis, m))); } }, el('span', { className:'tick', textContent:m === now ? '✓' : '' }), icon('size' + m), full[m]);
      i.setAttribute('aria-pressed', m === now); return i;
    }));
  } }, name, icon('caret', 12));
  syncs.push(() => { const m = MODES[same(live(), n => sizeMode(n, axis))]; name.textContent = m ?? ''; b.title = b.ariaLabel = `${axis ? 'Height' : 'Width'}: ${m ?? 'different'}`; });
  return b;
}
/** all: the selected things that can have a layout. What differs between them is blank; a change goes to every one that has a layout. */
function layoutProps(all, sizes, note) {
  const on = () => all().filter(n => n.layout), get = f => same(on(), n => f(n.layout)), each = f => on().forEach(n => f(n.layout)), dir = get(L => L.dir), grids = on().some(n => n.layout.dir === 'grid');
  const num = (label, key, min, max, short) => number(label, () => get(L => L[key] ?? 0) ?? '', v => each(L => L[key] = typeof v === 'function' ? Math.min(max, Math.max(min, v(L[key] ?? 0))) : v), min, max, short);
  const out = sec('Auto layout' + note, row('', segments('Direction', [[null, 'No layout', 'dirnone'], ['v', 'Vertical', 'dirv'], ['h', 'Horizontal', 'dirh'], ['grid', 'Grid', 'dirgrid']], () => same(all(), n => n.layout?.dir ?? null), v => all().forEach(n => setLayout(n, v)))));
  out.append(sizes);
  if (!on().length) return out;
  // Spreading out needs a size of its own to spread in, so along the layout it no longer hugs.
  const setAuto = v => each(L => { L.auto = v; if (v) L.hug[L.dir === 'v' ? 1 : 0] = false; });
  const toggleAuto = () => { if (!grids) layoutChange(() => setAuto(!get(L => !!L.auto))); };
  const nine = el('div', { className:'nine', title:grids ? '' : 'Double-click: gap Auto or Fixed', ondblclick:toggleAuto });
  syncs.push(() => nine.className = 'nine' + (get(L => !!L.auto) && dir && !grids ? ' spread ' + dir : '')); nine.setAttribute('role', 'group'); nine.setAttribute('aria-label', 'Alignment');
  ['top', 'middle', 'bottom'].forEach((v, ay) => ['left', 'center', 'right'].forEach((h, ax) => {
    const b = el('button', { title:`Align ${v} ${h}` + (grids ? '' : '\nDouble-click: gap Auto or Fixed'), ariaLabel:`Align ${v} ${h}`, onclick:() => layoutChange(() => each(L => Object.assign(L, { ax, ay }))) });
    syncs.push(() => b.setAttribute('aria-pressed', on().every(({ layout:L }) => (L.ax === ax || (L.auto && L.dir === 'h')) && (L.ay === ay || (L.auto && L.dir === 'v'))))); nine.append(b);
  }));
  const gaps = el('div', { className:'grow' });
  if (dir === 'grid') gaps.append(row('Columns', num('Columns', 'cols', 1, 50)), row('Gap', num('Gap', 'gap', 0, 500, 'X'), num('Row gap', 'gapY', 0, 500, 'Y')));
  else {
    const gap = num('Gap', 'gap', 0, 500); syncs.push(() => gap.disabled = on().every(n => n.layout.auto && n.layout.dir !== 'grid'));
    gaps.append(row('Gap', gap));
    if (!grids) gaps.append(row('', segments('Gap mode', [[false, 'Fixed'], [true, 'Auto']], () => get(L => !!L.auto), setAuto)));
    if (dir === 'h') {
      const w = el('input', { type:'checkbox', onchange:() => layoutChange(() => each(L => L.wrap = w.checked)) }), wrap = () => get(L => !!L.wrap);
      syncs.push(() => { w.checked = !!wrap(); w.indeterminate = wrap() === undefined; });
      gaps.append(el('label', { className:'row' }, w, 'Wrap')); if (wrap()) gaps.append(row('Row gap', num('Row gap', 'gapY', 0, 500)));
    }
  }
  out.append(el('div', { className:'flowbox' }, nine, gaps));
  {
    const side = (label, short, ...to) => number(label, () => same(on().flatMap(n => to.map(i => n.layout.pad[i])), v => v) ?? '', v => each(L => { for (const i of to) L.pad[i] = typeof v === 'function' ? Math.min(500, Math.max(0, v(L.pad[i]))) : v; }), 0, 500, short);
    out.append(row('Padding', ...(padSides ? [side('Padding left', 'L', 0), side('Padding right', 'R', 2), side('Padding top', 'T', 1), side('Padding bottom', 'B', 3)] : [side('Padding left and right', '↔', 0, 2), side('Padding top and bottom', '↕', 1, 3)])),
      el('button', { textContent:padSides ? 'Both sides together' : 'Each side', onclick:() => { padSides = !padSides; drawProps(); } }));
  }
  return out;
}
/** Whether n can take the space that's left in the layout it lies in. */
const canFill = n => { const L = parentOf(n)?.layout; return !!L && L.dir !== 'grid' && !L.wrap && !n.free && !loose(n) && !['text', 'window'].includes(n.type); };
/** For something that lies in a layout. */
function childProps(live) {
  const free = el('input', { type:'checkbox', onchange:() => layoutChange(() => { for (const n of live()) if (free.checked) n.free = true; else if (n.free) { delete n.free; slot(n); } }) });
  syncs.push(() => { const v = same(live(), n => !!n.free); free.checked = !!v; free.indeterminate = v === undefined; });
  const out = sec('In the layout');
  out.append(el('label', { className:'row' }, free, 'Ignore auto layout'));
  return out;
}
function buttonProps(get, first) {
  const c = () => get().cfg, st = styleOf(get()), look = () => shown.get(get().id);
  const upd = f => v => { f(v); last.button = clone(get()); art(get()); draw(); };
  const num = (label, key, min, max, short) => number(label, () => c()[key], upd(v => c()[key] = v), min, max, short);
  const clipBox = el('input', { type:'checkbox', onchange:() => { upd(() => c().clip = clipBox.checked)(); commit(); syncProps(); } }); syncs.push(() => clipBox.checked = c().clip !== false);
  const clip = el('label', { className:'row', title:'Off: an icon or text larger than the button sticks out instead of being cut off' }, clipBox, 'Clip content');
  const spills = showIf(el('div', { className:'dim' }), () => c().clip === false && look()?.pad?.some(Boolean));
  syncs.push(() => { const l = look(); if (l?.pad) spills.textContent = `Exported pictures are ${l.picture.join(' x ')}. The button itself starts at X ${l.pad[0]}, Y ${l.pad[1]}.`; });
  first.append(
    row('Padding', num('Padding', 'padding', 0, 500), el('span', { className:'dim', textContent:'each side' })),
    clip, spills,
    showIf(el('div', {}, el('div', { className:'warn', textContent:`Gradient will stretch: the native height is ${st.size[1]}.` }), el('button', { textContent:'Native height', onclick:() => { upd(() => c().height = null)(); commit(); syncProps(); } })), () => c().height !== null && c().height !== st.size[1]));

  const text = el('input', { className:'grow', maxLength:200, ariaLabel:'Text' }); text.dataset.first = 1;
  text.oninput = () => { upd(() => get().text = text.value)(); commit('text'); syncProps(); };
  syncs.push(() => { if (document.activeElement !== text) text.value = get().text; });
  const warn = el('div', { className:'warn bad' });
  syncs.push(() => { const l = look(); warn.textContent = !l ? '' : l.missing.length ? `The font has no ${l.missing.join(' ')}` : l.fits ? '' : "The text or icon doesn't fit. Make the button larger, turn off Clip content, or change the padding or nudge."; });

  const pick = el('button', { className:'pick', title:'Change style', onclick:() => stylePicker(pick, name => {
    const n = get(), untouched = JSON.stringify(n.cfg.states) === JSON.stringify(styleOf(n).defaults.states);
    upd(() => { n.style = name; if (untouched) n.cfg.states = clone(styleOf(n).defaults.states); if (n.cfg.height === styleOf(n).size[1]) n.cfg.height = null; })(); commit(); refresh();
  }, st.name) }, el('img', { src:`/thumb/${st.name}.png`, alt:'', width:48, height:st.size[1] }), st.label);

  const align = segments('Text alignment', [['left', 'Align left', 'left'], ['center', 'Align center', 'center'], ['right', 'Align right', 'right'], ['justify', 'Justify', 'justify']], () => c().align, upd(v => c().align = v));
  const icons = el('div', { className:'icons' });
  const choose = n => { upd(() => { c().icon = n || null; if (/^(?!my-).*(left|right)/.test(n)) c().icon_side = /left/.test(n) ? 'left' : 'right'; })(); commit(); syncProps(); };
  const rebuild = names => { ICON_NAMES = names; propsFor = ''; drawProps(); };
  const addIcons = async files => {
    let first;
    for (const f of files) try {
      if (f.size > 1e6) throw Error('This file is too large for an icon.');
      const got = await post('/api/icon', { name:f.name.replace(/\.[^.]+$/, ''), data:await dataUrl(f) });
      first ||= got.name; ICON_NAMES = got.icons;
    } catch (e) { toast(`${f.name}: ${e.message}`); }
    if (first) { if (get()) choose(first); rebuild(ICON_NAMES); }
  };
  for (const n of ['', ...ICON_NAMES]) {
    const mine = n.startsWith('my-'), label = n ? n.replace(/^my-/, '').replaceAll('_', ' ') : 'No icon', b = el('button', { title:label, ariaLabel:label, onclick:() => choose(n) }, n ? '' : 'None');
    if (n) b.append(el('img', { src:`/icon/${n}.png`, alt:'', onload() { this.style.width = this.naturalWidth * (Math.max(this.naturalWidth, this.naturalHeight) > 15 ? 1 : 2) + 'px'; } }));
    syncs.push(() => b.setAttribute('aria-pressed', (c().icon || '') === n));
    icons.append(!mine ? b : el('span', { className:'mine' }, b, el('button', { className:'drop', title:`Remove "${label}" from the list`, ariaLabel:`Remove ${label}`, textContent:'×', onclick:async () => {
      if ([...walk()].some(w => w.n.cfg?.icon === n)) return toast('This icon is still used in this project.');
      try { rebuild((await post('/api/icon-remove', { name:n })).icons); } catch (e) { toast(e.message); }
    } })));
  }
  const file = el('input', { type:'file', accept:$('file').accept, multiple:true, hidden:true, onchange:() => addIcons([...file.files]) });
  icons.append(el('button', { textContent:'Add', title:'Add your own icons\nYou can also drop image files here', onclick:() => file.click() }), file);
  icons.ondragover = e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); icons.classList.add('into'); } };
  icons.ondragleave = () => icons.classList.remove('into');
  icons.ondrop = e => { e.preventDefault(); icons.classList.remove('into'); if (e.dataTransfer.files.length) addIcons([...e.dataTransfer.files]); };
  const place = choice('Icon placement', [['text', 'Next to the text'], ['edge', "At the button's edge"], ['panel', 'In a gray end panel']], () => c().icon_panel ? 'panel' : c().icon_edge ? 'edge' : 'text', upd(v => { c().icon_edge = v === 'edge'; c().icon_panel = v === 'panel'; }));
  const side = choice('Icon side', [['left', 'Left'], ['right', 'Right']], () => c().icon_side, upd(v => c().icon_side = v)); side.classList.remove('grow');
  const iconOpts = showIf(el('div', {}, row('Side', side, place), showIf(row('Gap to text', num('Icon gap', 'icon_gap', 0, 500)), () => !c().icon_panel),
    row('Icon nudge', num('Icon nudge X', 'icon_dx', -500, 500, 'X'), num('Icon nudge Y', 'icon_dy', -500, 500, 'Y'))), () => c().icon);

  let link = true;
  const cell = (s, key, props) => {
    const set = v => { for (const x of link && s !== 'disabled' ? STATES.slice(0, 3) : [s]) c().states[x][key] = v; };
    if (props) return el('td', {}, number(`${s} ${key}`, () => c().states[s][key], upd(set), ...props));
    const i = el('input', { type:'color', ariaLabel:`${s} ${key}`, oninput:() => { upd(set)(i.value); commit(`${s} ${key}`); syncProps(); } });
    syncs.push(() => i.value = c().states[s][key]);
    return el('td', {}, i);
  };
  const looks = el('table', {}, el('tr', {}, ...['', 'Text', 'Shadow', 'Opacity %', 'Spread'].map(t => el('th', { textContent:t }))),
    ...STATES.map(s => el('tr', {}, el('th', { textContent:s }), cell(s, 'text'), cell(s, 'shadow'), cell(s, 'opacity', [0, 100]), cell(s, 'spread', [0, 5]))));

  return [
    stateProps(get),
    sec('Style', pick, ...(st.flag ? [el('div', { className:'warn', textContent:st.flag[1] })] : [])),
    sec('Text', row('Text', text), warn, row('Font', choice('Font', [1, 2, 3, 4].map(i => [i, `Button0${i}`]), () => c().font, upd(v => c().font = +v))), row('Align', align),
      showIf(el('div', { className:'warn', textContent:'With Hug the button fits the text, so alignment has no room to show.' }), () => c().align !== 'center' && c().width === null),
      row('Nudge', num('Text nudge X', 'dx', -500, 500, 'X'), num('Text nudge Y', 'dy', -500, 500, 'Y')), row('Pressed', num('Pressed offset', 'pressed_dy', -500, 500), el('span', { className:'dim', textContent:'px down' }))),
    sec('Side icon', icons, iconOpts),
    sec('Text color and shadow', el('label', { className:'row' }, el('input', { type:'checkbox', checked:true, onchange:e => link = e.target.checked }), 'Edit normal, hover and pressed together'), looks,
      el('button', { textContent:'Reset colors and shadow', onclick:() => { upd(() => c().states = clone(st.defaults.states))(); commit(); syncProps(); } })),
    sec('Export', el('button', { className:'main', textContent:'Export this button', onclick:e => exportButton(get(), e.target) })),
  ];
}
const stateProps = get => sec('Preview state', segments('Preview state', STATES.map(s => [s, s === 'mouseOver' ? 'Hover' : s[0].toUpperCase() + s.slice(1)]), () => get().state || 'normal', v => { get().state = v; if (v === 'normal') delete get().state; draw(); }));
const LOOK_NAMES = { mouseOver:'Hover', selected:'Open' };
/** What a control shows: its state, and which tab, how far, or whether it's checked. */
function controlProps(get) {
  const c = partOf(get()), tabs = c.kind === 'tabs', out = [], redraw = () => { art(get()); draw(); };
  const value = (label, min, max, off = 0) => number(label, () => (get().value || 0) + off, v => { get().value = v - off; redraw(); }, min, max);
  if (c.looks.length > 1) out.push(row('State', segments('State', c.looks.map(s => [s, LOOK_NAMES[s] ?? s[0].toUpperCase() + s.slice(1)]), () => get().look ?? 'normal', v => { if (v === 'normal') delete get().look; else get().look = v; redraw(); })));
  if (tabs) {
    const pick = value('Selected tab', 1, 20, 1); syncs.push(() => pick.max = get().text.split('\n').length);
    out.push(row('Selected', pick));
  } else if (c.kind === 'checkbox') {
    const i = el('input', { type:'checkbox', onchange:() => { get().value = +i.checked; redraw(); commit(); } }); syncs.push(() => i.checked = !!get().value);
    out.push(el('label', { className:'row' }, i, 'Checked'));
  } else if (/^(scrollbar|slider)/.test(c.kind)) out.push(row('Knob', value('Knob position', 0, 100), el('span', { className:'dim', textContent:'%' })));
  return out.length ? [sec(c.layer, ...out)] : [];
}
/** Windows, boxes, controls and text layers: the art, and the text on it. */
function textProps(get) {
  const c = () => get().cfg, free = get().type === 'text', part = free ? null : partOf(get()), tabs = part?.kind === 'tabs', out = [];
  const upd = f => v => { f(v); last[get().type] = clone(get()); art(get()); draw(); };
  const num = (label, key, min, max, short) => number(label, () => c()[key], upd(v => c()[key] = v), min, max, short);
  if (part) {
    const pick = el('button', { className:'pick', title:'Change style', onclick:() => partPicker(pick, part.kind, name => {
      const n = get(), to = partOf({ style:name });
      upd(() => {
        if (JSON.stringify(n.cfg) === JSON.stringify({ ...n.cfg, ...part.defaults })) n.cfg = { ...clone(to.defaults), ...(n.cfg.fonts && { fonts:n.cfg.fonts }) };  // untouched: take the new art's own look
        if (n.w === part.size[0] && n.h === part.size[1]) [n.w, n.h] = to.size;
        const from = [n.w, n.h];
        if (part.lock_font || to.lock_font) n.cfg.font = to.defaults.font;
        n.style = name; const [min, max] = limits(n); [n.w, n.h] = [n.w, n.h].map((v, i) => v === null ? v : Math.min(max[i], Math.max(min[i], v)));
        if (n.children) { const now = [n.w, n.h]; [n.w, n.h] = from; resize(n, ...now, true); }  // what's on it follows
      })(); commit(); refresh();
    }, part.name) }, el('img', { src:`/part/${part.name}.png`, alt:'', className:'thumb' }), part.label);
    out.push(sec('Style', pick));
    if (!part.text) return out;
  }
  const text = free || tabs ? el('textarea', { rows:tabs ? 4 : 3, className:'grow', maxLength:2000, ariaLabel:'Text' }) : el('input', { className:'grow', maxLength:200, ariaLabel:'Text' });
  text.dataset.first = 1;
  const lines = () => get().text.split('\n'), fonts = () => lines().map((_, i) => c().fonts?.[i] ?? c().font);
  const setFonts = list => { if (new Set(list).size > 1) c().fonts = list; else { c().font = list[0]; delete c().fonts; } };
  /** Tabs keep their own font while names are typed, added or removed; an added one gets Tab Regular. */
  const setTabs = value => {
    const was = lines(), had = fonts(), now = value.split('\n'), most = Math.min(was.length, now.length), more = now.length - was.length;
    let a = 0, b = 0;  // how many at the start and at the end stayed the same
    if (more) { while (a < most && was[a] === now[a]) a++; while (b < most - a && was.at(-1 - b) === now.at(-1 - b)) b++; }
    get().text = value;
    setFonts(now.map((_, i) => i >= now.length - b ? had[i - more] : i < was.length - b ? had[i] : part.defaults.font));
  };
  const fontList = el('div', {});
  if (tabs) syncs.push(() => {
    const names = lines(), list = fonts();
    if (fontList.children.length !== names.length) fontList.replaceChildren(...names.map((_, i) => row(' ', el('select', { className:'grow', onchange:e => { const all = fonts(); all[i] = +e.target.value; upd(() => setFonts(all))(); commit(); syncProps(); } }, ...FONTS.map((f, j) => el('option', { value:j + 1, textContent:f }))))));
    names.forEach((t, i) => { const [l, s] = fontList.children[i].children; l.textContent = l.title = t || `Tab ${i + 1}`; s.ariaLabel = `Font of ${l.textContent}`; s.value = list[i]; });
  });
  text.oninput = () => { upd(() => tabs ? setTabs(text.value) : get().text = text.value)(); commit('text'); syncProps(); drawLayers(); };
  syncs.push(() => { if (document.activeElement !== text) text.value = get().text; });
  const warn = el('div', { className:'warn bad' });
  syncs.push(() => { const l = shown.get(get().id); warn.textContent = !l ? '' : l.missing.length ? `The font has no ${l.missing.join(' ')}` : l.fits ? '' : "The text doesn't fit and is cut off."; });
  const color = (label, key) => { const i = el('input', { type:'color', ariaLabel:label, oninput:() => { upd(v => c()[key] = v)(i.value); commit(label); syncProps(); } }); syncs.push(() => i.value = c()[key]); return i; };
  out.push(sec(part?.kind === 'window' ? 'Title' : tabs ? 'Tabs, one per line' : 'Text', row('', text), warn,
    row(tabs ? 'All tabs' : 'Font', part?.lock_font ? el('span', { textContent:FONTS[part.defaults.font - 1] }) : choice('Font', [...(tabs ? [['', 'Mixed fonts']] : []), ...FONTS.map((f, i) => [i + 1, f])], () => c().fonts ? '' : c().font, upd(v => { if (v) { c().font = +v; delete c().fonts; } }))),
    ...(tabs ? [fontList] : []),
    row('Color', color('Text color', 'color'), ...(tabs ? [el('span', { className:'dim', textContent:'selected' }), color('Selected tab color', 'on')] : [])),
    ...(tabs ? [] : [row('Align', segments('Text alignment', ['left', 'center', 'right'].map(a => [a, 'Align ' + a, a]), () => c().align, upd(v => c().align = v)))]),
    free ? row('Line gap', num('Line gap', 'gap', 0, 100), el('span', { className:'dim', textContent:'px' })) : row('Nudge', num('Text nudge X', 'dx', -500, 500, 'X'), num('Text nudge Y', 'dy', -500, 500, 'Y'))),
  sec('Shadow', row('Color', color('Shadow color', 'shadow')), row('Opacity', num('Shadow opacity', 'opacity', 0, 100), el('span', { className:'dim', textContent:'%' })), row('Spread', num('Shadow spread', 'spread', 0, 5), el('span', { className:'dim', textContent:'px' }))));
  return out;
}
async function exportButton(n, btn) {
  btn.disabled = true;
  const note = btn.nextSibling || btn.parentNode.appendChild(el('div', { className:'dim' })); note.textContent = 'Choose a folder in the window that opened...';
  try {
    const { folder } = await post('/api/folder', { start:localStorage.folder });
    note.textContent = '';
    if (!folder) return;
    localStorage.folder = folder;
    const req = { style:n.style, cfg:n.cfg, items:[{ name:nameOf(n), text:n.text }], folder };
    let out = await post('/api/export', req);
    if (out.exists) { if (!await ask(`Already in ${folder}: ${nameOf(n)}. Overwrite?`, 'Overwrite')) return; out = await post('/api/export', { ...req, overwrite:true }); }
    note.textContent = `Exported ${out.exported[0]} to ${out.folder}`;
  } catch (e) { note.textContent = ''; toast(e.message); }
  finally { btn.disabled = false; }
}

/* ---- popups ---- */
function openPop(kind, anchor, kids) {
  const p = $('pop'), r = anchor.getBoundingClientRect();
  p.className = kind; p.replaceChildren(...kids); for (const i of p.querySelectorAll('img')) i.draggable = false; p.hidden = false; p.anchor = anchor;
  const w = p.offsetWidth, h = p.offsetHeight;
  p.style.left = Math.max(8, kind.startsWith('styles') ? r.left - w - 18 : Math.min(r.left, innerWidth - w - 8)) + 'px';
  p.style.top = Math.max(8, kind.startsWith('controls') ? r.top - h - 10 : Math.min(kind.startsWith('styles') ? r.top : r.bottom + 6, innerHeight - h - 8)) + 'px';
}
function closePop() { $('pop').hidden = true; }
/** Right-click, on the canvas (p = where) or in the layers list. */
function contextMenu(e, p) {
  const nodes = picked(), one = nodes.length === 1 ? nodes[0] : null, full = clipboard.length > 0, all = key => nodes.every(n => n[key]);
  const at = { getBoundingClientRect:() => ({ left:e.clientX, bottom:e.clientY - 6 }), contains:() => false };
  const item = (text, keys, run, on = true) => { const b = menuItem(text, run); b.append(el('span', { textContent:keys })); b.disabled = !on; return b; };
  const under = p ? [...walk()].filter(w => !w.hidden && !w.locked && hits(p, box([w.n]))).reverse() : [];
  const layers = () => openPop('menu context', at, under.map(({ n }) => {
    const b = item(nameOf(n), sel.has(n.id) ? '✓' : '', () => { hover = null; sel = new Set([n.id]); refresh(); });
    b.onpointerenter = () => { hover = n.id; draw(); }; b.onpointerleave = () => { hover = null; draw(); };
    return b;
  }));
  const here = p && item('Paste here', '', () => {
    const made = clipboard.map(n => fresh(n, 0)), into = pasteTarget(made); warm(made);
    const b = box(made); for (const n of made) shift(n, Math.round(p.x) - b.x, Math.round(p.y) - b.y);
    paste(made, into && hits(p, box([into])) ? into : null, true); clipboard = clone(made);
  }, full);
  openPop('menu context', at, !nodes.length ? [here, item('Select all', 'Ctrl+A', selectAll)] : [
    item('Copy', 'Ctrl+C', copy), ...(p ? [here] : []), item('Paste to replace', 'Ctrl+Shift+R', pasteReplace, full), el('hr'),
    ...(under.length > 1 ? [item('Select layer', '›', layers)] : []), item('Bring to front', ']', () => reorder(1, true)), item('Send to back', '[', () => reorder(-1, true)), el('hr'),
    item('Group selection', 'Ctrl+G', () => group()), ...(nodes.some(n => n.type === 'group') ? [item('Ungroup', 'Ctrl+Shift+G', ungroup)] : []),
    item(one?.layout ? 'Remove auto layout' : 'Add auto layout', 'Shift+A', autoLayout), el('hr'),
    item(all('hidden') ? 'Show' : 'Hide', 'Ctrl+Shift+H', () => toggle('hidden')), item(all('locked') ? 'Unlock' : 'Lock', 'Ctrl+Shift+L', () => toggle('locked')), el('hr'),
    item(one ? 'Export as PNG' : `Export ${nodes.length} PNGs`, '', () => exportPng(nodes))]);
}
cv.oncontextmenu = e => {
  e.preventDefault();
  if (drag || onRuler(e)) return;
  const p = toWorld(e), n = pick(p, e.ctrlKey || e.metaKey);
  if (!n) sel.clear(); else if (!sel.has(n.id)) sel = new Set([n.id]);
  refresh(); contextMenu(e, p);
};
addEventListener('pointerdown', e => { if (!$('pop').hidden && !$('pop').contains(e.target) && !$('pop').anchor.contains(e.target)) closePop(); }, true);
const menuItem = (text, run) => el('button', { textContent:text, onclick:() => { closePop(); run(); } });
function stylePicker(anchor, choose, current) {
  if (!$('pop').hidden) return closePop();
  const opt = (all, list, unit = '') => [el('option', { value:'', textContent:all }), ...list.map(v => el('option', { value:v, textContent:v + unit }))];
  const q = el('input', { type:'search', placeholder:'Search name or source', ariaLabel:'Search styles' });
  const color = el('select', { className:'grow', ariaLabel:'Color' }, ...opt('All colors', [...new Set(STYLES.map(s => s.color))]));
  const high = el('select', { className:'grow', ariaLabel:'Height' }, ...opt('All heights', [...new Set(STYLES.map(s => s.size[1]))].sort((a, b) => a - b), 'px'));
  const list = el('div', { className:'list' });
  const fill = () => {
    const t = q.value.trim().toLowerCase(), groups = {};
    for (const s of STYLES) if ((!color.value || s.color === color.value) && (!high.value || s.size[1] == high.value) && (!t || [s.label, s.name, ...s.source].some(x => x.toLowerCase().includes(t)))) (groups[s.color] ??= []).push(s);
    list.replaceChildren(...Object.entries(groups).flatMap(([c, all]) => [el('h3', { textContent:`${c} (${all.length})` }), el('div', { className:'grid' }, ...all.map(s => {
      const b = el('button', { title:[`${s.label}, ${s.size[1]}px high`, s.flag?.[1], ...s.source].filter(Boolean).join('\n'), onclick:() => { closePop(); choose(s.name); } }, el('img', { src:`/thumb/${s.name}.png`, alt:'', width:48, height:s.size[1] }), s.label);
      if (s.flag) b.append(el('span', { className:'badge' + (s.flag[0] === 'bad' ? ' junk' : ''), textContent:s.flag[0] === 'bad' ? '⚠' : 'i' }));
      b.setAttribute('aria-pressed', s.name === current); return b;
    }))]));
    if (!list.children.length) list.textContent = 'No styles match.';
  };
  q.oninput = color.onchange = high.onchange = fill; fill();
  openPop('styles', anchor, [q, el('div', { className:'seg' }, color, high), list]);
  list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block:'center' }); q.focus();
}

function partPicker(anchor, kind, choose, current) {
  if (!$('pop').hidden) return closePop();
  openPop('styles parts', anchor, [el('div', { className:'list grid' }, ...[...PARTS, ...CONTROLS].filter(p => p.kind === kind).map(p => {
    const b = el('button', { onclick:() => { closePop(); choose(p.name); } }, el('img', { src:`/part/${p.name}.png`, alt:'' }), p.label);
    b.setAttribute('aria-pressed', p.name === current); return b;
  }))]);
}

const controlButton = () => $('tools').querySelector('[data-tool=control]');
function controlMenu() {
  if (!$('pop').hidden) return closePop();
  const kinds = [...new Set(CONTROLS.map(c => c.kind))];
  openPop('controls', controlButton(), kinds.flatMap(k => [el('h3', { textContent:k + (/button$/.test(k) ? 's' : '') }), el('div', { className:'grid' }, ...CONTROLS.filter(c => c.kind === k).map(c =>
    el('button', { title:c.label, draggable:true, ondragstart:e => { draggedControl = c.name; e.dataTransfer.setData('text/plain', c.label); setTimeout(() => $('pop').classList.add('gone')); }, ondragend:() => { draggedControl = null; closePop(); }, onclick:() => { closePop(); nextControl = c.name; setTool('control'); cv.focus(); } }, el('img', { src:`/part/${c.name}.png`, alt:'' }), c.label)))]));
}

const libraryButton = () => $('tools').querySelector('[data-tool=library]');
function libraryMenu() {
  if (!$('pop').hidden) return closePop();
  const q = el('input', { type:'search', placeholder:'Search game windows', ariaLabel:'Search game windows' }), grid = el('div', { className:'grid' }), list = el('div', { className:'list' }, grid);
  const all = LIBRARY.map(w => [`${w.label} ${w.name}`.toLowerCase(), el('button', { title:w.label, onclick:() => { closePop(); addGameWindow(w.name); } }, el('img', { src:`/library/${w.name}.png`, alt:'' }), w.label)]);
  q.oninput = () => { const found = all.filter(([text]) => text.includes(q.value.trim().toLowerCase())).map(([, b]) => b); grid.replaceChildren(...found.length ? found : [el('div', { className:'dim', textContent:'No window matches.' })]); };
  q.oninput();
  openPop('controls library', libraryButton(), [q, list]); q.focus();
}
/** In the middle of the view, or next to everything else if something is already there. */
async function addGameWindow(name) {
  try {
    const got = await post('/api/library', { name });
    assets = { ...assets, ...got.assets };
    const n = fresh(got.node, 0), all = box(doc.nodes);
    await art(n.children[0]);  // no empty frame first
    const b = box([n]), x = Math.round((cv.width / 2 - pan.x) / scale - b.w / 2), y = Math.round((cv.height / 2 - pan.y) / scale - b.h / 2);
    const taken = doc.nodes.some(o => { const r = box([o]); return r && r.x < x + b.w && x < r.x + r.w && r.y < y + b.h && y < r.y + r.h; });
    shift(n, taken ? all.x + all.w + 40 : x, taken ? all.y : y);
    shut.add(n.id); setTool('select'); add([n]); cv.focus();
    if (taken) fit();
  } catch (e) { toast(e.message); }
}

/* ---- start ---- */
function refresh() {
  for (const { n } of walk()) art(n);
  drawLayers(); drawProps(); penBar(); draw();
  $('hint').hidden = doc.nodes.length > 0;
  $('undo').disabled = at === 0; $('redo').disabled = at === past.length - 1;
}
function chrome() {
  $('menu').append(icon('menu'));
  $('menu').onclick = () => $('pop').hidden ? openPop('menu', $('menu'), [menuItem('New project', newProject), ...(doc.guides.length ? [menuItem('Remove all guides', () => { doc.guides = []; guide = null; commit(); refresh(); })] : []), menuItem('Button maker (batch and presets)', () => open('/buttons')), menuItem('Keyboard shortcuts', () => openPop('menu keys', $('menu'), SHORTCUTS.map(([what, keys]) => el('div', {}, el('span', { textContent:what }), el('span', { className:'dim', textContent:keys }))))), el('hr'),
    ...(projects.length ? projects.map(p => menuItem(p, () => p !== doc.name && openProject(p))) : [el('div', { className:'dim', style:'padding:6px 10px', textContent:'No saved projects yet' })])]) : closePop();
  $('project').onblur = e => renameProject(e.target.value);
  const t = (name, title, key) => { const b = iconButton(name, `${title} (${key})`, () => name === 'image' ? $('file').click() : name === 'control' ? controlMenu() : name === 'library' ? libraryMenu() : setTool(name), 20); b.dataset.tool = name; return b; };
  $('tools').append(t('select', 'Select', 'V'), t('hand', 'Move the canvas', 'H, or hold Space'), el('hr'), t('window', 'Window', 'W'), t('button', 'Button', 'B'), t('text', 'Text', 'T'), t('box', 'Box', 'R'), t('control', 'Tabs, scrollbars, checkboxes...', 'C'), t('image', 'Image', 'Ctrl+I'), el('hr'), t('pencil', 'Pencil', 'P'), t('eraser', 'Eraser', 'E'), t('picker', 'Color picker', 'I, or Alt+click with the pencil'), el('hr'), t('library', 'Game windows', 'L'));
  const code = el('input', { ariaLabel:'Color code', maxLength:7, spellcheck:false, oninput:() => { const m = /^#?([0-9a-f]{6})$/i.exec(code.value.trim()); if (m) setPen({ color:'#' + m[1].toLowerCase() }); }, onblur:() => code.value = pen.color });
  const wide = el('input', { type:'number', ariaLabel:'Pencil size', min:1, max:32, oninput:() => { if (wide.value && wide.validity.valid) setPen({ size:+wide.value }); }, onblur:() => wide.value = pen.size });
  $('pen').append(el('input', { type:'color', ariaLabel:'Pencil color', title:'Color', oninput:e => setPen({ color:e.target.value }) }), code, el('label', {}, 'Size', wide), el('span', { className:'on dim' }),
    el('button', { textContent:'New layer', title:'The next line starts a new drawing layer', onclick:() => { sel.clear(); refresh(); cv.focus(); } }));
  const undo = iconButton('undo', 'Undo (Ctrl+Z)', () => travel(-1)), redo = iconButton('redo', 'Redo (Ctrl+Shift+Z)', () => travel(1)); undo.id = 'undo'; redo.id = 'redo';
  const grid = iconButton('grid', 'Pixel grid (from 800% zoom)', () => { showGrid = !showGrid; grid.setAttribute('aria-pressed', showGrid); draw(); }); grid.setAttribute('aria-pressed', true);
  const ruler = iconButton('ruler', 'Rulers and guides (Shift+R)\nDrag out of a ruler to make a guide', toggleRulers); ruler.id = 'rulers'; ruler.setAttribute('aria-pressed', showRulers);
  const lines = iconButton('smart', 'Smart guides (Ctrl+U)\nHold Ctrl while dragging to skip them', toggleSmart); lines.id = 'smart'; lines.setAttribute('aria-pressed', smart);
  const zoom = el('button', { id:'zoom', title:'Zoom', textContent:'100%', onclick:() => $('pop').hidden ? openPop('menu', zoom, [menuItem('Fit everything (Shift+1)', () => fit()), menuItem('Fit selection (Shift+2)', () => fit(picked(), 32)), el('hr'), ...[.5, 1, 2, 4, 8, 16, 32].map(z => menuItem(z * 100 + '%', () => zoomTo(z)))]) : closePop() });
  const actual = el('button', { id:'actual', textContent:'1:1', title:'100%: one pixel of art is one pixel on your screen (Ctrl+0)\nClick again to go back', ariaLabel:'Actual size, 100%', onclick:() => zoomTo(scale === 1 ? zoomedTo : 1) });
  const bar = el('div', { id:'zoombar' }, el('button', { textContent:'\u2212', title:'Zoom out (Ctrl+-)', ariaLabel:'Zoom out', onclick:() => zoomStep(-1) }), zoom, el('button', { textContent:'+', title:'Zoom in (Ctrl++)', ariaLabel:'Zoom in', onclick:() => zoomStep(1) }), actual);
  bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Zoom'); $('stage').append(bar);
  const out = el('button', { className:'main', textContent:'Export', title:'Export windows (Ctrl+Shift+E)', onclick:() => {
    const all = units();
    if (all.length < 2) return exportWindows(all.length ? all : undefined);
    $('pop').hidden ? openPop('menu', out, [menuItem(`All ${all.length}`, () => exportWindows(units())), el('hr'), ...all.map(n => menuItem(nameOf(n), () => exportWindows([find(n.id).n])))]) : closePop();
  } });
  $('view').append(undo, redo, el('span', { className:'grow' }), lines, ruler, grid, out);
  setTool('select');
}
function offline() {
  document.body.replaceChildren(el('div', { id:'offline' }, el('h2', { textContent:'The app is not running' }),
    el('p', { textContent:'This page only works while the app is running. Start it again and keep its black window open.' }),
    el('p', {}, 'Already started it? Open ', el('a', { href:URL_APP, textContent:URL_APP }))));
  if (location.protocol === 'file:') (async function wait() {  // jump to the app as soon as it runs
    try { await fetch(URL_APP, { mode:'no-cors' }); location.href = URL_APP; } catch { setTimeout(wait, 1500); }
  })();
}
(async () => {
  let init;
  try { init = await (await fetch('/api/init')).json(); } catch { return offline(); }
  // The asset files call the green styles "yellow". Only what's shown changes; s.name still matches the files.
  STYLES = init.styles.map(s => ({ ...s, color:s.color.replace('yellow', 'green'), label:s.name.replace('yellow', 'green') }));
  PARTS = init.parts; CONTROLS = init.controls; LIBRARY = init.library; FONTS = init.fonts; TEXT = init.text; ICON_NAMES = init.icons; projects = init.projects;
  chrome();
  let data = {}, name = projects[0];
  if (name) try { data = (await post('/api/open', { name })).doc; } catch (e) { toast(e.message); name = null; }
  load(name || freshName(), data); news();
})();
