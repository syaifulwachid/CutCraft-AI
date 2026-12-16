import React from "react";
import {
  Film,
  Image as ImageIcon,
  Info,
  LayoutTemplate,
  Layers,
  Music,
  Palette,
  Plus,
  Scissors,
  Upload,
  Video,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { formatTimecode } from "../types";
import { startAssetDrag } from "../lib/assetDrag";
import { trackAccepts } from "../lib/regions";

interface MediaBinProps {
  onOpenAbout: () => void;
  onOpenTemplates: () => void;
  onImportMedia: () => void;
  onOpenRecorder: () => void;
  isImporting: boolean;
}

export const MediaBin: React.FC<MediaBinProps> = ({
  onOpenAbout,
  onOpenTemplates,
  onImportMedia,
  onOpenRecorder,
  isImporting,
}) => {
  const assets = useEditorStore((s) => s.project.assets);
  const tracks = useEditorStore((s) => s.project.tracks);
  const addAssetToTimeline = useEditorStore((s) => s.addAssetToTimeline);
  const setRightTab = useEditorStore((s) => s.setRightTab);
  const addStoryboardCard = useEditorStore((s) => s.addStoryboardCard);

  return (
    <aside className="w-56 xl:w-64 studio-panel border-r flex flex-col shrink-0 overflow-hidden">
      {/* Header */}
      <div className="p-3 border-b border-[#1d2333] flex items-center justify-between gap-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Media & Tools
        </span>
        <div className="flex items-center gap-1">
        <button
          onClick={onOpenTemplates}
          className="p-1 rounded-md hover:bg-[#1a2030] text-slate-400 hover:text-amber-300 cursor-pointer"
          title="Template proyek (demo semua fitur)"
        >
          <LayoutTemplate className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onOpenAbout}
          className="p-1 rounded-md hover:bg-[#1a2030] text-slate-400 hover:text-sky-300 cursor-pointer"
          title="Info program & 10-Repo AI Suite"
        >
          <Info className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onImportMedia}
          disabled={isImporting}
          className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-medium transition cursor-pointer disabled:opacity-50"
        >
          <Upload className="w-3 h-3" />
          <span>{isImporting ? "Probing..." : "Import"}</span>
        </button>
        </div>
      </div>

      {/* Quick Studio Actions */}
      <div className="p-2.5 border-b border-[#1d2333] grid grid-cols-2 gap-1.5">
        <button
          onClick={onOpenRecorder}
          className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-[11px] text-rose-200 font-medium transition cursor-pointer"
        >
          <Video className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span className="truncate">Screen Rec</span>
        </button>
        <button
          onClick={() => setRightTab("rough-cut")}
          className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-[#161b2a] hover:bg-[#1e2538] border border-[#242c42] text-[11px] text-slate-200 transition cursor-pointer"
        >
          <Scissors className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="truncate">Rough Cut</span>
        </button>
        <button
          onClick={() => setRightTab("style")}
          className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-[#161b2a] hover:bg-[#1e2538] border border-[#242c42] text-[11px] text-slate-200 transition cursor-pointer"
        >
          <Palette className="w-3.5 h-3.5 text-pink-400 shrink-0" />
          <span className="truncate">MG & Style</span>
        </button>
        <button
          onClick={() => setRightTab("broll")}
          className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-[#161b2a] hover:bg-[#1e2538] border border-[#242c42] text-[11px] text-slate-200 transition cursor-pointer"
        >
          <Film className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="truncate">B-Roll</span>
        </button>
        <button
          onClick={() => {
            addStoryboardCard({
              title: "B-Roll Cutaway Idea",
              description: "Visual support clip synced to narration",
              startTime: useEditorStore.getState().playhead,
              duration: 3.0,
              kind: "b-roll",
            });
            setRightTab("storyboard");
          }}
          className="col-span-2 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-[11px] text-amber-200 transition cursor-pointer"
        >
          <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>+ New Storyboard Card</span>
        </button>
      </div>

      {/* Media Assets List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-1">
          Project Media ({assets.length})
        </div>

        {assets.length === 0 ? (
          <button
            onClick={onImportMedia}
            className="w-full py-7 px-3 rounded-xl border border-dashed border-[#2a334a] hover:border-sky-500/50 bg-[#101420] hover:bg-[#141a29] flex flex-col items-center justify-center gap-2 text-center transition cursor-pointer"
          >
            <Upload className="w-6 h-6 text-slate-500" />
            <div className="text-xs font-medium text-slate-300">Import Raw Video</div>
            <div className="text-[10px] text-slate-500">MP4, MOV, MKV, MP3, WAV, PNG</div>
          </button>
        ) : (
          assets.map((asset) => (
            <div
              key={asset.id}
              onMouseDown={(e) => startAssetDrag(e, asset)}
              title="Tarik ke lane timeline yang diinginkan"
              className="group p-2 rounded-lg bg-[#151a27] hover:bg-[#1b2233] border border-[#232b3f] transition cursor-grab active:cursor-grabbing select-none"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded bg-[#0d111a] flex items-center justify-center shrink-0">
                    {asset.kind === "video" ? (
                      <Film className="w-3.5 h-3.5 text-sky-400" />
                    ) : asset.kind === "audio" ? (
                      <Music className="w-3.5 h-3.5 text-violet-400" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-200 truncate" title={asset.name}>
                      {asset.name}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {formatTimecode(asset.duration)}
                      {asset.width > 0 ? ` • ${asset.width}x${asset.height}` : ""}
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-1.5 flex items-center gap-1" onMouseDown={(e) => e.stopPropagation()}>
                {(
                  [
                    { id: "track-video", label: "V1" },
                    { id: "track-broll", label: "V2" },
                    { id: "track-sfx", label: "A1" },
                    { id: "track-bgm", label: "A2" },
                  ] as const
                )
                  .filter((l) => {
                    const t = tracks.find((x) => x.id === l.id);
                    return t && trackAccepts(t.kind, asset.kind);
                  })
                  .map((l) => (
                    <button
                      key={l.id}
                      onClick={() => addAssetToTimeline(asset.id, l.id)}
                      className="px-1.5 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/35 text-sky-300 text-[10px] font-semibold cursor-pointer"
                      title={`Taruh di lane ${l.label}`}
                    >
                      +{l.label}
                    </button>
                  ))}
                <button
                  onClick={() => addAssetToTimeline(asset.id)}
                  className="ml-auto p-1 rounded bg-sky-500/20 hover:bg-sky-500/40 text-sky-300 cursor-pointer"
                  title="Tambah otomatis (lane terbaik)"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

    </aside>
  );
};
