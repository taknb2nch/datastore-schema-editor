import assert from "node:assert/strict";
import test from "node:test";
import { commitKind, draft, newId, property, references, setKey } from "../src/edit.ts";
import { kinds, openSchema, saveSchema } from "../src/model.ts";

const source = `imports: [time]
kinds:
  httpServerId:
    pName: Original # keep
    lName: null
    extra: true
    properties:
      - pName: Created
        type: time.Time
        tag: 'json:"" datastore:",noindex"'
        future: [null, ''] # row
      - {type: Base, isEmbedded: true}
  other:
    pName: Other
    properties: [{pName: Many, type: "[]*model.Original"}]
settings: {model: {accessors: [{kind: httpServerId}]}}
editor: {cards: {httpServerId2: {}, httpServerId: {detailed: true}}}
`;

test("identifier, references and lossless row edits", () => {
  const doc = openSchema(source);
  const id = "httpServerId";
  const data = draft(doc, id);

  assert.equal(commitKind(doc, data, id), doc);
  assert.equal(newId(doc, "HTTPServerID"), "httpServerId3");
  assert.equal(newId(doc, "URL"), "url");
  assert.deepEqual(references(doc, id), ["Other.Many", "settings.model.accessors[0].kind"]);
  data.pName = "Changed";
  const row = data.rows[0];

  setKey(row, true, () => false);
  assert.equal(row.isKey, false);
  assert.equal(row.tags[1].value, ",noindex");
  setKey(row, true, () => true);
  data.rows.reverse();
  row.description = "first\nsecond";

  const next = commitKind(doc, data, id);
  const saved = saveSchema(next).output;
  const restored = openSchema(saved);

  assert.equal(saveSchema(restored).output, saved);
  assert.match(saved, /# keep/);
  assert.match(saved, /# row/);
  assert.deepEqual([...kinds(restored).keys()], [id, "other"]);
  assert.equal(draft(doc, id).pName, "Original");
  const expected = doc.toJS();
  const kind = expected.kinds[id];
  kind.pName = "Changed";
  kind.properties.reverse();
  delete kind.properties[1].tag;
  Object.assign(kind.properties[1], { tags: { json: "", datastore: "-" }, description: row.description, isKey: true });
  assert.deepEqual(restored.toJS(), expected);
});

test("required fields, duplicate names, tags and key constraints", () => {
  const doc = openSchema(source);
  const id = "httpServerId";
  const data = draft(doc, id);
  const save = () => commitKind(doc, data, id);
  const [a, b] = data.rows;

  data.pName = "Other";
  assert.throws(save, /already/);
  data.pName = "OK";
  a.pName = "";
  assert.throws(save, /required/);
  a.isEmbedded = true;
  assert.throws(save, /Duplicate/);
  a.pName = "A";
  b.type = "";
  assert.throws(save, /Type/);
  b.type = "*T";
  a.isKey = true;
  assert.throws(save, /datastore/);
  setKey(a, true, () => true);
  b.isKey = true;
  assert.throws(save, /one Key/);
  b.isKey = false;
  b.tags = [{ key: "a", value: "" }, { key: "a", value: "x" }];
  assert.throws(save, /Duplicate tag/);
});

test("create properties and tags on an empty kind, preserve a no-op tag edit", () => {
  const doc = openSchema("kinds: {item: {pName: Item}}");
  const data = draft(doc, "item");
  const row = property(doc);
  row.pName = "ID";
  row.type = "int64";
  setKey(row, true, () => true);
  data.rows.push(row);

  const next = commitKind(doc, data, "item");
  const restored = openSchema(saveSchema(next).output);
  const edit = draft(restored, "item");
  edit.rows[0].tags = [{ key: "datastore", value: "-" }];

  assert.equal(commitKind(restored, edit, "item"), restored);
});

test("quote arbitrary tag keys for yaml.v3", () => {
  const doc = openSchema();
  const data = draft(doc);
  data.pName = "Item";
  data.rows.push({ ...property(doc), pName: "Text", type: "string", tags: [{ key: "<<", value: "" }] });

  const saved = saveSchema(commitKind(doc, data)).output;

  assert.match(saved, /"<<": ""/);
  assert.equal(saveSchema(openSchema(saved)).output, saved);
});

test("reject non-map rows at load and preserve ambiguous tags during unrelated edits", () => {
  assert.throws(() => openSchema("kinds: {a: {properties: [null, {pName: A, type: string}]}}"), /properties/);

  const doc = openSchema(`kinds:
  legacy:
    pName: Old
    properties:
      - {pName: A, type: string, tag: 'json:"first"', tags: {json: second}}
settings: {custom: {legacy: true}}
`);
  const data = draft(doc, "legacy");

  assert.equal(data.rows[0].invalid, true);
  assert.equal(commitKind(doc, data, "legacy"), doc);
  assert.deepEqual(references(doc, "legacy"), ["settings.custom (mapping key)"]);
  assert.equal(newId(doc, "日本語"), "kind");
  data.description = "Changed";
  const saved = saveSchema(commitKind(doc, data, "legacy"));
  assert.equal(saved.warnings.length, 1);
  assert.deepEqual(openSchema(saved.output).toJS().kinds.legacy.properties, doc.toJS().kinds.legacy.properties);
});
