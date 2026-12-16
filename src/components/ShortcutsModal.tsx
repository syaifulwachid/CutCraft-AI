import React from "react";
import { Keyboard, X } from "lucide-react";

interface ShortcutsModalProps {
  onClose: () => void;
}

const GROUPS: { title: string; items: { keys: string[]; desc: string }[] }[] = [
  {
    title: "Playback & Navigasi",
    items: [
      { keys: ["Space"], desc: "Play / Pause preview" },
      { keys: ["←", "→"], desc: "Geser playhead ±0.1 detik" },
      { keys: ["Shift", "←/→"], desc: "Geser playhead ±1.0 detik" },
      { keys: ["Home"], desc: "Lompat ke awal timeline (00:00)" },
      { keys: ["End"], desc: "Lompat ke akhir klip" },
    ],
  },
  {
    title: "Editing Non-Destruktif & Timeline",
    items: [
      { keys: ["C"], desc: "Tambah region Cut (non-destruktif) di playhead" },
      { keys: ["X"], desc: "Tambah region Speed 2× (non-destruktif) di playhead" },
      { keys: ["Z"], desc: "Tambah Zoom Block di lane ZOOM" },
      { keys: ["M"], desc: "Tambah Marker di playhead" },
      { keys: ["Ctrl", "B"], desc: "Split klip di posisi playhead (atau tombol S)" },
      { keys: ["Ctrl", "D"], desc: "Duplikat klip terpilih" },
      { keys: ["Del"], desc: "Hapus klip atau kembalikan (Restore) region terpilih" },
      { keys: ["Alt", "Drag"], desc: "Geser klip bebas tanpa magnetic snap" },
      { keys: ["Ctrl", "Scroll"], desc: "Zoom in / zoom out skala timeline" },
    ],
  },
  {
    title: "Proyek & Studio",
    items: [
      { keys: ["Ctrl", "Z"], desc: "Undo perubahan terakhir" },
      { keys: ["Ctrl", "Y"], desc: "Redo (atau Ctrl + Shift + Z)" },
      { keys: ["Ctrl", "S"], desc: "Simpan proyek (.cutcraft.json)" },
      { keys: ["Ctrl", "E"], desc: "Buka dialog Export Video" },
      { keys: ["Ctrl", "R"], desc: "Buka Screen Recorder HUD" },
      { keys: ["?"], desc: "Tampilkan / tutup daftar shortcut ini" },
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => (
  <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="w-full max-w-2xl bg-[#111521] border border-[#252e45] rounded-2xl shadow-2xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[#1f273b] flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Keyboard className="w-4 h-4 text-emerald-400" />
          <span>Keyboard Shortcuts</span>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-[#1e263b] text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[72vh] overflow-y-auto text-xs">
        {GROUPS.map((g) => (
          <div
            key={g.title}
            className="p-3.5 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-2.5 last:md:col-span-2"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
              {g.title}
            </div>
            <div className="space-y-1.5">
              {g.items.map((it) => (
                <div key={it.desc} className="flex items-center justify-between gap-3 text-[11px]">
                  <span className="text-slate-300">{it.desc}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {it.keys.map((k) => (
                      <kbd
                        key={k}
                        className="px-1.5 py-0.5 rounded bg-[#182032] border border-[#2c3752] text-[10px] font-mono text-slate-200"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="px-5 py-2.5 border-t border-[#1f273b] flex items-center justify-between text-[11px] text-slate-400">
        <span>Tip: Shift + Klik pada canvas preview untuk menaruh Zoom Block di titik tersebut.</span>
        <button
          onClick={onClose}
          className="px-3.5 py-1 rounded-lg bg-[#192030] hover:bg-[#222b40] text-slate-200 cursor-pointer"
        >
          Tutup
        </button>
      </div>
    </div>
  </div>
);
