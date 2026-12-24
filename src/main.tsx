import { useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";
import { Canvas, ViewControls } from "./Canvas";
import { definitions } from "./layout";
import "@xyflow/react/dist/style.css";
import { openSchema, saveSchema, updateSchema } from "./model";
import "./style.css";
import { ToolButton } from "./ToolButton";
import { KindEditor } from "./KindEditor";

async function prepare(file: File) {
  const bytes = await file.arrayBuffer();
  let source: string;

  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("Select a UTF-8 YAML file.");
  }

  return openSchema(source);
}

function FilePanel() {
  const [doc, setDoc] = useState(() => openSchema());
  const [filename, setFilename] = useState("kinds.yaml");
  const [reads, setReads] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [revision, setRevision] = useState(0);
  const snapshot = useRef<() => typeof doc>(null);
  const [editing, edit] = useState<{ id?: string }>();
  const cards = useMemo(() => definitions(doc), [doc]);

  function toggle(detailed: boolean, id?: string) {
    const values = new Map<string, { detailed: boolean }>();

    for (const card of cards) {
      if ((id === undefined || id === card.id) && card.detailed !== detailed) {
        values.set(card.id, { detailed });
      }
    }

    if (!values.size) return false;

    try {
      setDoc(updateSchema(doc, { type: "cards", values }));
      setDirty(true);
      setError("");

      return true;
    } catch (cause) {
      setError(String(cause));

      return false;
    }
  }

  function replace(next: typeof doc, name = "kinds.yaml") {
    if (dirty && !window.confirm("Discard unsaved changes?")) return;

    try {
      setWarnings(saveSchema(next).warnings);
    } catch (cause) {
      setError("Cannot save this file. Open cancelled. " + String(cause));

      return;
    }

    setRevision(value => value + 1);
    setFilename(name);
    setDoc(next);
    setDirty(false);
    setError("");
  }

  async function open(file: File) {
    setBusy(true);

    try {
      replace(await prepare(file), file.name);
    } catch (cause) {
      setError("Open failed " + String(cause));
    } finally {
      setReads(count => count + 1);
      setBusy(false);
    }
  }

  function download() {
    setError("");

    try {
      const saved = saveSchema(snapshot.current!());
      setWarnings(saved.warnings);

      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([saved.output], { type: "application/yaml" }));
      link.download = /\.ya?ml$/i.test(filename) ? filename : "kinds.yaml";
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      link.click();
      setDirty(false);
    } catch (cause) {
      setError("Save failed " + String(cause));
    }
  }

  return (
    <ReactFlowProvider key={revision}>
      <header>
        <h1>Datastore Schema Editor</h1>
        <span title={filename}>{filename}</span>
        {dirty && <strong>Unsaved</strong>}
      </header>
      <section data-reads={reads}>
        <div className="files">
          <ToolButton label="New" disabled={busy} onClick={() => replace(openSchema())} />
          <ToolButton label="Open" disabled={busy} onClick={() => fileInput.current?.click()} />
          <ToolButton label="Save" disabled={busy} onClick={download} />
        </div>
        <input hidden ref={fileInput} type="file" accept=".yaml,.yml" disabled={busy}
          onChange={({ currentTarget }) => {
            const file = currentTarget.files?.[0];
            currentTarget.value = "";

            if (file) {
              void open(file);
            }
          }} />

        <div><ToolButton label="Add Kind" disabled={busy} onClick={() => edit({})}>Add Kind</ToolButton></div>
        <ViewControls empty={!cards.length} />
        <div className="modes">
          All kinds
          {[false, true].map(mode => (
            <ToolButton label={mode ? "Detailed" : "Compact"} key={String(mode)} disabled={busy || !cards.length}
              aria-pressed={!!cards.length && cards.every(card => card.detailed === mode)}
              onClick={() => toggle(mode)}>{mode ? "Detailed" : "Compact"}</ToolButton>
          ))}
        </div>
      </section>
      {warnings.length > 0 && <pre role="status">{warnings.join("\n")}</pre>}
      {error && <pre role="alert">{error}</pre>}
      {editing && <KindEditor doc={doc} id={editing.id} close={() => edit(undefined)}
        commit={next => {
          if (doc !== next) {
            setWarnings(saveSchema(next).warnings);
            setDoc(next);
            setDirty(true);
            setError("");
          }

          edit(undefined);
        }} />}
      <Canvas onEdit={id => edit({ id })} ref={snapshot} onMove={() => setDirty(true)} doc={doc} cards={cards} toggle={toggle} busy={busy} />
    </ReactFlowProvider>
  );
}

createRoot(document.getElementById("root")!).render(<FilePanel />);
