import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Document } from "yaml";
import { commitKind, draft, property, references, setKey, type Row, type Tag } from "./edit";
import { definitions } from "./layout";
import { ToolButton } from "./ToolButton";
import { updateSchema } from "./model";

function Modal({ title, cancel, children, large = false }: {
  title: string; cancel: () => void; children: ReactNode; large?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-initial]")?.focus();

    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} aria-label={title} className={large ? "editor" : ""} onCancel={event => { event.stopPropagation(); cancel(); }}>
      <h2>{title}{large && <button aria-label="Close" onClick={cancel}>×</button>}</h2>
      {children}
    </dialog>
  );
}

function Tags({ row, close, apply }: { row: Row; close: () => void; apply: (tags: Tag[]) => void }) {
  const [tags, setTags] = useState(row.tags);
  const risky = tags.some(t => !t.key || /[\s:"\x60\x00-\x1f\x7f]/.test(t.key) || /["\x60\n\r\\]/.test(t.value));
  const duplicate = new Set(tags.map(t => t.key)).size !== tags.length;

  return (
    <Modal title="Tags" cancel={close}>
      <div className="tags">
        {tags.map((tag, i) => (
          <div key={i}>
            {(["key", "value"] as const).map(field => (
              <textarea key={field} rows={1} aria-label={field} placeholder={field} value={tag[field]}
                onChange={e => setTags(tags.map(t => t === tag ? { ...tag, [field]: e.target.value } : t))} />
            ))}
            <ToolButton label="Remove Tag" onClick={() => setTags(tags.filter(t => t !== tag))} />
          </div>
        ))}
      </div>
      {risky && <pre role="status">This tag may produce an invalid Go struct tag. Check the name and quoting.</pre>}
      {duplicate && <pre role="alert">Duplicate tag name.</pre>}
      <footer>
        <button onClick={() => setTags([...tags, { key: "", value: "" }])}>Add Tag</button>
        <button className="push" onClick={close}>Cancel</button>
        <button disabled={duplicate} onClick={() => apply(tags)}>OK</button>
      </footer>
    </Modal>
  );
}

const types = "bool string byte rune int int8 int16 int32 int64 uint uint8 uint16 uint32 uint64 uintptr float32 float64 complex64 complex128 any error time.Time".split(" ");

type Props = { doc: Document; id?: string; close: () => void; commit: (next: Document) => void };

export function KindEditor({ doc, id, close, commit }: Props) {
  const original = useMemo(() => draft(doc, id), [doc, id]);
  const [data, setData] = useState(original);
  const [selected, select] = useState(-1);
  const [deleting, remove] = useState(false);
  const [tags, showTags] = useState(false);
  const [error, setError] = useState("");
  const grid = useRef<HTMLTableSectionElement>(null);
  const { rows } = data;
  const existing = id !== undefined;

  const options = useMemo(() => new Set([
    ...types, ...definitions(doc).flatMap(d => [d.physical, ...d.properties.map(p => p.type)]).filter(Boolean),
  ]), [doc]);

  const refs = useMemo(() => existing ? references(doc, id) : [], [doc, id]);

  const warning = refs.length > 0 && (
    <pre role="status">Possible references will remain unchanged — {refs.join(", ")}</pre>
  );

  function finish(drop = false) {
    try {
      commit(drop && existing ? updateSchema(doc, { type: "delete", id }) : commitKind(doc, data, id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  function change(i: number, values: Partial<Row>) {
    setData({ ...data, rows: rows.map((row, n) => n === i ? { ...row, ...values } : row) });
  }

  function modify(action: "insert" | "delete" | -1 | 1) {
    const next = [...rows];
    let i = selected;

    if (action === "insert") {
      i = selected < 0 ? rows.length : selected + 1;
      next.splice(i, 0, property(doc));
    } else if (action === "delete") {
      next.splice(i, 1);
      i = Math.min(i, next.length - 1);
    } else {
      next.splice(i + action, 0, ...next.splice(i, 1));
      i += action;
    }

    select(i);
    setData({ ...data, rows: next });

    requestAnimationFrame(() => {
      const row = grid.current?.rows[i];
      row?.scrollIntoView({ block: "nearest" });

      if (action === "insert") row?.querySelector("input")?.focus();
    });
  }

  return (
    <Modal title={existing ? "Kind Properties" : "Add Kind"} cancel={close} large>
      <div className="basic">
        <label>Physical Name<input data-initial value={data.pName} onChange={e => setData({ ...data, pName: e.target.value })} /></label>
        <label>Logical Name<input value={data.lName} onChange={e => setData({ ...data, lName: e.target.value })} /></label>
        <label>Description<textarea rows={1} value={data.description} onChange={e => setData({ ...data, description: e.target.value })} /></label>
        <label><input type="checkbox" checked={data.deprecated} onChange={e => setData({ ...data, deprecated: e.target.checked })} />Deprecated</label>
      </div>
      {data.pName !== original.pName && !deleting && warning}
      {rows.some(row => row.invalid) && (
        <pre role="status">Conflicting or unsupported tags are preserved. Fix them in YAML to edit Tags or Key.</pre>
      )}
      {[data, ...rows].some(item => item.pName.trim() !== item.pName) && (
        <pre role="status">Physical Name contains leading or trailing whitespace.</pre>
      )}
      <datalist id="types">{[...options].map(type => <option key={type} value={type} />)}</datalist>
      <div className="grid">
        <table>
          <thead><tr>
            <th>No.</th><th>Physical Name</th><th>Logical Name</th><th>Type</th><th>Key</th>
            <th>Embedded</th><th>Tags</th><th>Description</th><th>Required</th><th>Deprecated</th>
          </tr></thead>
          <tbody ref={grid}>
            {rows.map((row, i) => (
              <tr key={i} aria-selected={selected === i} onClick={() => select(i)} onFocus={() => select(i)}>
                <td>{i + 1}</td>
                {(["pName", "lName", "type"] as const).map(field => (
                  <td key={field}><input aria-label={field} list={field === "type" ? "types" : undefined}
                    value={row[field]} onChange={e => change(i, { [field]: e.target.value })} /></td>
                ))}
                <td><input aria-label="Key" disabled={row.invalid} type="checkbox" checked={row.isKey} onChange={e => {
                  const copy = structuredClone(row);
                  setKey(copy, e.target.checked, message => window.confirm(message));
                  change(i, copy);
                }} /></td>
                <td><input aria-label="Embedded" type="checkbox" checked={row.isEmbedded}
                  onChange={e => change(i, { isEmbedded: e.target.checked })} /></td>
                <td><button aria-label="Tags" disabled={row.invalid} onClick={() => showTags(true)}>
                  {row.invalid ? "Check YAML" : row.tags.map(t => t.key + ": " + t.value).join(", ") || "+ Tags"}
                </button></td>
                <td><textarea aria-label="Description" rows={1} value={row.description}
                  onChange={e => change(i, { description: e.target.value })} /></td>
                {(["required", "deprecated"] as const).map(field => (
                  <td key={field}><input aria-label={field} type="checkbox" checked={row[field]}
                    onChange={e => change(i, { [field]: e.target.checked })} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p>Use Insert Row to add a property.</p>}
      </div>
      {error && !deleting && <pre role="alert">{error}</pre>}
      <footer>
        <button onClick={() => modify("insert")}>Insert Row</button>
        <button disabled={selected < 0} onClick={() => modify("delete")}>Delete Row</button>
        <button disabled={selected <= 0} onClick={() => modify(-1)}>Move Up</button>
        <button disabled={selected < 0 || selected === rows.length - 1} onClick={() => modify(1)}>Move Down</button>
        <button className="push" onClick={close}>Cancel</button>
        {existing && <button className="danger" onClick={() => { setError(""); remove(true); }}>Delete</button>}
        <button className="primary" onClick={() => finish()}>OK</button>
      </footer>
      {tags && <Tags row={rows[selected]} close={() => showTags(false)}
        apply={tags => { change(selected, { tags }); showTags(false); }} />}
      {deleting && (
        <Modal title="Delete Kind" cancel={() => remove(false)}>
          <p>This action cannot be undone.</p>
          <dl>
            <dt>Physical Name</dt><dd>{original.pName}</dd>
            <dt>Logical Name</dt><dd>{original.lName}</dd>
            <dt>Properties</dt><dd>{original.rows.length}</dd>
          </dl>
          {warning}
          {error && <pre role="alert">{error}</pre>}
          <footer>
            <button className="push" data-initial onClick={() => remove(false)}>Cancel</button>
            <button className="confirm" onClick={() => finish(true)}>Delete</button>
          </footer>
        </Modal>
      )}
    </Modal>
  );
}
