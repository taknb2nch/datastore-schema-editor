import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Background, Controls, ReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { editorState, kinds, openSchema, saveSchema, updateSchema } from "./model";
import "./style.css";

const cards = ["A", "B"].map((id, index) => ({
  id,
  position: { x: index * 240, y: 0 },
  data: { label: "カード " + id },
}));

async function prepare(file: File) {
  const bytes = await file.arrayBuffer();
  let source: string;

  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("UTF-8 の YAML ファイルを選択してください。");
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
  const { viewport, positions, details } = editorState(doc);
  const first = kinds(doc).keys().next().value;

  function replace(next: typeof doc, name = "kinds.yaml") {
    if (dirty && !window.confirm("未保存の変更を破棄しますか？")) return;

    try {
      setWarnings(saveSchema(next).warnings);
    } catch (cause) {
      setError("保存できないため読み込みを中止しました。" + String(cause));

      return;
    }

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
      setError("読み込み失敗 " + String(cause));
    } finally {
      setReads(count => count + 1);
      setBusy(false);
    }
  }

  function download() {
    setError("");

    try {
      const saved = saveSchema(doc);
      setWarnings(saved.warnings);

      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([saved.output], { type: "application/yaml" }));
      link.download = /\.ya?ml$/i.test(filename) ? filename : "kinds.yaml";
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      link.click();
      setDirty(false);
    } catch (cause) {
      setError("保存失敗 " + String(cause));
    }
  }

  return (
    <section data-reads={reads}>
      <button disabled={busy} onClick={() => replace(openSchema())}>新規作成</button>
      <label>
        ローカル YAML　
        <input type="file" accept=".yaml,.yml" disabled={busy}
          onChange={({ currentTarget }) => {
            const file = currentTarget.files?.[0];
            currentTarget.value = "";

            if (file) {
              void open(file);
            }
          }} />
      </label>
      <button disabled={busy} onClick={download}>保存（ダウンロード）</button>
      <span>{kinds(doc).size} Kind　配置済み {positions.size} 件　倍率 {viewport.zoom}</span>
      {first !== undefined && (
        <label>
          <input type="checkbox" disabled={busy} checked={details.get(first) ?? false}
            onChange={event => {
              const values = new Map([[first, { detailed: event.target.checked }]]);
              try {
                setDoc(updateSchema(doc, { type: "cards", values }));
                setDirty(true);
              } catch (cause) {
                setError(String(cause));
              }
            }} />
          {first} の詳細表示設定（保存確認用）
        </label>
      )}
      {warnings.length > 0 && <pre role="status">{warnings.join("\n")}</pre>}
      {error && <pre role="alert">{error}</pre>}
    </section>
  );
}

function App() {
  return (
    <>
      <header>
        <h1>Datastore Schema Editor <small>技術検証</small></h1>
        <FilePanel />
        <p>下の固定カードは YAML と独立した操作確認用です。Shift＋ドラッグで範囲選択、背景ドラッグで移動、ホイールでズームできます。配置は保存されません。</p>
      </header>
      <main>
        <ReactFlow defaultNodes={cards} fitView fitViewOptions={{ maxZoom: 1 }}
          nodesConnectable={false} deleteKeyCode={null}>
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
