import { parseDocument } from "yaml";

export function readYaml(source: string) {
  const doc = parseDocument(source, { intAsBigInt: true });
  const issue = doc.errors[0] ?? doc.warnings[0];

  if (issue) {
    throw issue;
  }

  doc.setSchema(doc.directives.yaml.version, { compat: "yaml-1.1" });

  return doc;
}

export function writeYaml(doc: ReturnType<typeof readYaml>) {
  return doc.toString({
    collectionStyle: "block",
    indent: 2,
    lineWidth: 0,
  });
}
