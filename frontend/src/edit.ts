import { isMap, isScalar, isSeq, type Document, type YAMLMap } from "yaml";
import { entries, kinds, normalizeTags, updateSchema } from "./model.ts";
import { definitions } from "./layout.ts";
import { checkAliases, writeYaml } from "./yaml.ts";

export function newId(doc: Document, name: string) {
  const words = name.replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().match(/[a-z0-9]+/g);
  const base = words?.map((word, i) => i ? word[0].toUpperCase() + word.slice(1) : word).join("") || "kind";
  const cards = entries(doc.getIn(["editor", "cards"]), "editor.cards");
  const used = kinds(doc);
  let id = base;

  for (let i = 2; used.has(id) || cards.has(id); i++) id = base + i;

  return id;
}

function fields(node?: YAMLMap) {
  return {
    pName: String(node?.get("pName") ?? ""),
    lName: String(node?.get("lName") ?? ""),
    description: String(node?.get("description") ?? ""),
    deprecated: node?.get("deprecated") === true,
  };
}

export type Tag = { key: string; value: string; index?: number };

export function property(doc: Document, node?: YAMLMap, index?: number) {
  const copy = node?.clone() as YAMLMap | undefined;
  const invalid = copy && normalizeTags(doc, copy) !== true;
  const mapping = copy?.get("tags");
  const tags: Tag[] = [];

  if (isMap(mapping)) {
    mapping.items.forEach(({ key, value }, index) => {
      tags.push({ key: String(key), value: String(value), index });
    });
  }

  return {
    ...fields(node), index, tags, invalid,
    type: String(node?.get("type") ?? ""),
    isKey: node?.get("isKey") === true,
    isEmbedded: node?.get("isEmbedded") === true,
    required: node?.get("required") === true,
  };
}

export type Row = ReturnType<typeof property>;

export function draft(doc: Document, id?: string) {
  const kind = id === undefined ? undefined : kinds(doc).get(id);
  const list = kind?.get("properties");
  const rows = isSeq(list) ? list.items.filter(isMap).map((node, i) => property(doc, node, i)) : [];

  return { ...fields(kind), rows };
}

export function setKey(row: Row, checked: boolean, confirm: (message: string) => boolean) {
  if (checked) {
    const tag = row.tags.find(t => t.key === "datastore");

    if (tag && tag.value !== "-" && !confirm('Replace the datastore tag with "-"?')) return;

    if (tag) tag.value = "-";
    else row.tags.push({ key: "datastore", value: "-" });
  }

  row.isKey = checked;
}

type Draft = ReturnType<typeof draft>;

function validate(doc: Document, data: Draft, id?: string) {
  if (!data.pName.trim()) throw Error("Physical Name is required.");

  if (definitions(doc).some(d => d.id !== id && d.physical === data.pName)) {
    throw Error("Physical Name is already in use.");
  }

  const names = new Set<string>();
  let key = false;

  for (const [i, row] of data.rows.entries()) {
    const at = "Row " + (i + 1) + " — ";

    if (!row.isEmbedded && !row.pName.trim()) throw Error(at + "Physical Name is required unless embedded.");
    if (names.has(row.pName)) throw Error(at + "Duplicate Physical Name.");
    if (!row.type.trim()) throw Error(at + "Type is required.");
    if (!row.invalid && new Set(row.tags.map(t => t.key)).size !== row.tags.length) throw Error(at + "Duplicate tag name.");
    if (row.isKey && key) throw Error(at + "Only one Key is allowed.");

    if (!row.invalid && row.isKey && !row.tags.some(t => t.key === "datastore" && t.value === "-")) {
      throw Error(at + 'Key requires datastore tag "-".');
    }

    names.add(row.pName);
    key ||= row.isKey;
  }
}

// Patch only changed fields. Empty controls also represent absent or null YAML values.
function patch(doc: Document, node: YAMLMap, values: Record<string, string | boolean>) {
  for (const [key, value] of Object.entries(values)) {
    const old = node.get(key, true);
    const current = typeof value === "boolean" ? node.get(key) === true : String(node.get(key) ?? "");

    if (current === value) continue;

    if (old !== undefined && !isScalar(old)) throw Error("Unsupported YAML value for " + key);

    if (isScalar(old)) old.value = value;
    else node.add(doc.createPair(key, value));
  }
}

function patchTags(doc: Document, node: YAMLMap, tags: Tag[]) {
  const before = property(doc, node).tags;

  if (tags.length === before.length && tags.every((t, i) =>
    t.key === before[i].key && t.value === before[i].value)) return;

  normalizeTags(doc, node);

  if (!isMap(node.get("tags"))) node.set(doc.createNode("tags"), doc.createNode({}));

  const map = node.get("tags");

  if (!isMap(map)) throw Error("Invalid tags.");

  map.items = tags.map(({ key, value, index }) => {
    const pair = index === undefined ? doc.createPair(key, value) : map.items[index];

    if (!isScalar(pair.key) || !isScalar(pair.value)) throw Error("Invalid tag.");

    // A plain << key is a merge instruction for yaml.v3.
    if (key === "<<" && (index === undefined || pair.key.value !== key)) pair.key.type = "QUOTE_DOUBLE";

    pair.key.value = key;
    pair.value.value = value;

    return pair;
  });
}

export function commitKind(source: Document, data: Draft, id?: string) {
  if (id !== undefined && JSON.stringify(data) === JSON.stringify(draft(source, id))) return source;

  validate(source, data, id);

  const { rows, ...values } = data;
  const target = id ?? newId(source, data.pName);
  const doc = id === undefined
    ? updateSchema(source, { type: "add", id: target, pName: data.pName })
    : source.clone();
  const kind = kinds(doc).get(target)!;
  patch(doc, kind, values);

  if (rows.length && !isSeq(kind.get("properties"))) kind.set(doc.createNode("properties"), doc.createNode([]));

  const list = kind.get("properties");

  if (isSeq(list)) {
    list.items = rows.map(({ index, tags, invalid, ...values }) => {
      const node = index === undefined ? doc.createNode({}) : list.items[index];

      if (!isMap(node)) throw Error("Invalid property.");

      const { description, deprecated, ...basic } = values;
      patch(doc, node, basic);

      if (invalid) {
        const before = property(doc, node);

        if (JSON.stringify(before.tags) !== JSON.stringify(tags)) throw Error("Cannot replace unsupported YAML tags.");
      } else {
        patchTags(doc, node, tags);
      }

      patch(doc, node, { description, deprecated });

      return node;
    });
  }

  checkAliases(doc);

  return id !== undefined && writeYaml(doc) === writeYaml(source) ? source : doc;
}

export function references(doc: Document, id: string) {
  const cards = definitions(doc);
  const name = cards.find(card => card.id === id)!.physical;
  const found: string[] = [];

  function matches(text: string, target: string) {
    return target && (text === target || text.split(/[^\p{L}\p{N}_]+/u).includes(target));
  }

  for (const card of cards) {
    card.properties.forEach((p, i) => {
      if (matches(p.type, name)) found.push(card.physical + "." + (p.physical || "row " + (i + 1)));
    });
  }

  function scan(node: unknown, path: string) {
    if (isMap(node)) {
      for (const pair of node.items) {
        const key = String(pair.key);
        const internal = matches(key, id);

        if (internal || matches(key, name)) found.push(path + " (mapping key)");

        scan(pair.value, path + "." + (internal ? "*" : key));
      }
    } else if (isSeq(node)) {
      node.items.forEach((item, i) => scan(item, path + "[" + i + "]"));
    } else if (isScalar(node) && (matches(String(node), name) || matches(String(node), id))) {
      found.push(path);
    }
  }

  scan(doc.get("settings"), "settings");

  return found;
}
