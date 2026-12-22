import { createContext, useContext, useLayoutEffect, useRef } from "react";
import { Background, Controls, ReactFlow, useNodesState, type Node, type NodeProps, type ReactFlowInstance } from "@xyflow/react";
import type { Document } from "yaml";
import { editorState } from "./model";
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

type Props = { doc: Document; cards: Definition[]; toggle: Toggle; busy: boolean };

export function Canvas({ doc, cards, toggle, busy }: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Card>([]);
  const flow = useRef<ReactFlowInstance<Card> | null>(null);
  const pane = useRef<HTMLElement>(null);
  const pendingFocus = useRef<string | undefined>(undefined);
  const moved = useRef(new Map<string, { x: number; y: number }>());
  const { viewport } = editorState(doc);

  useLayoutEffect(() => {
    const fixed = new Map([...editorState(doc).positions, ...moved.current]);
    const boxes = layout(cards, fixed, pane.current!.clientWidth);

    setNodes(previous => {
      const selected = new Set(previous.filter(node => node.selected).map(node => node.id));

      return boxes.map(({ card, position, width, height }) => {
        // Keep arbitrary YAML keys safe for React Flow's DOM selectors.
        const id = "kind-" + Array.from(card.id, char => char.codePointAt(0)).join("-");

        return {
          id, type: "kind", data: card,
          selected: selected.has(id),
          position, width, height,
        };
      });
    });
  }, [cards, doc, setNodes]);

  function toggleCard(detailed: boolean, id: string) {
    if (toggle(detailed, id)) pendingFocus.current = id;
  }

  // An expanded card can wrap onto another row, outside the current viewport.
  useLayoutEffect(() => {
    if (pendingFocus.current === undefined) return;

    const target = nodes.find(node => node.data.id === pendingFocus.current);
    pendingFocus.current = undefined;

    if (target) focus(target, true);
  }, [nodes]);

  function focus(target: Card, onlyIfOutside = false) {
    setNodes(current => current.map(node => ({ ...node, selected: node.id === target.id })));

    const { x, y } = target.position;
    const width = target.width!;
    const height = target.height!;
    const paneHeight = pane.current!.clientHeight;
    const paneWidth = pane.current!.clientWidth;
    const view = flow.current?.getViewport() ?? viewport;
    const left = view.x + x * view.zoom;
    const top = view.y + y * view.zoom;

    if (onlyIfOutside && left >= 0 && top >= 0 &&
        left + width * view.zoom <= paneWidth && top + height * view.zoom <= paneHeight) {
      return;
    }

    const zoom = Math.min(view.zoom, (paneWidth - 40) / width, (paneHeight - 40) / height);

    void flow.current?.setCenter(x + width / 2, y + height / 2, { zoom: Math.max(Math.min(view.zoom, 0.1), zoom) });
  }

  return (
    <div className="workspace">
      <aside>
        <h2>Kinds <span>{nodes.length}</span></h2>
        <nav>
          {nodes.map(node => (
            <button key={node.id} aria-pressed={!!node.selected} title={[node.data.physical, node.data.id].join(" · ")}
              onClick={() => focus(node)}>{node.data.physical || node.data.id || "Unnamed"}</button>
          ))}
        </nav>
      </aside>
      <main ref={pane}>
        <ControlsContext.Provider value={{ busy, toggle: toggleCard }}>
          <ReactFlow nodes={nodes} nodeTypes={nodeTypes} onNodesChange={onNodesChange}
            onInit={instance => { flow.current = instance; }}
            onNodeDragStop={(_, __, dragged) => {
              for (const node of dragged) moved.current.set(node.data.id, node.position);
            }}
            defaultViewport={viewport} minZoom={Math.min(0.1, viewport.zoom)} maxZoom={Math.max(2, viewport.zoom)}
            nodesConnectable={false} deleteKeyCode={null}>
            <Background gap={20} color="#c9d4df" />
            <Controls position="bottom-right" showInteractive={false} />
          </ReactFlow>
        </ControlsContext.Provider>
        {!cards.length && <p>Open a YAML file to view its kinds.</p>}
      </main>
    </div>
  );
}
