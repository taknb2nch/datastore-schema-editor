import { createContext, useContext, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { ToolButton } from "./ToolButton";
import { Background, ReactFlow, useNodesState, useReactFlow, useViewport, type NodeChangeset, type XYPosition, type Node, type NodeProps, type ReactFlowInstance } from "@xyflow/react";
import type { Document } from "yaml";
import { editorState, canvasSnapshot } from "./model";
import { moveCards } from "./state";
import { layout, type Definition } from "./layout";

type Toggle = (detailed: boolean, id?: string) => boolean;
type Card = Node<Definition, "kind">;

const ControlsContext = createContext<{
  busy: boolean;
  toggle: (detailed: boolean, id: string) => void;
} | null>(null);

function KindCard({ data }: NodeProps<Card>) {
  const { busy, toggle } = useContext(ControlsContext)!;
  const { physical, logical, detailed, properties } = data;

  return (
    <article>
      <div className="title">
        <div>
          <strong title={[physical, data.id].join(" · ")}>{physical || data.id || "Unnamed"}</strong>
          <span title={logical}>{logical}</span>
        </div>
        <button className="nodrag nopan" aria-expanded={detailed} disabled={busy}
          aria-label={`Toggle details for ${physical || data.id}`}
          onClick={() => toggle(!detailed, data.id)}>
          {detailed ? "−" : "+"}
        </button>
      </div>
      {detailed && (
        <>
          <div className="columns"><span /> <span>Physical</span><span>Logical</span><span>Type</span></div>
          {properties.map((property, index) => (
            <div className="property" key={index}>
              <b title={property.key ? "Key" : undefined}>{property.key && "K"}</b>
              <span title={property.physical}>{property.physical}</span>
              <span title={property.logical}>{property.logical}</span>
              <span title={property.type}>{property.type}</span>
            </div>
          ))}
        </>
      )}
    </article>
  );
}

const nodeTypes = { kind: KindCard };

export function ViewControls({ empty }: { empty: boolean }) {
  const flow = useReactFlow();
  const { zoom } = useViewport();

  return (
    <div className="view">
      <ToolButton label="Zoom out" onClick={() => flow.zoomOut()} />
      <output aria-label="Zoom">{Number((zoom * 100).toPrecision(3))}%</output>
      <ToolButton label="Zoom in" onClick={() => flow.zoomIn()} />
      <ToolButton label="100%" title="Reset zoom to 100%" onClick={() => flow.zoomTo(1)} />
      <ToolButton label="Fit View" disabled={empty} onClick={() => flow.fitView({ padding: "5%" })} />
    </div>
  );
}

type Props = {
  doc: Document;
  cards: Definition[];
  toggle: Toggle;
  busy: boolean;
  onEdit: (id: string) => void;
  onMove: () => void;
  ref: Ref<() => Document>;
};

export function Canvas({ doc, cards, toggle, busy, onMove, onEdit, ref }: Props) {
  const [nodes, setNodes, apply] = useNodesState<Card>([]);
  const flow = useRef<ReactFlowInstance<Card> | null>(null);
  const pane = useRef<HTMLElement>(null);
  const beforeFocus = useRef<{ x: number; y: number; zoom: number } | null>(null);
  const initialized = useRef(false);
  const positions = useRef(new Map<string, XYPosition>());
  const { positions: saved } = editorState(doc);
  const [collapsed, setCollapsed] = useState(false);

  // Open and New remount the provider. Later edits keep the current camera.
  function initialize(instance: ReactFlowInstance<Card>) {
    flow.current = instance;

    if (!positions.current.size) return;

    let left = Infinity;
    let top = Infinity;

    for (const { x, y } of positions.current.values()) {
      left = Math.min(left, x);
      top = Math.min(top, y);
    }

    void instance.setViewport({ x: 20 - left, y: 20 - top, zoom: 1 });
  }

  useLayoutEffect(() => {
    const fixed = positions.current.size ? positions.current : saved;
    const added = initialized.current && positions.current.size < cards.length ? cards.at(-1)?.id : undefined;
    const boxes = layout(cards, fixed, pane.current!.clientWidth);
    initialized.current = true;
    positions.current = new Map(boxes.map(box => [box.card.id, box.position]));

    setNodes(previous => {
      const selected = new Set(previous.filter(node => node.selected).map(node => node.id));

      return boxes.map(({ card, position, width, height }) => {
        // Keep arbitrary YAML keys safe for React Flow's DOM selectors.
        const id = "kind-" + Array.from(card.id, char => char.codePointAt(0)).join("-");

        return {
          id, type: "kind", data: card,
          selected: added === undefined ? selected.has(id) : card.id === added,
          position, width, height,
        };
      });
    });
  }, [cards, doc, setNodes]);

  function onNodesChange(changes: NodeChangeset<Card>) {
    apply(changes);

    // React Flow emits all final positions together, including selection drags.
    const moved = new Map<string, XYPosition>();

    for (const change of changes.getByType("position")) {
      if (change.dragging || !change.position) continue;

      const card = nodes.find(node => node.id === change.id)?.data;

      if (!card) continue;

      const old = positions.current.get(card.id);

      if (old?.x !== change.position.x || old.y !== change.position.y) {
        moved.set(card.id, change.position);
      }
    }

    if (moved.size) {
      positions.current = moveCards(positions.current, moved);
      onMove();
    }
  }

  useImperativeHandle(ref, () => () => canvasSnapshot(doc, positions.current));

  function focus(target: Card) {
    setNodes(current => current.map(node => ({ ...node, selected: node.id === target.id })));

    const { x, y } = target.position;
    const width = target.width!;
    const height = target.height!;
    const paneHeight = pane.current!.clientHeight;
    const paneWidth = pane.current!.clientWidth;
    const currentZoom = flow.current?.getZoom() ?? 1;
    const zoom = Math.min(currentZoom, (paneWidth - 40) / width, (paneHeight - 40) / height);

    void flow.current?.setCenter(x + width / 2, y + height / 2, { zoom: Math.max(Number.EPSILON, zoom) });
  }

  return (
    <div className={collapsed ? "workspace collapsed" : "workspace"}>
      <aside>
        <h2 hidden={collapsed}>Kinds <span>{nodes.length}</span></h2>
        <nav id="kinds" hidden={collapsed}>
          {nodes.map(node => (
            <button key={node.id} aria-pressed={!!node.selected} title={[node.data.physical, node.data.id].join(" · ")}
              onClick={event => {
                if (event.detail > 1) return;

                beforeFocus.current = flow.current?.getViewport() ?? null;
                focus(node);
              }}
              onDoubleClick={() => {
                if (busy) return;

                if (beforeFocus.current) void flow.current?.setViewport(beforeFocus.current);

                onEdit(node.data.id);
              }}>{node.data.physical || node.data.id || "Unnamed"}</button>
          ))}
        </nav>
        <footer>
          {!collapsed && (
            <div>
              <a href="https://github.com/taknb2nch/datastore-schema-editor" title="GitHub repository"
                target="_blank" rel="noopener noreferrer" aria-label="GitHub repository">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38
                    0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13
                    -.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66
                    .07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15
                    -.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.65 7.65 0 0 1 4 0
                    c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15
                    0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2
                    0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
                </svg>
              </a>
              <span title={import.meta.env.APP_VERSION}>{import.meta.env.APP_VERSION}</span>
            </div>
          )}
          <ToolButton label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-controls="kinds"
            aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)} />
        </footer>
      </aside>
      <main ref={pane}>
        <ControlsContext.Provider value={{ busy, toggle }}>
          <ReactFlow forceColorMode="light" nodes={nodes} nodeTypes={nodeTypes} onNodesChange={onNodesChange}
            proOptions={{ hideAttribution: true }}
            zoomOnDoubleClick={false}
            onNodeDoubleClick={(event, node) => {
              if (!busy && !(event.target as Element).closest("button")) onEdit(node.data.id);
            }}
            onInit={initialize}
            autoPanOnNodeDrag={false} autoPanOnSelection={false} nodesDraggable={!busy} disableKeyboardA11y={busy} selectionKeyCode="Shift"
            minZoom={Number.EPSILON} maxZoom={2}
            nodesConnectable={false} deleteKeyCode={null}>
            <Background gap={22} size={1} color="#d1d6dc" />
          </ReactFlow>
        </ControlsContext.Provider>
        {!cards.length && <p>Open a YAML file or add a kind.</p>}
      </main>
    </div>
  );
}
