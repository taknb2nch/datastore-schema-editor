import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Background, Controls, ReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { formatYaml } from "./yaml";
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

  const output = formatYaml(source);

  return new Blob([output], { type: "application/yaml" });
}

function FileProbe() {
  const [result, setResult] = useState<Blob>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function open(file: File) {
    setBusy(true);
    setError("");
    setResult(undefined);

    try {
      setResult(await prepare(file));
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!result) {
      return;
    }

    const link = document.createElement("a");
    link.href = URL.createObjectURL(result);
    link.download = "preview.yaml";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }

  return (
    <section>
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
      <button disabled={!result} onClick={download}>整形してダウンロード</button>
      {error && <pre role="alert">{error}</pre>}
    </section>
  );
}

function App() {
  return (
    <>
      <header>
        <h1>Datastore Schema Editor <small>技術検証</small></h1>
        <FileProbe />
        <p>下のカードは操作確認用です。Shift＋ドラッグで範囲選択、背景ドラッグで移動、ホイールでズームできます。配置は保存されません。</p>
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
