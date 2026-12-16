import React from "react";
import { LayoutTemplate, Loader2, X } from "lucide-react";
import { TEMPLATES, type TemplateMeta } from "../templates";

interface Props {
  busyId: string | null;
  onPick: (id: TemplateMeta["id"]) => void;
  onClose: () => void;
}

export const TemplatesModal: React.FC<Props> = ({ busyId, onPick, onClose }) => (
  <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
    <div className="w-full max-w-3xl bg-[#111521] border border-[#252e45] rounded-2xl shadow-2xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[#1f273b] flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <LayoutTemplate className="w-4 h-4 text-amber-300" />
          Template Proyek
        </div>
        <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[#1e263b] text-slate-400 hover:text-white cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[70vh] overflow-y-auto">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            disabled={!!busyId}
            onClick={() => onPick(t.id)}
            className="text-left p-3.5 rounded-xl bg-[#0d1019] hover:bg-[#141a2a] border border-[#222b40] hover:border-amber-400/50 transition cursor-pointer disabled:opacity-60"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">{t.name}</span>
              {busyId === t.id && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />}
            </div>
            <p className="text-[11px] text-slate-400 mt-1">{t.desc}</p>
            <ul className="mt-2 space-y-0.5">
              {t.features.map((f) => (
                <li key={f} className="text-[10px] text-slate-300 flex gap-1.5">
                  <span className="text-emerald-400">✓</span>
                  {f}
                </li>
              ))}
            </ul>
          </button>
        ))}
      </div>
      <div className="px-5 py-2.5 border-t border-[#1f273b] text-[10px] text-slate-500">
        Media demo dibuat otomatis (lokal via FFmpeg). Proyek saat ini akan diganti — simpan dulu bila perlu.
      </div>
    </div>
  </div>
);
