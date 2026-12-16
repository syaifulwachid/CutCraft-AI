import { create } from "zustand";
import type { MediaAsset } from "../types";
import { useEditorStore } from "../store/useEditorStore";
import { trackAccepts } from "./regions";

/**
 * Pointer-based drag & drop from the Media bin to the timeline lanes.
 * (We deliberately do NOT use HTML5 drag&drop: Tauri's native file-drop handler swallows it on Windows.)
 */
interface AssetDragState {
  asset: MediaAsset | null;
  x: number;
  y: number;
  overTrackId: string | null;
  overValid: boolean;
}

export const useAssetDrag = create<AssetDragState>(() => ({
  asset: null,
  x: 0,
  y: 0,
  overTrackId: null,
  overValid: false,
}));

export function laneAtPoint(x: number, y: number): { trackId: string; time: number } | null {
  const els = document.elementsFromPoint(x, y);
  for (const el of els) {
    const h = el as HTMLElement;
    const trackId = h.dataset?.laneTrack;
    if (trackId) {
      const rect = h.getBoundingClientRect();
      const pps = useEditorStore.getState().pixelsPerSecond;
      return { trackId, time: Math.max(0, (x - rect.left) / pps) };
    }
  }
  return null;
}

export function startAssetDrag(e: React.MouseEvent, asset: MediaAsset): void {
  if (e.button !== 0) return;
  const startX = e.clientX;
  const startY = e.clientY;
  let started = false;

  const onMove = (ev: MouseEvent) => {
    if (!started) {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
      started = true;
    }
    const hit = laneAtPoint(ev.clientX, ev.clientY);
    const track = hit ? useEditorStore.getState().project.tracks.find((t) => t.id === hit.trackId) : null;
    useAssetDrag.setState({
      asset,
      x: ev.clientX,
      y: ev.clientY,
      overTrackId: hit?.trackId ?? null,
      overValid: !!track && trackAccepts(track.kind, asset.kind),
    });
  };

  const onUp = (ev: MouseEvent) => {
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", onUp);
    window.removeEventListener("keydown", onKey);
    if (started) {
      const hit = laneAtPoint(ev.clientX, ev.clientY);
      const st = useEditorStore.getState();
      const track = hit ? st.project.tracks.find((t) => t.id === hit.trackId) : null;
      if (hit && track) {
        if (trackAccepts(track.kind, asset.kind)) {
          st.addAssetToTimeline(asset.id, track.id, hit.time);
          st.setStatusBanner(`"${asset.name}" ditaruh di lane ${track.name}.`);
        } else {
          st.setStatusBanner(
            `Lane ${track.name} tidak bisa menampung ${asset.kind === "audio" ? "audio" : "video/gambar"}. Pilih lane yang sesuai.`
          );
        }
      }
    }
    useAssetDrag.setState({ asset: null, overTrackId: null, overValid: false });
  };

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === "Escape") {
      started = false;
      onUp(new MouseEvent("mouseup"));
    }
  };

  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
  window.addEventListener("keydown", onKey);
}
