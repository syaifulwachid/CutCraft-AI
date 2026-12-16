import React, { useState } from "react";
import { CheckCircle2, Cloud, Cpu, FolderOpen, HardDrive, Loader2, RefreshCw, RotateCcw, X, XCircle } from "lucide-react";
import type { AiProvider, AiSettings, OllamaStatus } from "../types";
import { checkOllama, pickFolder, saveAiSettings } from "../lib/tauriBridge";

interface SettingsModalProps {
  settings: AiSettings;
  onSave: (next: AiSettings) => void;
  onClose: () => void;
}

const PROVIDERS: { id: AiProvider; title: string; badge: string; desc: string }[] = [
  {
    id: "ollama",
    title: "Ollama (Local)",
    badge: "100% Offline • 0 Biaya",
    desc: "Jalankan Qwen, Llama, atau Gemma langsung di RAM 32GB PC Anda.",
  },
  {
    id: "anthropic",
    title: "Anthropic Claude",
    badge: "Cloud BYOK",
    desc: "Terbaik untuk penalaran editing kompleks & storyboard kreatif.",
  },
  {
    id: "gemini",
    title: "Google Gemini",
    badge: "Cloud BYOK",
    desc: "Cepat, hemat token, dan konteks panjang untuk skrip panjang.",
  },
  {
    id: "openai",
    title: "OpenAI GPT",
    badge: "Cloud BYOK",
    desc: "Tool-calling JSON stabil dengan GPT-4o / GPT-4o-mini.",
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, onSave, onClose }) => {
  const [draft, setDraft] = useState<AiSettings>(settings);
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleCheckOllama = async () => {
    setChecking(true);
    try {
      const res = await checkOllama(draft.ollamaUrl);
      setOllamaStatus(res);
      if (res.reachable && res.models.length > 0 && !res.models.includes(draft.ollamaModel)) {
        setDraft((d) => ({ ...d, ollamaModel: res.models[0] }));
      }
    } finally {
      setChecking(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveAiSettings(draft);
      onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[#111521] border border-[#252e45] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1f273b] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-white">AI Brain Configuration (Dual Mode)</h2>
            <p className="text-[11px] text-slate-400">
              Pilih Ollama untuk 100% offline gratis atau masukkan API Key Anda (disimpan lokal).
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#1c2336] text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Provider Selector Cards */}
          <div className="grid grid-cols-2 gap-2.5">
            {PROVIDERS.map((p) => {
              const active = draft.provider === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setDraft({ ...draft, provider: p.id })}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? "bg-sky-500/15 border-sky-400/70"
                      : "bg-[#151a28] border-[#232b40] hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      {p.id === "ollama" ? (
                        <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Cloud className="w-3.5 h-3.5 text-sky-400" />
                      )}
                      {p.title}
                    </span>
                  </div>
                  <div className="text-[10px] text-sky-300 mt-1 font-medium">{p.badge}</div>
                  <p className="text-[10px] text-slate-400 mt-1 leading-snug">{p.desc}</p>
                </button>
              );
            })}
          </div>

          {/* Provider-specific fields */}
          {draft.provider === "ollama" && (
            <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">Ollama Local Endpoint</span>
                <button
                  onClick={handleCheckOllama}
                  disabled={checking}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] cursor-pointer"
                >
                  {checking ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                  <span>Test & Deteksi Model</span>
                </button>
              </div>

              <div>
                <label className="text-[10px] text-slate-400">Base URL</label>
                <input
                  value={draft.ollamaUrl}
                  onChange={(e) => setDraft({ ...draft, ollamaUrl: e.target.value })}
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400">Model Name</label>
                {ollamaStatus?.models && ollamaStatus.models.length > 0 ? (
                  <select
                    value={draft.ollamaModel}
                    onChange={(e) => setDraft({ ...draft, ollamaModel: e.target.value })}
                    className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white"
                  >
                    {ollamaStatus.models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={draft.ollamaModel}
                    onChange={(e) => setDraft({ ...draft, ollamaModel: e.target.value })}
                    placeholder="qwen2.5:7b"
                    className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                  />
                )}
              </div>

              {ollamaStatus && (
                <div
                  className={`flex items-center gap-2 text-[11px] p-2 rounded-lg ${
                    ollamaStatus.reachable
                      ? "bg-emerald-500/10 text-emerald-300"
                      : "bg-rose-500/10 text-rose-300"
                  }`}
                >
                  {ollamaStatus.reachable ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Ollama aktif! Terdeteksi {ollamaStatus.models.length} model lokal.
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>{ollamaStatus.error}</span>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {draft.provider === "anthropic" && (
            <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-3 text-xs">
              <div>
                <label className="text-[10px] text-slate-400">Anthropic API Key</label>
                <input
                  type="password"
                  value={draft.anthropicApiKey}
                  onChange={(e) => setDraft({ ...draft, anthropicApiKey: e.target.value })}
                  placeholder="sk-ant-..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Claude Model</label>
                <input
                  value={draft.anthropicModel}
                  onChange={(e) => setDraft({ ...draft, anthropicModel: e.target.value })}
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </div>
          )}

          {draft.provider === "gemini" && (
            <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-3 text-xs">
              <div>
                <label className="text-[10px] text-slate-400">Google Gemini API Key</label>
                <input
                  type="password"
                  value={draft.geminiApiKey}
                  onChange={(e) => setDraft({ ...draft, geminiApiKey: e.target.value })}
                  placeholder="AIza..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Gemini Model</label>
                <input
                  value={draft.geminiModel}
                  onChange={(e) => setDraft({ ...draft, geminiModel: e.target.value })}
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </div>
          )}

          {draft.provider === "openai" && (
            <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-3 text-xs">
              <div>
                <label className="text-[10px] text-slate-400">OpenAI API Key</label>
                <input
                  type="password"
                  value={draft.openaiApiKey}
                  onChange={(e) => setDraft({ ...draft, openaiApiKey: e.target.value })}
                  placeholder="sk-..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400">OpenAI Model</label>
                <input
                  value={draft.openaiModel}
                  onChange={(e) => setDraft({ ...draft, openaiModel: e.target.value })}
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </div>
          )}

          {/* Custom Media Storage Folder (Save Drive C Space) */}
          <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                <span>Lokasi Penyimpanan Media (Recordings, B-Roll, Template, Audio)</span>
              </div>
              {draft.storageDir && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, storageDir: "" })}
                  className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-amber-300 cursor-pointer"
                  title="Kembalikan ke folder default Videos/CutCraftAI"
                >
                  <RotateCcw className="w-3 h-3" /> Default
                </button>
              )}
            </div>
            <p className="text-[10px] text-slate-400">
              Arahkan ke Drive D (mis. <code className="text-sky-300">D:\CutCraftAI</code>) agar hasil rekaman, klip YouTube, dan media proyek tidak memenuhi Drive C.
            </p>
            <div className="flex items-center gap-2">
              <input
                value={draft.storageDir ?? ""}
                onChange={(e) => setDraft({ ...draft, storageDir: e.target.value })}
                placeholder="Default: Videos\CutCraftAI (Drive C)"
                className="flex-1 bg-[#151a28] border border-[#252e45] rounded-lg px-2.5 py-1.5 text-xs text-white font-mono outline-none"
              />
              <button
                type="button"
                onClick={async () => {
                  const chosen = await pickFolder("Pilih Folder Penyimpanan CutCraft AI (mis. D:\\CutCraftAI)");
                  if (chosen) setDraft((d) => ({ ...d, storageDir: chosen }));
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-medium shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Pilih Folder</span>
              </button>
            </div>
          </div>

          {/* Optional Free Stock B-Roll Keys */}
          <div className="p-4 rounded-xl bg-[#0d1019] border border-[#21293d] space-y-2.5 text-xs">
            <div className="font-semibold text-slate-200">
              Free Stock B-Roll API Keys (Opsional)
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] text-slate-400">Pexels API Key (Gratis)</label>
                <input
                  type="password"
                  value={draft.pexelsApiKey ?? ""}
                  onChange={(e) => setDraft({ ...draft, pexelsApiKey: e.target.value })}
                  placeholder="pexels key..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400">Pixabay API Key (Gratis)</label>
                <input
                  type="password"
                  value={draft.pixabayApiKey ?? ""}
                  onChange={(e) => setDraft({ ...draft, pixabayApiKey: e.target.value })}
                  placeholder="pixabay key..."
                  className="mt-1 w-full bg-[#151a28] border border-[#252e45] rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#1f273b] bg-[#0d1018] flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#192030] hover:bg-[#222b40] text-xs text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            {saving ? "Saving..." : "Save Configuration"}
          </button>
        </div>
      </div>
    </div>
  );
};
