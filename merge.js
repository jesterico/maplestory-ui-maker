'use strict';
/* What happens when a project changed in two places at once: here, and by Claude (see connector.py) or in another tab. A document is [nodes, guides]. */
const alike = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const isMap = o => o !== null && typeof o === 'object' && !Array.isArray(o);
function mergeValue(b, m, t) {
  if (alike(m, b)) return t;
  if (alike(t, b) || !isMap(m) || !isMap(t)) return m;  // both changed it: mine comes last, so it wins
  const out = {};
  for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) { const v = mergeValue(isMap(b) ? b[k] : undefined, m[k], t[k]); if (v !== undefined) out[k] = v; }
  return out;
}
/** Per id: its fields, what it lies in, and the order of its children. '' is the canvas itself. */
function flatten(nodes) {
  const all = new Map([['', { up:null, kids:nodes.map(n => n.id) }]]);
  const each = (list, up) => { for (const n of list) { all.set(n.id, { fields:n.children ? { ...n, children:0 } : n, up, kids:n.children?.map(k => k.id) }); if (n.children) each(n.children, n.id); } };
  each(nodes, '');
  return all;
}
/** first, with what only second has put after the same neighbor as there. */
function weave(first, second) {
  const out = [...first], has = new Set(first);
  let after = -1;
  for (const id of second) if (has.has(id)) after = out.indexOf(id); else { out.splice(++after, 0, id); has.add(id); }
  return out;
}
/** What I changed since base, applied to theirs. */
function merge([baseNodes, baseGuides], [myNodes, myGuides], [theirNodes, theirGuides]) {
  const B = flatten(baseNodes), M = flatten(myNodes), T = flatten(theirNodes), up = new Map(), fields = new Map();
  for (const id of new Set([...T.keys(), ...M.keys()])) {
    const b = B.get(id), m = M.get(id), t = T.get(id);
    if (id === '' || (b && !(m && t))) continue;  // one of us deleted it
    fields.set(id, m && t ? mergeValue(b?.fields, m.fields, t.fields) : (m ?? t).fields);
    up.set(id, m && (!t || !b || m.up !== b.up) ? m.up : t.up);
  }
  for (const id of up.keys()) {  // what it lay in is gone, or we put two groups into each other: onto the canvas
    const seen = new Set([id]);
    for (let p = up.get(id); p !== ''; p = up.get(p)) if (seen.has(p) || !fields.has(p) || fields.get(p).children === undefined) { up.set(id, ''); break; } else seen.add(p);
  }
  const lists = new Map(['', ...up.keys()].map(id => [id, []]));
  for (const p of lists.keys()) {
    const [b, m, t] = [B, M, T].map(x => x.get(p)?.kids ?? []), inB = new Set(b), inM = new Set(m), here = id => up.get(id) === p;
    const moved = !alike(m.filter(id => inB.has(id)), b.filter(id => inM.has(id)));  // I changed the order
    lists.set(p, moved ? weave(m.filter(here), t.filter(here)) : weave(t.filter(here), m.filter(here)));
  }
  const placed = new Set([...lists.values()].flat());
  for (const id of up.keys()) if (!placed.has(id)) lists.get(up.get(id)).push(id);
  const build = p => lists.get(p).map(id => { const f = fields.get(id); return f.children === undefined ? f : { ...f, children:build(id) }; });
  const key = g => JSON.stringify(g), [bg, mg] = [baseGuides, myGuides].map(l => new Set(l.map(key)));
  const guides = theirGuides.filter(g => mg.has(key(g)) || !bg.has(key(g))), have = new Set(guides.map(key));
  return structuredClone([build(''), [...guides, ...myGuides.filter(g => !bg.has(key(g)) && !have.has(key(g)))]]);
}
if (typeof module !== 'undefined') module.exports = { merge };
