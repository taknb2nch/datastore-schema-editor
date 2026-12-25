import { type Document, isMap, isScalar, isSeq, type YAMLMap } from "yaml";
import { checkAliases, checkedYaml, readYaml } from "./yaml.ts";

type Schema = Document;
type Point = { x: number; y: number };
type Viewport = Point & { zoom: number };

const initial = `imports: []
kinds: {}
settings:
  model:
    fileName: model.gen.go
  store:
    fileName: store.gen.go
    interfaceFileName: store_interface.gen.go
    type: concrete
  query:
    fileName: query.gen.go
`;

// yaml.v3 は文字列キーの復号にスカラーの原文を使う。数値を再解釈しない。
function identifier(key: unknown) {
  if (!isScalar(key) || key.value == null) return;

  return typeof key.value === "string" ? key.value : key.source;
}

export function entries(node: unknown, path: string) {
  const entries = new Map<string, YAMLMap>();

  if (node === undefined) return entries;

  if (!isMap(node)) throw new Error(path + " はマッピングで指定してください。");

  for (const { key, value } of node.items) {
    const id = identifier(key);

    if (id === undefined || entries.has(id) || !isMap(value)) {
      throw new Error(path + " の識別名または定義が不正です。");
    }

    entries.set(id, value);
  }

  return entries;
}

export function kinds(doc: Schema) {
  return entries(doc.get("kinds"), "kinds");
}

function coordinate(value: unknown, path: string) {
  const n = typeof value === "bigint" ? Number(value) : value;

  if (typeof n !== "number" || !Number.isFinite(n) || (typeof value === "bigint" && !Number.isSafeInteger(n))) {
    throw new Error(path + " must be a finite, supported number.");
  }

  return n;
}

export function editorState(doc: Schema) {
  const editor = doc.get("editor");
  const view = doc.getIn(["editor", "viewport"]);

  if ((editor !== undefined && !isMap(editor)) || (view !== undefined && !isMap(view))) {
    throw new Error("editor and viewport must be mappings.");
  }

  const sidebarCollapsed = editor?.has("sidebarCollapsed") ? editor.get("sidebarCollapsed") : false;

  if (typeof sidebarCollapsed !== "boolean") throw new Error("editor.sidebarCollapsed must be true or false.");

  const viewport = { x: 0, y: 0, zoom: 1 };

  for (const key of ["x", "y", "zoom"] as const) {
    if (view?.has(key)) viewport[key] = coordinate(view.get(key), "viewport." + key);
  }

  if (viewport.zoom <= 0) throw new Error("Zoom must be positive.");

  const positions = new Map<string, Point>();
  const details = new Map<string, boolean>();

  for (const [id, card] of entries(editor?.get("cards"), "editor.cards")) {
    if (card.has("x") || card.has("y")) {
      positions.set(id, {
        x: coordinate(card.get("x"), id + ".x"),
        y: coordinate(card.get("y"), id + ".y"),
      });
    }

    if (card.has("detailed")) {
      const detailed = card.get("detailed");

      if (typeof detailed !== "boolean") throw new Error(id + ".detailed must be true or false.");

      details.set(id, detailed);
    }
  }

  return { positions, details, viewport, sidebarCollapsed };
}

export function openSchema(source = initial): Schema {
  const doc = readYaml(source);

  if (!isMap(doc.contents) || !doc.has("kinds")) throw new Error("kinds がありません。");

  for (const [id, kind] of kinds(doc)) {
    const properties = kind.get("properties");

    if (properties != null && (!isSeq(properties) || !properties.items.every(item => isMap(item)))) {
      throw new Error(id + ".properties が不正です。");
    }
  }

  editorState(doc);

  return doc;
}

type Update =
  | { type: "viewport"; value: Viewport; sidebarCollapsed?: boolean }
  | { type: "cards"; values: ReadonlyMap<string, { position?: Point; detailed?: boolean }> }
  | { type: "rename"; id: string; name: string }
  | { type: "delete"; id: string }
  | { type: "add"; id: string; pName: string };

export function updateSchema(source: Schema, change: Update) {
  const doc = source.clone();
  const definitions = kinds(doc);

  const cards = entries(doc.getIn(["editor", "cards"]), "editor.cards");

  function put(path: string[], key: string, value: unknown) {
    let parent: unknown = doc.contents;

    for (const segment of path) {
      if (!isMap(parent)) throw new Error("不正なパス " + path.join("."));

      if (parent === doc.getIn(["editor", "cards"]) && cards.has(segment)) {
        parent = cards.get(segment);

        continue;
      }

      if (!parent.has(segment)) parent.add(doc.createPair(segment, {}));

      parent = parent.get(segment, true);
    }

    if (!isMap(parent)) throw new Error("不正なパス " + path.join("."));

    if (parent.has(key)) {
      const old = parent.get(key, true);
      const replacement = doc.createNode(value);

      if (isScalar(old)) {
        replacement.comment = old.comment;
        replacement.commentBefore = old.commentBefore;
      }

      parent.set(key, replacement);
    } else {
      parent.add(doc.createPair(key, value));
    }
  }

  function setNumbers(path: string[], values: Point | Viewport) {
    for (const [key, value] of Object.entries(values)) {
      // 数値の型と原表記を構文解析時と揃えて保存前比較に使う。
      const node = readYaml(String(coordinate(value, key))).contents;
      put(path, key, node);
    }
  }

  if (change.type === "viewport") {
    setNumbers(["editor", "viewport"], change.value);

    if (change.sidebarCollapsed !== undefined) put(["editor"], "sidebarCollapsed", change.sidebarCollapsed);
  } else if (change.type === "cards") {
    for (const [id, card] of change.values) {
      if (!definitions.has(id)) throw new Error("未登録の識別名 " + id);

      const path = ["editor", "cards", id];

      if (card.position) setNumbers(path, card.position);

      if (card.detailed !== undefined) put(path, "detailed", card.detailed);
    }
  } else {
    const { id } = change;
    const maps = [doc.get("kinds"), doc.getIn(["editor", "cards"])].filter(isMap);
    const target = change.type === "rename" ? change.name : id;

    if (change.type === "rename" && id === target && definitions.has(id)) return source;

    if (change.type !== "delete" && (!target || definitions.has(target) || cards.has(target))) {
      throw new Error("空または重複した識別名 " + target);
    }

    if (change.type === "add") {
      put(["kinds"], id, { pName: change.pName });
    } else {
      if (!definitions.has(id)) throw new Error("未登録の識別名 " + id);

      for (const map of maps) {
        const pair = map.items.find(item => identifier(item.key) === id);

        if (!pair || !isScalar(pair.key)) continue;

        if (change.type === "delete") {
          map.items.splice(map.items.indexOf(pair), 1);
        } else {
          if (pair.key.anchor) throw new Error("アンカー付きの識別名は変更できません。");

          const key = doc.createNode(change.name);
          key.comment = pair.key.comment;
          key.commentBefore = pair.key.commentBefore;
          pair.key = key;
        }
      }
    }
  }

  checkAliases(doc);
  editorState(doc);

  return doc;
}

// Generator と同じく空白で分割し、最初のコロンでキーと値を分ける。
// 解釈が曖昧な部分を読み飛ばすと情報を失うため、全体を変換対象外にする。
function parseTag(text: string) {
  const tags = new Map<string, string>();

  for (const part of text.split(" ")) {
    if (!part) continue;

    const match = /^([^:\s"]+):(?:"([^"]*)"|([^"\s]+))$/u.exec(part);

    if (!match || tags.has(match[1])) return;

    tags.set(match[1], match[2] ?? match[3]);
  }

  return tags.size ? tags : undefined;
}

export function normalizeTags(doc: Schema, property: YAMLMap) {
  const tag = property.get("tag", true);
  const tags = property.get("tags", true);

  if (isMap(tags)) {
    const seen = new Set<string>();

    for (const { key, value } of tags.items) {
      if (!isScalar(key) || typeof key.value !== "string" || !isScalar(value) ||
          typeof value.value !== "string") return "tags のキーまたは値が文字列ではありません。";

      if (seen.has(key.value)) return "tags のキーが重複しています。";

      seen.add(key.value);
    }
  } else if (tags !== undefined && !(isScalar(tags) && tags.value === null)) {
    return false;
  }

  if (tag === undefined || (isScalar(tag) && (tag.value === "" || tag.value === null))) return true;

  if (!isScalar(tag) || typeof tag.value !== "string" || tag.anchor || tag.tag) return false;

  const parsed = parseTag(tag.value);

  if (!parsed || parsed.has("<<")) return false;

  if (tags !== undefined) {
    if (!isMap(tags) || tags.items.length || tags.anchor || tags.tag) return false;

    for (const [key, value] of parsed) tags.set(doc.createNode(key), doc.createNode(value));

    property.delete("tag");
  } else {
    const pair = property.items.find(pair => pair.value === tag);

    if (!pair || !isScalar(pair.key) || pair.key.anchor) return false;

    const replacement = doc.createNode(parsed);
    replacement.comment = tag.comment;
    replacement.commentBefore = tag.commentBefore;
    pair.key.value = "tags";
    pair.value = replacement;
  }

  return true;
}

export function saveSchema(source: Schema) {
  const doc = source.clone();
  const warnings: string[] = [];

  editorState(doc);

  const definitions = kinds(doc);

  for (const id of entries(doc.getIn(["editor", "cards"]), "editor.cards").keys()) {
    if (!definitions.has(id)) warnings.push("対応する Kind がない設定を保持しました。editor.cards." + id);
  }

  for (const [id, kind] of definitions) {
    const properties = kind.get("properties");

    if (!isSeq(properties)) continue;

    properties.items.forEach((property, index) => {
      if (!isMap(property)) return;

      const result = normalizeTags(doc, property);

      if (result !== true) {
        const reason = result || "タグが重複・併用されているか、解析できません。";
        warnings.push(`kinds.${id}.properties[${index}] ${reason}元の値を保持しました。`);
      }
    });
  }

  const output = checkedYaml(doc);
  const restored = readYaml(output);

  // 先頭のゼロなどが落ちると、数値が同じでも Generator の識別名が変わる。
  for (const path of [["kinds"], ["editor", "cards"]]) {
    const before = entries(doc.getIn(path), path.join("."));
    const after = entries(restored.getIn(path), path.join("."));

    if ([...before.keys()].some(id => !after.has(id))) {
      throw new Error("識別名の表記が変わるため中止しました。");
    }
  }

  return { output, warnings };
}

export function canvasSnapshot(
  doc: Schema, positions: ReadonlyMap<string, Point>, viewport: Viewport,
  sidebarCollapsed: boolean,
) {
  const values = new Map(Array.from(positions, ([id, position]) => [id, { position }]));
  const placed = updateSchema(doc, { type: "cards", values });

  return updateSchema(placed, { type: "viewport", value: viewport, sidebarCollapsed });
}
