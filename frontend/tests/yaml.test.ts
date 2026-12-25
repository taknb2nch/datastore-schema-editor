import assert from "node:assert/strict";
import test from "node:test";
import { formatYaml, readYaml, writeYaml } from "../src/yaml.ts";

const fixture = `# schema
imports: [example]
kinds:
  '20':
    pName: Article
    lName: 記事 # label
    extra: {limit: 99999999999999999999, empty: '', nil: null}
    properties:
      - {pName: Z, type: string, tags: {datastore: ',noindex'}, future: false}
      - {pName: A, type: int, tag: 'json:"a"'}
  '3': {pName: Author, properties: []}
settings: {future: {}}
unknown: [yes, "true", "0123", 1.5]
`;

for (const edited of [false, true]) {
  test(edited ? "部分編集" : "未編集", () => {
    const doc = readYaml(fixture);
    const path = ["kinds", "20", "lName"];

    if (edited) {
      doc.setIn(path, "新しい記事");
    }

    const expected = readYaml(edited ? fixture.replace("記事", "新しい記事") : fixture);
    const output = writeYaml(doc);
    const saved = readYaml(output);

    assert.deepEqual(saved.toJS({ mapAsMap: true }), expected.toJS({ mapAsMap: true }));
    assert.deepEqual([...saved.toJS({ mapAsMap: true }).get("kinds").keys()], ["20", "3"]);
    assert.match(output, /# schema/);
    assert.match(output, /# label/);
    assert.match(output, /- "yes"/);
    assert.equal(writeYaml(saved), output);
  });
}

test("重複キー、構文エラー、複数文書を拒否", () => {
  for (const input of ["kinds: {a: {}, a: {}}", "a: [", "a: 1\n---\nb: 2"]) {
    assert.throws(() => readYaml(input));
  }
});

test("BOM・CRLF、マージキーと引用キー、コメントを区別", () => {
  const result = formatYaml("\uFEFFbase: &b {a: 1, # note\r\n b: 2}\r\nchild: {<<: *b}\r\nliteral: {'<<': 1}\r\n");

  assert.doesNotMatch(result, /[\r\uFEFF]/);
  assert.match(result, /# note/);
  assert.match(result, /  <<: \*b/);
  assert.match(result, /  '<<': 1/);
});

test("YAML バージョンごとの真偽値と丸めの防止", () => {
  assert.match(formatYaml("isKey: yes"), /isKey: "yes"/);
  assert.match(formatYaml("%YAML 1.1\n---\nisKey: yes"), /isKey: yes/);
  assert.throws(() => formatYaml("x: 0.123456789123456789"), /数値/);
});
