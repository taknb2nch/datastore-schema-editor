import assert from "node:assert/strict";
import test from "node:test";
import { canvasSnapshot, editorState, kinds, openSchema, saveSchema, updateSchema } from "../src/model.ts";

const fixture = `# example
imports: [time]
kinds:
  '20':
    pName: Example
    lName: 例 # label
    properties:
      - {pName: Z, type: '[]*model.Custom', tag: 'json:"" datastore:",omitempty,noindex" x:"a:b"'}
      - {isEmbedded: true, type: time.Time, extra: [null, '', 12345678901234567890]}
      - {pName: A, type: string, tags: {datastore: '-', future: 'true'}}
  '3': {pName: Shared, description: null}
settings: {model: {future: true}}
other: {unknown: []}
editor: {future: 3, cards: {'20': {color: blue}}}
`;

for (const edit of [false, true]) {
  test(edit ? "部分編集と再保存" : "未編集と再保存", () => {
    const doc = openSchema(fixture);
    const expected = openSchema(fixture.replace(`tag: 'json:"" datastore:",omitempty,noindex" x:"a:b"'`,
      "tags: {json: '', datastore: ',omitempty,noindex', x: 'a:b'}"));

    if (edit) {
      doc.setIn(["kinds", "20", "lName"], "変更");
      expected.setIn(["kinds", "20", "lName"], "変更");
    }

    const result = saveSchema(doc);
    const restored = openSchema(result.output);

    assert.deepEqual(result.warnings, []);
    assert.deepEqual(restored.toJS({ mapAsMap: true }), expected.toJS({ mapAsMap: true }));
    assert.deepEqual([...kinds(restored).keys()], ["20", "3"]);
    assert.match(result.output, /# label/);
    assert.deepEqual(saveSchema(restored), result);
    assert.ok(doc.hasIn(["kinds", "20", "properties", 0, "tag"]));
  });
}

test("新規・追加・配置・改名・削除で定義とカード設定を同期", () => {
  const fresh = openSchema();
  const added = updateSchema(fresh, { type: "add", id: "a", pName: "Example" });

  assert.equal(kinds(fresh).size, 0);
  assert.deepEqual([...kinds(openSchema(saveSchema(added).output)).keys()], ["a"]);

  const original = openSchema(fixture);
  const values = new Map([["20", { position: { x: 0, y: -2.5 }, detailed: true }]]);
  const moved = updateSchema(original, { type: "cards", values });
  const viewport = { x: -10, y: 0, zoom: 1.25 };
  const viewed = updateSchema(moved, { type: "viewport", value: viewport });

  assert.throws(() => updateSchema(viewed, { type: "rename", id: "20", name: "3" }));
  assert.equal(editorState(original).positions.size, 0);

  const renamed = updateSchema(viewed, { type: "rename", id: "20", name: "new" });
  const saved = saveSchema(renamed);
  const restored = openSchema(saved.output);
  const state = editorState(restored);

  assert.deepEqual([...kinds(restored).keys()], ["new", "3"]);
  assert.deepEqual(state.viewport, viewport);
  assert.deepEqual([...state.positions], [["new", { x: 0, y: -2.5 }]]);
  assert.deepEqual([...state.details], [["new", true]]);
  assert.equal(restored.getIn(["editor", "cards", "new", "color"]), "blue");
  assert.deepEqual(saveSchema(restored), saved);

  const removed = updateSchema(restored, { type: "delete", id: "new" });

  assert.equal(removed.hasIn(["editor", "cards", "new"]), false);
  assert.deepEqual([...kinds(removed).keys()], ["3"]);
  assert.equal(removed.getIn(["editor", "future"]), 3n);
});

test("重複・併用・解析不能なタグは場所を通知し、情報を残す", () => {
  for (const fields of [
    'tag: \'x:"a" x:"b"\'',
    'tag: \'x:"a"\', tags: {y: b}',
    'tag: \'x:"a b"\'',
    "tag: broken",
    "tags: {x: a, x: b}",
    "tags: {x: null}",
  ]) {
    const doc = openSchema(`kinds: {a: {properties: [{${fields}}]}}`);
    const saved = saveSchema(doc);

    assert.match(saved.warnings[0], /kinds.a.properties\[0\]/);
    assert.equal(saved.output, doc.toString({ collectionStyle: "block" }));
    assert.deepEqual(saveSchema(openSchema(saved.output)), saved);
  }
});

test("不正な定義・表示設定の読み込みと精度を失う保存を拒否", () => {
  for (const source of ["[]", "kinds: []", "kinds: {a: {}, a: {}}", "kinds: {a: {properties: [1]}}",
    "kinds: {}\neditor: {viewport: {zoom: 0}}", "kinds: {}\neditor: {cards: {a: {x: 1}}}"]) {
    assert.throws(() => openSchema(source));
  }

  assert.throws(() => saveSchema(openSchema("kinds: {}\nx: 0.123456789123456789")), /数値/);
});

test("未知項目の参照を保持し、削除で参照先が失われる保存を拒否", () => {
  const doc = openSchema("kinds: {a: {pName: &name Example}}\nextra: *name");
  const saved = saveSchema(doc);

  assert.match(saved.output, /extra: \*name/);
  assert.throws(() => updateSchema(doc, { type: "delete", id: "a" }), /エイリアス/);
});

test("数値の識別名を文字列の識別名と照合し、カードを重複させない", () => {
  const doc = openSchema("kinds: {20: {pName: Example}}\neditor: {cards: {20: {detailed: false}}}");
  const changed = updateSchema(doc, { type: "cards", values: new Map([["20", { detailed: true }]]) });

  assert.equal(editorState(openSchema(saveSchema(changed).output)).details.get("20"), true);
  assert.throws(() => openSchema("kinds: {20: {}, '20': {}}"));
  assert.throws(() => updateSchema(doc, { type: "rename", id: "20", name: "" }));

  const renamed = updateSchema(changed, { type: "rename", id: "20", name: "21" });

  assert.equal(editorState(openSchema(saveSchema(renamed).output)).details.get("21"), true);
});

test("引用・ブロック文字列と表示設定のコメントを保持", () => {
  const doc = openSchema(`kinds:
  a:
    pName: !!str 0123
    description: |
      note
    properties:
      - tag: 'a:"yes" b:"0123" c:"1.0" d:"2024-01-01" datastore:"-"'
editor:
  cards:
    a:
      detailed: false # mode
`);
  const changed = updateSchema(doc, { type: "cards", values: new Map([["a", { detailed: true }]]) });
  const saved = saveSchema(changed);

  assert.match(saved.output, /# mode/);
  assert.deepEqual(openSchema(saved.output).toJS().kinds.a.properties[0].tags,
    { a: "yes", b: "0123", c: "1.0", d: "2024-01-01", datastore: "-" });
  assert.deepEqual(saveSchema(openSchema(saved.output)), saved);
});

test("empty canvas keeps orphan settings and records fractional viewport changes", () => {
  const empty = openSchema();
  const initial = { x: 0, y: 0, zoom: 1 };
  const viewport = { x: -11.25, y: 2.75, zoom: 0.375 };

  assert.equal(canvasSnapshot(empty, new Map(), initial, false).getIn(["editor", "sidebarCollapsed"]), false);
  assert.deepEqual(editorState(canvasSnapshot(empty, new Map(), viewport, false)).viewport, viewport);

  const doc = openSchema("kinds: {}\neditor: {cards: {orphan: {x: 2, y: 3, future: true}}}");
  const saved = saveSchema(canvasSnapshot(doc, new Map(), initial, false));
  const restored = openSchema(saved.output);

  assert.equal(restored.getIn(["editor", "cards", "orphan", "future"]), true);
  assert.equal(saveSchema(canvasSnapshot(restored, new Map(), initial, false)).output, saved.output);
});

test("既存 YAML の store.interfaceFileName を補完・上書きしない", () => {
  const cases = [
    {}, { settings: {} }, { settings: { model: {} } },
    { settings: { store: { type: "concrete" } } },
    ...["custom.go", "", null].map(interfaceFileName => ({ settings: { store: { interfaceFileName } } })),
  ];

  for (const fields of cases) {
    const doc = openSchema(JSON.stringify({ kinds: {}, ...fields }));
    const edited = updateSchema(doc, { type: "add", id: "item", pName: "Item" });

    for (const current of [doc, edited]) {
      const saved = saveSchema(current);
      const restored = openSchema(saved.output);
      const { kinds: definitions, ...other } = restored.toJS();

      assert.deepEqual(other, fields);
      assert.deepEqual(saveSchema(restored), saved);
    }
  }
});

test("sidebar state defaults to expanded and survives edits and repeated saves", () => {
  const doc = openSchema(fixture);
  const state = editorState(doc);

  assert.equal(state.sidebarCollapsed, false);

  for (const value of ["'false'", "null", "~", "0", "yes", "{}"]) {
    assert.throws(() => openSchema("kinds: {}\neditor: {sidebarCollapsed: " + value + "}"), /sidebarCollapsed/);
  }

  const annotated = openSchema("kinds: {}\neditor:\n  sidebarCollapsed: true # panel\n  future: []");
  const savedPanel = saveSchema(canvasSnapshot(annotated, new Map(), state.viewport, true));

  assert.match(savedPanel.output, /# panel/);
  assert.deepEqual(saveSchema(openSchema(savedPanel.output)), savedPanel);

  for (const collapsed of [true, false]) {
    const snapshot = canvasSnapshot(doc, state.positions, state.viewport, collapsed);
    const saved = saveSchema(snapshot);
    const restored = openSchema(saved.output);
    const edited = updateSchema(restored, { type: "add", id: "new", pName: "New" });

    assert.equal(editorState(edited).sidebarCollapsed, collapsed);
    assert.equal(edited.getIn(["editor", "future"]), 3n);
    assert.deepEqual(saveSchema(canvasSnapshot(restored, state.positions, state.viewport, collapsed)), saved);
  }

  assert.equal(doc.hasIn(["editor", "sidebarCollapsed"]), false);
});
