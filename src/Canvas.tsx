import { useLayoutEffect, useRef } from "react";
import { Background, Controls, ReactFlow, useNodesState, type Node, type NodeProps, type ReactFlowInstance } from "@xyflow/react";
import type { Document } from "yaml";
import { editorState } from "./model";
import { layout, type Definition } from "./layout";

type Toggle = (detailed: boolean, id?: string) => void;
type Card = Node<Definition & { toggle: Toggle; busy: boolean }, "kind">;

function KindCard({ data }: NodeProps<Card>) {
  const { physical, logical, detailed, properties } = data;

  return (
    <article>
      <div className="title">
        <div>
          <strong title={physical}>{physical}</strong>
          <span title={logical}>{logical}</span>
        </div>
        <button className="nodrag nopan" aria-expanded={detailed} disabled={data.busy}
          aria-label={`Toggle details for ${physical}`}
          onClick={() => data.toggle(!detailed, data.id)}>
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

      return boxes.map(({ card, position, width, height }, index) => ({
        id: String(index),
        type: "kind",
        data: {
          ...card, busy,
          toggle(detailed) {
            pendingFocus.current = card.id;
            toggle(detailed, card.id);
          },
        },
        selected: selected.has(String(index)),
        position, width, height,
      }));
    });
  }, [cards, doc, busy, toggle, setNodes]);

  // An expanded card can wrap onto another row, outside the current viewport.
  useLayoutEffect(() => {
    if (pendingFocus.current === undefined) return;

    const target = nodes.find(node => node.data.id === pendingFocus.current);
    pendingFocus.current = undefined;

    if (target) focus(target);
  }, [nodes]);

  function focus(target: Card) {
    setNodes(current => current.map(node => ({ ...node, selected: node.id === target.id })));

    const { x, y } = target.position;
    const width = target.width!;
    const height = target.height!;
    const paneHeight = pane.current!.clientHeight;
    const zoom = Math.min(1, (pane.current!.clientWidth - 40) / width, (paneHeight - 40) / height);

    void flow.current?.setCenter(x + width / 2, y + height / 2, { zoom: Math.max(0.1, zoom) });
  }

  return (
    <div className="workspace">
      <aside>
        <h2>Kinds <span>{nodes.length}</span></h2>
        <nav>
          {nodes.map(node => (
            <button key={node.id} aria-pressed={!!node.selected} title={node.data.physical}
              onClick={() => focus(node)}>{node.data.physical}</button>
          ))}
        </nav>
      </aside>
      <main ref={pane}>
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
        {!cards.length && <p>Open a YAML file to view its kinds.</p>}
      </main>
    </div>
  );
}
