import { isMap, isSeq, type Document, type YAMLMap } from "yaml";
import { editorState, kinds } from "./model.ts";

function names(item: YAMLMap) {
  return { physical: String(item.get("pName") ?? ""), logical: String(item.get("lName") ?? "") };
}

export function definitions(doc: Document) {
  const { details } = editorState(doc);

  return Array.from(kinds(doc), ([id, kind]) => {
    const list = kind.get("properties");

    const properties = isSeq(list) ? list.items.filter(isMap).map(item => ({
      ...names(item),
      type: String(item.get("type") ?? ""),
      key: item.get("isKey") === true,
    })) : [];

    return { id, ...names(kind), properties, detailed: details.get(id) ?? false };
  });
}

export type Definition = ReturnType<typeof definitions>[number];
type Point = { x: number; y: number };
type Box = Point & { width: number; height: number };

function size(card: Definition, detailed = card.detailed) {
  return {
    width: detailed ? 440 : 264,
    height: 54 + (detailed ? 22 * (1 + card.properties.length) : 0),
  };
}

export function layout(cards: Definition[], fixed: Map<string, Point>, available: number) {
  const occupied: Box[] = [];
  const gap = 20;

  for (const card of cards) {
    const point = fixed.get(card.id);

    if (point) occupied.push({ ...point, ...size(card, true) });
  }

  let x = gap;
  let y = gap;
  let bottom = gap;

  return cards.map(card => {
    const dimensions = size(card);
    const { width, height } = size(card, true);
    const saved = fixed.get(card.id);

    if (saved) return { card, position: saved, ...dimensions };

    // Advance past saved rectangles, wrapping at the initial canvas width.
    while (true) {
      if (x > gap && x + width + gap > available) {
        x = gap;
        y = bottom;
      }

      const hit = occupied.find(box =>
        x < box.x + box.width + gap && x + width + gap > box.x &&
        y < box.y + box.height + gap && y + height + gap > box.y);

      if (!hit) break;

      x = hit.x + hit.width + gap;
      bottom = Math.max(bottom, hit.y + hit.height + gap);
    }

    const position = { x, y };
    x += width + gap;
    bottom = Math.max(bottom, y + height + gap);

    return { card, position, ...dimensions };
  });
}
