import { isAlias, isMap, isScalar, isSeq, parseDocument, visit } from "yaml";

export function readYaml(source: string) {
  const doc = parseDocument(source, { intAsBigInt: true });
  const issue = doc.errors[0] ?? doc.warnings[0];

  if (issue) {
    throw issue;
  }

  doc.setSchema(doc.directives.yaml.version, { compat: "yaml-1.1" });
  // yaml.v3 では引用した << はマージキーとして扱われない。
  doc.schema.compat = doc.schema.compat?.filter(tag => tag.tag !== "tag:yaml.org,2002:merge") ?? null;

  return doc;
}

export function writeYaml(doc: ReturnType<typeof readYaml>) {
  return doc.toString({
    collectionStyle: "block",
    indent: 2,
    lineWidth: 0,
  });
}

// オブジェクトへの変換で失われる順序とエイリアスも比較する。
function content(doc: ReturnType<typeof readYaml>) {
  const values: unknown[] = [];

  visit(doc, (_, node) => {
    if (isScalar(node)) {
      values.push("scalar", node.tag, node.anchor, node.value);

      if (typeof node.value === "number") {
        // 小数は JS への変換前の精度を失う可能性がある。
        values.push(node.source);
      }

      if (node.value === "<<") {
        values.push(node.type === "PLAIN");
      }
    } else if (isMap(node) || isSeq(node)) {
      values.push(isMap(node) ? "map" : "seq", node.tag, node.anchor, node.items.length);
    } else if (isAlias(node)) {
      values.push("alias", node.source);
    }
  });

  return values;
}

export function formatYaml(source: string) {
  const doc = readYaml(source);
  const before = content(doc);
  const output = writeYaml(doc);
  const saved = readYaml(output);
  const after = content(saved);

  if (before.length !== after.length || before.some((v, i) => !Object.is(v, after[i]))) {
    throw new Error("値・型・順序または数値の表記が変わるため中止しました。");
  }

  if (writeYaml(saved) !== output) {
    throw new Error("再保存で出力が変わるため中止しました。");
  }

  return output;
}
