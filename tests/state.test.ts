import assert from "node:assert/strict";
import test from "node:test";
import { applyChange } from "../src/state.ts";

test("一括移動を一操作として適用し、以前の状態を変更しない", () => {
  const initial = {
    definition: "before",
    positions: new Map([["a", { x: 0, y: 0 }]]),
    details: new Map<string, boolean>(),
  };

  const positions = new Map([
    ["a", { x: 10, y: 0 }],
    ["b", { x: 20, y: 0 }],
  ]);

  const moved = applyChange(initial, { type: "move", positions });
  const shown = applyChange(moved, { type: "display", details: new Map([["a", true]]) });
  const edited = applyChange(shown, { type: "define", definition: "after" });

  assert.equal(initial.positions.size, 1);
  assert.equal(initial.positions.get("a")?.x, 0);
  assert.deepEqual(edited.positions, positions);
  assert.equal(moved.details.size, 0);
  assert.equal(edited.details.get("a"), true);
  assert.equal(shown.definition, "before");
  assert.equal(edited.definition, "after");
});
