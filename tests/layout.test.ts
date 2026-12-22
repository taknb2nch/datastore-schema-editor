import assert from "node:assert/strict";
import test from "node:test";
import { definitions, layout } from "../src/layout.ts";
import { editorState, openSchema } from "../src/model.ts";

test("saved positions take priority over earlier automatic cards", () => {
  const doc = openSchema(`
kinds:
  9: {pName: Shared, lName: 共通, properties: [{type: Meta}]}
  1: {pName: Other}
  last: {pName: Fixed}
editor:
  cards:
    last: {x: 20, y: 20, detailed: true}
`);
  const cards = definitions(doc);
  const [first, second, fixed] = layout(cards, editorState(doc).positions, 500);

  assert.deepEqual(cards.map(card => card.id), ["9", "1", "last"]);
  assert.equal(first.card.properties[0].type, "Meta");
  assert.equal(first.card.logical, "共通");
  assert.deepEqual(fixed.position, { x: 20, y: 20 });
  assert.ok(first.position.y >= fixed.position.y + fixed.height);
  assert.ok(second.position.y >= first.position.y + first.height);
});

test("wide cards wrap past overlapping saved boxes on a narrow canvas", () => {
  const doc = openSchema(`
kinds:
  first: {}
  second: {}
  a: {}
  b: {}
editor:
  cards:
    first: {detailed: true}
    a: {x: -20, y: -5}
    b: {x: 10, y: 25}
`);
  const [first, second, a, b] = layout(definitions(doc), editorState(doc).positions, 200);

  assert.deepEqual(a.position, { x: -20, y: -5 });
  assert.deepEqual(b.position, { x: 10, y: 25 });
  assert.ok(first.position.y >= b.position.y + b.height);
  assert.ok(second.position.y >= first.position.y + first.height);
});

test("compact cards reserve space for expansion without changing coordinates", () => {
  const cards = definitions(openSchema("kinds: {a: {properties: [{type: string}]}, b: {}, c: {}}"));
  const compact = layout(cards, new Map(), 980);
  const expanded = layout(cards.map(card => ({ ...card, detailed: true })), new Map(), 980);

  assert.deepEqual(compact.map(box => box.position), expanded.map(box => box.position));
  assert.ok(compact[1].position.x >= compact[0].position.x + expanded[0].width);
  assert.ok(compact[2].position.y >= compact[0].position.y + expanded[0].height);
});
