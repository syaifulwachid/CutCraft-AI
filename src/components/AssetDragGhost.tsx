import React from "react";
import { Film, Music } from "lucide-react";
import { useAssetDrag } from "../lib/assetDrag";

/** Floating chip that follows the cursor while dragging media from the bin. */
export const AssetDragGhost: React.FC = () => {
  const asset = useAssetDrag((s) => s.asset);
  const x = useAssetDrag((s) => s.x);
  const y = useAssetDrag((s) => s.y);
  const over = useAssetDrag((s) => s.overTrackId);
  const valid = useAssetDrag((s) => s.overValid);
  if (!asset) return null;
  return (
    <div
      style={{ left: x + 12, top: y + 10 }}
      className={`fixed z-[100] pointer-events-none px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1.5 shadow-xl border ${
        over && !valid
          ? "bg-rose-600/90 border-rose-300 text-white"
          : "bg-sky-600/90 border-sky-300 text-white"
      }`}
    >
      {asset.kind === "audio" ? <Music className="w-3 h-3" /> : <Film className="w-3 h-3" />}
      <span className="max-w-40 truncate">{asset.name}</span>
      {over && !valid && <span>✕</span>}
    </div>
  );
};
