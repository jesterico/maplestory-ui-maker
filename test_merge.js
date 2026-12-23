// node test_merge.js: editing together, see merge.js
const assert = require('assert'), { merge } = require('./merge.js');
const L = (id, x = 0) => ({ id, type:'box', x }), G = (id, ...children) => ({ id, type:'group', children }), copy = structuredClone;
const ids = l => l.map(n => n.children ? `${n.id}(${ids(n.children)})` : n.id).join(' ');
const m = (b, a, t) => merge([b, []], [a, []], [t, []])[0];
const base = [L('a'), L('b'), G('g', L('c'), L('d'))];
assert.deepEqual(m(base, [{ ...L('a'), x:5 }, ...base.slice(1)], [{ ...L('a'), y:7 }, ...base.slice(1)])[0], { id:'a', type:'box', x:5, y:7 });  // different fields: both
assert.equal(m(base, [L('a', 5), ...base.slice(1)], [L('a', 9), ...base.slice(1)])[0].x, 5);                          // same field: mine is last
assert.equal(ids(m(base, [L('b'), L('a'), base[2]], [...base, L('n')])), 'b a g(c d) n');                              // order here, new layer there
assert.equal(ids(m(base, base.slice(1), [L('a', 9), ...base.slice(1)])), 'b g(c d)');                                  // deleted wins over changed
assert.equal(ids(m(base, [L('b'), G('g', L('c'), L('a'), L('d'))], [L('a', 3), L('b'), G('g', L('c'))])), 'b g(c a)'); // moved into a group that lost a layer
assert.equal(ids(m(base, [L('b'), G('g', L('a'), L('c'), L('d'))], [L('a'), L('b')])), 'a b');                         // moved into a group deleted there
assert.deepEqual(merge([[], [{ axis:'x', at:1 }]], [[], [{ axis:'x', at:2 }]], [[], [{ axis:'x', at:1 }, { axis:'y', at:3 }]])[1], [{ axis:'y', at:3 }, { axis:'x', at:2 }]);

// Many random edits by three people through one server that only takes saves on top of the newest version.
let seed = 1; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
const all = (l, out = []) => { for (const n of l) { out.push([n, l]); if (n.children) all(n.children, out); } return out; };
let next = 0;
function edit(nodes) {
  const list = all(nodes), [n, from] = list.length ? list[rnd(list.length)] : [], k = rnd(9);
  if (!n || k < 2) return void nodes.splice(rnd(nodes.length + 1), 0, k ? G('n' + next++) : L('n' + next++));
  if (k === 2 && list.length > 6) return void from.splice(from.indexOf(n), 1);
  if (k < 6) return void (n[k & 1 ? 'x' : 'y'] = rnd(99));
  from.splice(from.indexOf(n), 1);                                                                                    // move it, also into groups
  const homes = [nodes, ...all(nodes).filter(([o]) => o.children && !(n.children && all([n]).some(([i]) => i === o))).map(([o]) => o.children)], to = homes[rnd(homes.length)];
  to.splice(rnd(to.length + 1), 0, n);
}
for (let round = 0; round < 1500; round++) {
  let server = { rev:0, doc:[[L('s'), G('t', L('u'))], []] };
  const people = [0, 1, 2].map(() => ({ rev:0, shared:copy(server.doc), doc:copy(server.doc) }));
  const sync = p => { if (p.rev !== server.rev) { p.doc = merge(p.shared, p.doc, server.doc); p.shared = copy(server.doc); p.rev = server.rev; } };
  for (let i = 0; i < 25; i++) {
    const p = people[rnd(3)];
    edit(p.doc[0]);
    if (rnd(2)) { sync(p); server = { rev:server.rev + 1, doc:copy(p.doc) }; p.rev = server.rev; p.shared = copy(p.doc); }
    const seen = all(p.doc[0]).map(([n]) => n.id); assert.equal(new Set(seen).size, seen.length, 'a layer twice');
  }
  for (const p of people) { sync(p); server = { rev:server.rev + 1, doc:copy(p.doc) }; p.rev = server.rev; p.shared = copy(p.doc); }
  for (const p of people) { sync(p); assert.deepEqual(p.doc, server.doc); }                                           // everyone ends up with the same
  // Undo right away gives back exactly what was there; after someone else's edit to another layer it keeps that edit.
  const before = copy(server.doc), after = copy(before); edit(after[0]);
  assert.deepEqual(merge(after, before, after), before, 'undo');
  const other = copy(after); other[0].push(L('friend', 1));
  assert(all(merge(after, before, other)[0]).some(([n]) => n.id === 'friend'), 'undo took a friend\'s layer');
}
console.log('ok: merging');
