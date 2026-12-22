// 検証用の操作単位。YAML の editor スキーマには依存しない。
type Position = { x: number; y: number };

type State<T> = {
  definition: T;
  positions: ReadonlyMap<string, Position>;
  details: ReadonlyMap<string, boolean>;
};

type Change<T> =
  | { type: "define"; definition: T }
  | { type: "move"; positions: ReadonlyMap<string, Position> }
  | { type: "display"; details: ReadonlyMap<string, boolean> };

export function applyChange<T>(state: State<T>, change: Change<T>): State<T> {
  switch (change.type) {
    case "define":
      return { ...state, definition: change.definition };
    case "move":
      return { ...state, positions: new Map([...state.positions, ...change.positions]) };
    case "display":
      return { ...state, details: new Map([...state.details, ...change.details]) };
  }
}
