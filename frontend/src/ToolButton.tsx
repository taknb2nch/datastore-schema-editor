import type { ComponentProps } from "react";

const paths = {
  New: "M14 2H5v20h14V7z M14 2v6h5 M8 14h8 M12 10v8",
  Open: "M3 19V5h7l2 3h8v3 M3 19l3-8h16l-3 8z",
  Save: "M3 3h14l4 4v14H3z M7 3v6h9V3 M7 21v-8h10v8",
  "Remove Tag": "M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7",
  "Add Kind": "M11 20H3V4h18v8 M3 9h18 M14 17h8 M18 13v8",
  "Zoom out": "M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M6 10h8",
  "Zoom in": "M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M6 10h8 M10 6v8",
  "100%": "M2 9l4-3v12 M12 9v.5 M12 14.5v.5 M17 9l4-3v12",
  "Fit View": "M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6 M8 9h8v6H8z",
  Compact: "M3 4h18v6H3z M3 14h18v6H3z",
  Detailed: "M3 3h18v18H3z M3 9h18 M3 15h18 M9 9v12",
  "Collapse sidebar": "M15 6l-6 6 6 6",
  "Expand sidebar": "M9 6l6 6-6 6",
};

type Props = Omit<ComponentProps<"button">, "children"> & { label: keyof typeof paths };

export function ToolButton({ label, ...props }: Props) {
  return (
    <button type="button" title={label} aria-label={label} {...props}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={paths[label]} />
      </svg>
    </button>
  );
}
