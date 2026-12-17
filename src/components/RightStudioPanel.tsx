import React, { useMemo, useRef, useState } from "react";
import {
  Check,
  Edit3,
  Eye,
  Film,
  Layers,
  Loader2,
  MousePointer2,
  Music,
  Palette,
  Plus,
  Scissors,
  Send,
  Share2,
  Sliders,
  Sparkles,
  Trash2,
  Wand2,
  X,
  Zap,
  ZoomIn,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { type OverlayStyle, formatTimecode } from "../types";
import { BrollTab } from "./BrollTab";
import { StyleClonerTab } from "./StyleClonerTab";
import { AudioFxTab } from "./AudioFxTab";
import { CursorTab } from "./CursorTab";
import { PublishTab } from "./PublishTab";
import { SmartEditTab } from "./SmartEditTab";

interface RightStudioPanelProps {
  onSendAiMessage: (message: string) => Promise<void>;
  isAiThinking: boolean;
  onAnalyzeRoughCut: (
    clipId: string,
    noiseDb: number,
    minSilenceSec: number,
    paddingSec: number
  ) => Promise<void>;
  isAnalyzingRoughCut: boolean;
  onOpenSettings: () => void;
  onOpenModels: () => void;
  onInsertBrollFile: (filePath: string) => Promise<void>;
  onInsertAudioFile: (
    filePath: string,
    trackId: "track-sfx" | "track-bgm",
    atTime: number,
    volume: number
  ) => Promise<void>;
  onReplaceClipWithProcessed: (clipId: string, newVideoPath: string, label: string) => Promise<void>;
  onEnhanceStudioSound: (clipId: string) => Promise<void>;
  isEnhancingAudio: boolean;
}

const QUICK_PROMPTS = [
  "Auto rough cut video ini (hapus jeda diam)",
  "Tambah stat counter 10x di detik 2 selama 3 detik",
  "Buatkan 3 ide storyboard B-roll & motion graphics",
  "Tambah zoom-in 1.45x pada detik 3",
];

export const RightStudioPanel: React.FC<RightStudioPanelProps> = ({
  onSendAiMessage,
  isAiThinking,
  onAnalyzeRoughCut,
  isAnalyzingRoughCut,
  onOpenSettings,
  onOpenModels,
  onInsertBrollFile,
  onInsertAudioFile,
  onReplaceClipWithProcessed,
  onEnhanceStudioSound,
  isEnhancingAudio,
}) => {
  // Granular Zustand selectors (NO playhead subscription -> zero playback lag!)
  const clips = useEditorStore((s) => s.project.clips);
  const storyboard = useEditorStore((s) => s.project.storyboard);
  const rightTab = useEditorStore((s) => s.rightTab);
  const setRightTab = useEditorStore((s) => s.setRightTab);
  const chatMessages = useEditorStore((s) => s.chatMessages);
  const aiSettings = useEditorStore((s) => s.aiSettings);
  const selectedClipId = useEditorStore((s) => s.selectedClipId);
  const updateClip = useEditorStore((s) => s.updateClip);
  const duplicateClip = useEditorStore((s) => s.duplicateClip);
  const deleteClip = useEditorStore((s) => s.deleteClip);
  const roughCutPreview = useEditorStore((s) => s.roughCutPreview);
  const applyRoughCutAsRegions = useEditorStore((s) => s.applyRoughCutAsRegions);
  const setRoughCutPreview = useEditorStore((s) => s.setRoughCutPreview);
  const acceptStoryboardCard = useEditorStore((s) => s.acceptStoryboardCard);
  const rejectStoryboardCard = useEditorStore((s) => s.rejectStoryboardCard);
  const addStoryboardCard = useEditorStore((s) => s.addStoryboardCard);
  const updateStoryboardCard = useEditorStore((s) => s.updateStoryboardCard);
  const addZoomKeyframe = useEditorStore((s) => s.addZoomKeyframe);
  const removeZoomKeyframe = useEditorStore((s) => s.removeZoomKeyframe);
  const applyAutoZoomPreset = useEditorStore((s) => s.applyAutoZoomPreset);

  const [input, setInput] = useState("");
  const [noiseDb, setNoiseDb] = useState(-30);
  const [minSilence, setMinSilence] = useState(0.45);
  const [paddingSec, setPaddingSec] = useState(0.08);
  const [sbTitle, setSbTitle] = useState("");
  const [sbDesc, setSbDesc] = useState("");
  const [sbKind, setSbKind] = useState<"b-roll" | "motion-graphic" | "sfx">("motion-graphic");
  const [revisingCardId, setRevisingCardId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  );

  const primaryVideoClip = useMemo(
    () =>
      (selectedClip && selectedClip.kind === "video" ? selectedClip : null) ??
      clips.find((c) => c.kind === "video") ??
      null,
    [selectedClip, clips]
  );

  const handleSend = async (textOverride?: string) => {
    const msg = (textOverride ?? input).trim();
    if (!msg || isAiThinking) return;
    if (!textOverride) setInput("");
    await onSendAiMessage(msg);
    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
  };

  return (
    <aside className="w-72 xl:w-96 studio-panel border-l flex flex-col shrink-0 overflow-hidden">
      {/* 10-Tab Studio Navigation */}
      <div className="h-10 border-b border-[#1d2333] bg-[#0c0f17] grid grid-cols-10 text-[9px]">
        {[
          { id: "ai", label: "AI", icon: Sparkles },
          { id: "smart-edit", label: "Smart", icon: Wand2 },
          { id: "rough-cut", label: "Cut", icon: Scissors },
          { id: "storyboard", label: "Board", icon: Layers },
          { id: "style", label: "Style", icon: Palette },
          { id: "broll", label: "B-Roll", icon: Film },
          { id: "audio", label: "FX/Aud", icon: Music },
          { id: "cursor", label: "Cursor", icon: MousePointer2 },
          { id: "publish", label: "Pub", icon: Share2 },
          { id: "inspector", label: "Edit", icon: Sliders },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = rightTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setRightTab(tab.id as typeof rightTab)}
              className={`flex flex-col items-center justify-center gap-0.5 border-b-2 transition cursor-pointer ${
                active
                  ? "border-sky-400 text-white bg-[#131826] font-semibold"
                  : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: BUILT-IN AI CHAT */}
      {rightTab === "ai" && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-3 py-2 border-b border-[#1b2131] bg-[#101420] flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-1.5 text-slate-300 truncate">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span className="truncate">
                {aiSettings.provider === "ollama"
                  ? `Ollama Offline (${aiSettings.ollamaModel})`
                  : `${aiSettings.provider.toUpperCase()} (${
                      aiSettings.provider === "openai"
                        ? aiSettings.openaiModel
                        : aiSettings.provider === "anthropic"
                        ? aiSettings.anthropicModel
                        : aiSettings.provider === "custom"
                        ? aiSettings.customModel || "custom-model"
                        : aiSettings.geminiModel
                    })`}
              </span>
            </div>
            <button
              onClick={onOpenSettings}
              className="text-sky-400 hover:text-sky-300 font-medium shrink-0 ml-2 cursor-pointer"
            >
              Switch
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {chatMessages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "bg-sky-600 text-white rounded-br-sm"
                      : "bg-[#161c2b] border border-[#242d44] text-slate-200 rounded-bl-sm"
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.content}</div>

                  {m.actions && m.actions.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-white/10 space-y-1">
                      {m.actions.map((act, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-1.5 text-[10px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded"
                        >
                          <Wand2 className="w-2.5 h-2.5 shrink-0" />
                          <span className="font-mono">{act.tool}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {m.usage && (
                    <div className="mt-1.5 text-[9px] text-slate-400 flex items-center gap-1">
                      <Zap className="w-2.5 h-2.5 text-amber-400" />
                      <span>
                        {m.usage.promptTokens + m.usage.completionTokens} tok ({m.usage.provider})
                      </span>
                    </div>
                  )}
                </div>
                <span className="text-[9px] text-slate-600 mt-0.5 px-1">{m.timestamp}</span>
              </div>
            ))}
            {isAiThinking && (
              <div className="flex items-center gap-2 text-xs text-slate-400 px-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                <span>CutCraft AI sedang memproses perintah timeline...</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="px-3 pb-2 flex gap-1.5 overflow-x-auto">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                onClick={() => handleSend(q)}
                disabled={isAiThinking}
                className="shrink-0 px-2 py-1 rounded-full bg-[#151b2a] hover:bg-[#1e263b] border border-[#252f47] text-[10px] text-slate-300 transition cursor-pointer disabled:opacity-40"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="p-2.5 border-t border-[#1d2333] bg-[#0c0f17] flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Perintahkan AI edit timeline..."
              className="flex-1 bg-[#141926] border border-[#252e45] focus:border-sky-500/60 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
            />
            <button
              onClick={() => handleSend()}
              disabled={isAiThinking || !input.trim()}
              className="px-3 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-semibold flex items-center justify-center transition cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 1B: SMART EDITING ENGINE (SCENE + BEAT + WEIGHTED SCORING + EDL/OTIO) */}
      {rightTab === "smart-edit" && <SmartEditTab />}

      {/* TAB 2: AUTO ROUGH CUT (0-TOKEN LOCAL FFMPEG) */}
      {rightTab === "rough-cut" && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <Scissors className="w-4 h-4" />
              <span>Auto Rough Cut (100% Lokal • 0 Token)</span>
            </div>
            <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
              Mendeteksi dan menghapus jeda diam (<em>dead air</em>) secara otomatis memakai FFmpeg lokal,
              lalu memotong klip secara non-destruktif di timeline.
            </p>
          </div>

          {!primaryVideoClip ? (
            <div className="text-xs text-slate-400 text-center py-8 border border-dashed border-[#242c40] rounded-xl">
              Impor video ke timeline terlebih dahulu untuk menjalankan Auto Rough Cut.
            </div>
          ) : (
            <>
              <div className="p-2.5 rounded-lg bg-[#141926] border border-[#222b40] text-xs">
                <div className="text-[10px] uppercase text-slate-500 font-semibold">Target Clip</div>
                <div className="font-medium text-white truncate mt-0.5">{primaryVideoClip.name}</div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-300">Silence Threshold</span>
                    <span className="font-mono text-sky-400">{noiseDb} dB</span>
                  </div>
                  <input
                    type="range"
                    min={-50}
                    max={-15}
                    step={1}
                    value={noiseDb}
                    onChange={(e) => setNoiseDb(Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-300">Min Silence Duration</span>
                    <span className="font-mono text-sky-400">{minSilence.toFixed(2)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={2.0}
                    step={0.05}
                    value={minSilence}
                    onChange={(e) => setMinSilence(Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-300">Speech Breathing Padding</span>
                    <span className="font-mono text-sky-400">{paddingSec.toFixed(2)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0.0}
                    max={0.3}
                    step={0.02}
                    value={paddingSec}
                    onChange={(e) => setPaddingSec(Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                </div>

                <button
                  onClick={() =>
                    onAnalyzeRoughCut(primaryVideoClip.id, noiseDb, minSilence, paddingSec)
                  }
                  disabled={isAnalyzingRoughCut}
                  className="w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {isAnalyzingRoughCut ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Menganalisis Audio Lokal...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Analyze Silences (0 Token)</span>
                    </>
                  )}
                </button>
              </div>

              {roughCutPreview && (
                <div className="p-3 rounded-xl bg-[#131826] border border-sky-500/30 space-y-3">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2 rounded bg-[#0c0f17]">
                      <div className="text-[10px] text-slate-400">Jeda</div>
                      <div className="text-sm font-bold text-amber-400">
                        {roughCutPreview.silencesRemoved}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#0c0f17]">
                      <div className="text-[10px] text-slate-400">Dihemat</div>
                      <div className="text-sm font-bold text-emerald-400">
                        -{roughCutPreview.savedSeconds.toFixed(1)}s
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#0c0f17]">
                      <div className="text-[10px] text-slate-400">Baru</div>
                      <div className="text-sm font-bold text-sky-400">
                        {formatTimecode(roughCutPreview.newDuration)}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      applyRoughCutAsRegions(primaryVideoClip.id, roughCutPreview.silences);
                      setRoughCutPreview(null);
                    }}
                    className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>
                      Apply {roughCutPreview.keptSegments.length} Speech Clips to Timeline
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: INTERACTIVE STORYBOARD REVIEW (ACCEPT / REVISE / REJECT) */}
      {rightTab === "storyboard" && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200">
            Review rencana B-Roll & Motion Graphics (<strong>Accept / Revise / Reject</strong>)
            sebelum dieksekusi ke timeline.
          </div>

          <div className="p-2.5 rounded-xl bg-[#131826] border border-[#222a40] space-y-2">
            <input
              value={sbTitle}
              onChange={(e) => setSbTitle(e.target.value)}
              placeholder="Judul ide visual..."
              className="w-full bg-[#0c0f17] border border-[#232b40] rounded px-2.5 py-1.5 text-xs text-white outline-none"
            />
            <input
              value={sbDesc}
              onChange={(e) => setSbDesc(e.target.value)}
              placeholder="Deskripsi singkat..."
              className="w-full bg-[#0c0f17] border border-[#232b40] rounded px-2.5 py-1.5 text-xs text-white outline-none"
            />
            <div className="flex items-center gap-2">
              <select
                value={sbKind}
                onChange={(e) => setSbKind(e.target.value as typeof sbKind)}
                className="bg-[#0c0f17] border border-[#232b40] rounded px-2 py-1 text-xs text-slate-200"
              >
                <option value="motion-graphic">Motion Graphic</option>
                <option value="b-roll">B-Roll</option>
                <option value="sfx">SFX</option>
              </select>
              <button
                onClick={() => {
                  if (!sbTitle.trim()) return;
                  addStoryboardCard({
                    title: sbTitle.trim(),
                    description: sbDesc.trim() || "Planned visual element",
                    startTime: useEditorStore.getState().playhead,
                    duration: 3.0,
                    kind: sbKind,
                  });
                  setSbTitle("");
                  setSbDesc("");
                }}
                className="flex-1 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 text-xs font-medium cursor-pointer"
              >
                + Add at Playhead
              </button>
            </div>
          </div>

          {storyboard.length === 0 ? (
            <div className="text-center text-xs text-slate-500 py-8">
              Belum ada kartu storyboard. Minta AI Chat untuk membuatkannya atau tambah manual di atas.
            </div>
          ) : (
            storyboard.map((card) => {
              const isEditing = revisingCardId === card.id;
              return (
                <div
                  key={card.id}
                  className={`p-3 rounded-xl border space-y-2 ${
                    card.status === "accepted"
                      ? "bg-emerald-500/5 border-emerald-500/30"
                      : card.status === "rejected"
                      ? "bg-rose-500/5 border-rose-500/20 opacity-50"
                      : "bg-[#141926] border-[#242d45]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-semibold">
                      {card.kind}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {formatTimecode(card.startTime)} ({card.duration}s)
                    </span>
                  </div>

                  {isEditing ? (
                    <div className="space-y-1.5">
                      <input
                        value={card.title}
                        onChange={(e) => updateStoryboardCard(card.id, { title: e.target.value })}
                        className="w-full bg-[#0c0f17] border border-sky-500/50 rounded px-2 py-1 text-xs text-white"
                      />
                      <textarea
                        rows={2}
                        value={card.description}
                        onChange={(e) =>
                          updateStoryboardCard(card.id, { description: e.target.value })
                        }
                        className="w-full bg-[#0c0f17] border border-sky-500/50 rounded px-2 py-1 text-xs text-white"
                      />
                      <button
                        onClick={() => setRevisingCardId(null)}
                        className="w-full py-1 rounded bg-sky-500/20 text-sky-300 text-[10px] font-semibold cursor-pointer"
                      >
                        Done Revising
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="text-xs font-semibold text-white">{card.title}</div>
                      <p className="text-[11px] text-slate-400">{card.description}</p>
                    </>
                  )}

                  {card.status === "pending" && !isEditing ? (
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      <button
                        onClick={() => acceptStoryboardCard(card.id)}
                        className="py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3" /> Accept
                      </button>
                      <button
                        onClick={() => setRevisingCardId(card.id)}
                        className="py-1 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" /> Revise
                      </button>
                      <button
                        onClick={() => rejectStoryboardCard(card.id)}
                        className="py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <X className="w-3 h-3" /> Reject
                      </button>
                    </div>
                  ) : (
                    !isEditing && (
                      <div className="text-[10px] uppercase font-semibold text-slate-400">
                        Status: {card.status}
                      </div>
                    )
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 4: MOTION GRAPHICS GALLERY & REVERSE STYLE CLONER */}
      {rightTab === "style" && <StyleClonerTab />}

      {/* TAB 5: SMART B-ROLL MANAGER */}
      {rightTab === "broll" && (
        <BrollTab
          onInsertBrollFile={onInsertBrollFile}
          onInsertAudioFile={onInsertAudioFile}
          onOpenSettings={onOpenSettings}
        />
      )}

      {/* TAB 6: LOCAL AUDIO (SFX/BGM) & ONNX VISION SIDECAR */}
      {rightTab === "audio" && (
        <AudioFxTab
          onInsertAudioFile={onInsertAudioFile}
          onReplaceClipWithProcessed={onReplaceClipWithProcessed}
          onOpenModels={onOpenModels}
        />
      )}

      {/* TAB 7: ANIMATED CURSOR SETTINGS */}
      {rightTab === "cursor" && <CursorTab />}

      {/* TAB 8: YOUTUBE & LINKEDIN PUBLISH STUDIO */}
      {rightTab === "publish" && <PublishTab />}

      {/* TAB 9: CLIP INSPECTOR + AUTO-ZOOM KEYFRAMES */}
      {rightTab === "inspector" && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          {!selectedClip ? (
            <div className="text-xs text-slate-500 text-center py-10">
              Pilih salah satu klip di timeline untuk mengatur Volume, Speed, Zoom Keyframes, Teks
              Motion Graphics, atau Efek AI.
            </div>
          ) : (
            <>
              <div>
                <label className="text-[10px] uppercase text-slate-500 font-semibold">
                  Clip Name
                </label>
                <input
                  value={selectedClip.name}
                  onChange={(e) => updateClip(selectedClip.id, { name: e.target.value })}
                  className="mt-1 w-full bg-[#141926] border border-[#242d45] rounded px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>

              {selectedClip.kind === "zoom" ? (
                <div className="space-y-3 text-xs">
                  <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-[11px] text-sky-200">
                    Drag <strong>Target Crosshair</strong> langsung di Preview untuk mengubah fokus Zoom!
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div>
                      <span className="text-slate-400">Start (detik)</span>
                      <input
                        type="number"
                        step={0.1}
                        min={0}
                        value={Number(selectedClip.startTime.toFixed(2))}
                        onChange={(e) => updateClip(selectedClip.id, { startTime: Math.max(0, Number(e.target.value)) })}
                        className="mt-1 w-full bg-[#141926] border border-[#242d45] rounded px-2 py-1 text-xs text-white"
                      />
                    </div>
                    <div>
                      <span className="text-slate-400">Duration (detik)</span>
                      <input
                        type="number"
                        step={0.1}
                        min={0.5}
                        value={Number((selectedClip.sourceEnd - selectedClip.sourceStart).toFixed(2))}
                        onChange={(e) =>
                          updateClip(selectedClip.id, {
                            sourceEnd: selectedClip.sourceStart + Math.max(0.5, Number(e.target.value)),
                          })
                        }
                        className="mt-1 w-full bg-[#141926] border border-[#242d45] rounded px-2 py-1 text-xs text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-300">Zoom Scale</span>
                      <span className="font-mono text-sky-400">
                        {(selectedClip.zoomScale ?? 1.6).toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1.1}
                      max={2.8}
                      step={0.05}
                      value={selectedClip.zoomScale ?? 1.6}
                      onChange={(e) =>
                        updateClip(selectedClip.id, {
                          zoomScale: Number(e.target.value),
                          name: `Zoom ${Number(e.target.value).toFixed(1)}x`,
                        })
                      }
                      className="w-full accent-sky-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-300">Zoom In / Out Ease Speed</span>
                      <span className="font-mono text-sky-400">
                        {(selectedClip.zoomEaseSec ?? 0.42).toFixed(2)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.15}
                      max={1.2}
                      step={0.05}
                      value={selectedClip.zoomEaseSec ?? 0.42}
                      onChange={(e) =>
                        updateClip(selectedClip.id, { zoomEaseSec: Number(e.target.value) })
                      }
                      className="w-full accent-sky-500"
                    />
                  </div>
                  <label className="flex items-center justify-between p-2 rounded-lg bg-[#141926] border border-[#222b40] cursor-pointer">
                    <span className="text-slate-200">Ikuti Kursor Otomatis (Smart Follow)</span>
                    <input
                      type="checkbox"
                      checked={selectedClip.zoomFollowCursor !== false}
                      onChange={(e) =>
                        updateClip(selectedClip.id, { zoomFollowCursor: e.target.checked })
                      }
                      className="accent-sky-400"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Focal X</span>
                        <span>{Math.round((selectedClip.zoomX ?? 0.5) * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.08}
                        max={0.92}
                        step={0.02}
                        value={selectedClip.zoomX ?? 0.5}
                        onChange={(e) => updateClip(selectedClip.id, { zoomX: Number(e.target.value) })}
                        className="w-full accent-sky-500"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Focal Y</span>
                        <span>{Math.round((selectedClip.zoomY ?? 0.5) * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.08}
                        max={0.92}
                        step={0.02}
                        value={selectedClip.zoomY ?? 0.5}
                        onChange={(e) => updateClip(selectedClip.id, { zoomY: Number(e.target.value) })}
                        className="w-full accent-sky-500"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1e2436]">
                    <button
                      onClick={() => duplicateClip(selectedClip.id)}
                      className="py-1.5 rounded bg-[#161c2b] hover:bg-[#1f283d] border border-[#25304a] text-sky-300 text-[11px] font-medium cursor-pointer"
                    >
                      Duplicate
                    </button>
                    <button
                      onClick={() => deleteClip(selectedClip.id)}
                      className="py-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-[11px] font-medium cursor-pointer"
                    >
                      Delete Zoom
                    </button>
                  </div>
                </div>
              ) : selectedClip.kind === "overlay" ? (
                <div className="space-y-3">
                  <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-200">
                    <strong>100% Direct Control:</strong> Drag objek langsung di Preview atau tarik
                    4 titik sudut kuning untuk resize!
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div>
                      <span className="text-slate-400">Start (detik)</span>
                      <input
                        type="number"
                        step={0.1}
                        min={0}
                        value={Number(selectedClip.startTime.toFixed(2))}
                        onChange={(e) => updateClip(selectedClip.id, { startTime: Math.max(0, Number(e.target.value)) })}
                        className="mt-1 w-full bg-[#141926] border border-[#242d45] rounded px-2 py-1 text-xs text-white"
                      />
                    </div>
                    <div>
                      <span className="text-slate-400">Duration (detik)</span>
                      <input
                        type="number"
                        step={0.1}
                        min={0.3}
                        value={Number((selectedClip.sourceEnd - selectedClip.sourceStart).toFixed(2))}
                        onChange={(e) =>
                          updateClip(selectedClip.id, {
                            sourceEnd: selectedClip.sourceStart + Math.max(0.3, Number(e.target.value)),
                          })
                        }
                        className="mt-1 w-full bg-[#141926] border border-[#242d45] rounded px-2 py-1 text-xs text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] uppercase text-slate-500 font-semibold">
                      Primary Text / Shortcut (mis. Ctrl + S)
                    </label>
                    <input
                      value={selectedClip.overlayText ?? ""}
                      onChange={(e) =>
                        updateClip(selectedClip.id, {
                          overlayText: e.target.value,
                          name: e.target.value.slice(0, 24) || "Overlay",
                        })
                      }
                      className="mt-1 w-full bg-[#141926] border border-[#242d45] rounded px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase text-slate-500 font-semibold">
                      Subtitle / Checklist Items (pisahkan dengan |)
                    </label>
                    <textarea
                      rows={2}
                      value={selectedClip.overlaySubtitle ?? ""}
                      onChange={(e) =>
                        updateClip(selectedClip.id, { overlaySubtitle: e.target.value })
                      }
                      placeholder="Misal: Langkah 1|Langkah 2|Langkah 3"
                      className="mt-1 w-full bg-[#141926] border border-[#242d45] rounded px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] uppercase text-slate-500 font-semibold">
                        Template Style
                      </label>
                      <select
                        value={selectedClip.overlayStyle ?? "title"}
                        onChange={(e) =>
                          updateClip(selectedClip.id, {
                            overlayStyle: e.target.value as OverlayStyle,
                          })
                        }
                        className="mt-1 w-full bg-[#141926] border border-[#242d45] rounded px-2 py-1.5 text-xs text-white"
                      >
                        <option value="highlight-box">Highlight Box</option>
                        <option value="arrow">Pointer Arrow</option>
                        <option value="keycap">Shortcut Keycap</option>
                        <option value="title">Kinetic Title</option>
                        <option value="lower-third">Lower Third</option>
                        <option value="callout">Callout Pill</option>
                        <option value="stat-counter">Stat Counter</option>
                        <option value="step-list">Step Checklist</option>
                        <option value="behind-subject">Behind Subject</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] uppercase text-slate-500 font-semibold">
                        Accent Color
                      </label>
                      <input
                        type="color"
                        value={selectedClip.overlayColor || "#38bdf8"}
                        onChange={(e) =>
                          updateClip(selectedClip.id, { overlayColor: e.target.value })
                        }
                        className="mt-1 w-full h-8 rounded bg-transparent cursor-pointer"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div>
                      <span className="text-slate-400">Pos X ({Math.round((selectedClip.overlayX ?? 0.5) * 100)}%)</span>
                      <input
                        type="range"
                        min={0.04}
                        max={0.96}
                        step={0.01}
                        value={selectedClip.overlayX ?? 0.5}
                        onChange={(e) => updateClip(selectedClip.id, { overlayX: Number(e.target.value) })}
                        className="w-full accent-sky-400"
                      />
                    </div>
                    <div>
                      <span className="text-slate-400">Pos Y ({Math.round((selectedClip.overlayY ?? 0.5) * 100)}%)</span>
                      <input
                        type="range"
                        min={0.04}
                        max={0.96}
                        step={0.01}
                        value={selectedClip.overlayY ?? 0.5}
                        onChange={(e) => updateClip(selectedClip.id, { overlayY: Number(e.target.value) })}
                        className="w-full accent-sky-400"
                      />
                    </div>
                    <div>
                      <span className="text-slate-400">Scale ({(selectedClip.overlayScale ?? 1).toFixed(2)}x)</span>
                      <input
                        type="range"
                        min={0.4}
                        max={2.6}
                        step={0.05}
                        value={selectedClip.overlayScale ?? 1}
                        onChange={(e) => updateClip(selectedClip.id, { overlayScale: Number(e.target.value) })}
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div>
                      <span className="text-slate-400">Rotation ({Math.round(selectedClip.overlayRotation ?? 0)}°)</span>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={2}
                        value={selectedClip.overlayRotation ?? 0}
                        onChange={(e) => updateClip(selectedClip.id, { overlayRotation: Number(e.target.value) })}
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div>
                      <span className="text-slate-400">Opacity ({Math.round((selectedClip.opacity ?? 1) * 100)}%)</span>
                      <input
                        type="range"
                        min={0.1}
                        max={1.0}
                        step={0.05}
                        value={selectedClip.opacity ?? 1}
                        onChange={(e) => updateClip(selectedClip.id, { opacity: Number(e.target.value) })}
                        className="w-full accent-sky-400"
                      />
                    </div>
                    {selectedClip.overlayStyle === "highlight-box" && (
                      <div>
                        <span className="text-slate-400">Box W/H</span>
                        <div className="flex gap-1 mt-0.5">
                          <input
                            type="range"
                            min={0.06}
                            max={0.9}
                            step={0.02}
                            value={selectedClip.overlayW ?? 0.25}
                            onChange={(e) => updateClip(selectedClip.id, { overlayW: Number(e.target.value) })}
                            className="w-1/2 accent-amber-400"
                          />
                          <input
                            type="range"
                            min={0.05}
                            max={0.8}
                            step={0.02}
                            value={selectedClip.overlayH ?? 0.14}
                            onChange={(e) => updateClip(selectedClip.id, { overlayH: Number(e.target.value) })}
                            className="w-1/2 accent-amber-400"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1e2436]">
                    <button
                      onClick={() => duplicateClip(selectedClip.id)}
                      className="py-1.5 rounded bg-[#161c2b] hover:bg-[#1f283d] border border-[#25304a] text-sky-300 text-[11px] font-medium cursor-pointer"
                    >
                      Duplicate (Ctrl+D)
                    </button>
                    <button
                      onClick={() => deleteClip(selectedClip.id)}
                      className="py-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-[11px] font-medium cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-300">Volume</span>
                      <span className="font-mono text-sky-400">
                        {Math.round(selectedClip.volume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={selectedClip.volume}
                      onChange={(e) =>
                        updateClip(selectedClip.id, { volume: Number(e.target.value) })
                      }
                      className="w-full accent-sky-500"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-300">Playback Speed</span>
                      <span className="font-mono text-sky-400">{selectedClip.speed.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={4}
                      step={0.05}
                      value={selectedClip.speed}
                      onPointerDown={() => useEditorStore.getState().snapshot()}
                      onChange={(e) =>
                        updateClip(selectedClip.id, { speed: Number(e.target.value) })
                      }
                      className="w-full accent-sky-500"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">
                      Speed per klip. Untuk memperlambat/mempercepat <em>sebagian</em> klip secara non-destruktif, gunakan
                      tombol <strong>Speed</strong> di toolbar Timeline (region).
                    </p>
                  </div>

                  {/* Color Key / Chroma Key (Hapus Background) */}
                  {(selectedClip.kind === "video" || selectedClip.kind === "broll") && (
                    <div className="pt-2 border-t border-[#1e2436] space-y-2">
                      <label className="flex items-center justify-between cursor-pointer">
                        <span className="text-[10px] uppercase text-slate-400 font-semibold">
                          Color Key (Hapus Background)
                        </span>
                        <input
                          type="checkbox"
                          checked={!!selectedClip.colorKeyEnabled}
                          onChange={(e) => {
                            useEditorStore.getState().snapshot();
                            updateClip(selectedClip.id, {
                              colorKeyEnabled: e.target.checked,
                              colorKeyColor: selectedClip.colorKeyColor ?? "#00ff00",
                              colorKeySimilarity: selectedClip.colorKeySimilarity ?? 0.25,
                              colorKeyBlend: selectedClip.colorKeyBlend ?? 0.1,
                            });
                          }}
                          className="accent-emerald-500"
                        />
                      </label>
                      {selectedClip.colorKeyEnabled && (
                        <div className="space-y-2 p-2.5 rounded-lg bg-[#0c101a] border border-[#1e2638]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-300">Warna Kunci</span>
                            <div className="flex items-center gap-1">
                              {[
                                { label: "Hijau", hex: "#00ff00" },
                                { label: "Hitam", hex: "#000000" },
                                { label: "Biru", hex: "#0000ff" },
                              ].map((preset) => (
                                <button
                                  key={preset.hex}
                                  type="button"
                                  onClick={() => updateClip(selectedClip.id, { colorKeyColor: preset.hex })}
                                  className={`px-1.5 py-0.5 rounded text-[9px] border cursor-pointer ${
                                    (selectedClip.colorKeyColor ?? "#00ff00").toLowerCase() === preset.hex
                                      ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                                      : "bg-[#151b2a] border-[#26314a] text-slate-300 hover:border-slate-500"
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              ))}
                              <input
                                type="color"
                                value={selectedClip.colorKeyColor ?? "#00ff00"}
                                onChange={(e) => updateClip(selectedClip.id, { colorKeyColor: e.target.value })}
                                className="w-6 h-5 rounded bg-transparent border border-[#26314a] cursor-pointer"
                                title="Pilih warna background"
                              />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between text-[10px] mb-0.5">
                              <span className="text-slate-400">Similarity (Toleransi)</span>
                              <span className="font-mono text-emerald-300">
                                {Math.round((selectedClip.colorKeySimilarity ?? 0.25) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.01}
                              max={0.6}
                              step={0.01}
                              value={selectedClip.colorKeySimilarity ?? 0.25}
                              onChange={(e) =>
                                updateClip(selectedClip.id, { colorKeySimilarity: Number(e.target.value) })
                              }
                              className="w-full accent-emerald-500"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[10px] mb-0.5">
                              <span className="text-slate-400">Blend (Kehalusan Tepi)</span>
                              <span className="font-mono text-emerald-300">
                                {Math.round((selectedClip.colorKeyBlend ?? 0.1) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.0}
                              max={0.5}
                              step={0.01}
                              value={selectedClip.colorKeyBlend ?? 0.1}
                              onChange={(e) =>
                                updateClip(selectedClip.id, { colorKeyBlend: Number(e.target.value) })
                              }
                              className="w-full accent-emerald-500"
                            />
                          </div>
                          <p className="text-[9px] text-slate-500">
                            Tips: Taruh klip stopwatch/green screen di track <strong>B-Roll</strong> di atas video utama, lalu aktifkan Color Key.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Smart Auto-Zoom Keyframes */}
                  <div className="pt-2 border-t border-[#1e2436] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase text-slate-400 font-semibold flex items-center gap-1">
                        <ZoomIn className="w-3 h-3 text-sky-400" /> Auto-Zoom Keyframes (
                        {selectedClip.zoomKeyframes.length})
                      </span>
                      <button
                        onClick={() => applyAutoZoomPreset(selectedClip.id)}
                        className="text-[10px] text-sky-400 hover:underline cursor-pointer"
                      >
                        Auto Preset
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500">
                      Tips: <strong>Shift + Klik</strong> langsung di Preview Video untuk menaruh
                      titik fokus zoom!
                    </p>
                    <button
                      onClick={() => onEnhanceStudioSound(selectedClip.id)}
                      disabled={isEnhancingAudio}
                      className="w-full py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      {isEnhancingAudio ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Memproses Studio Sound...</span>
                        </>
                      ) : (
                        <>
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>1-Click Studio Sound Enhance (Denoise + EQ)</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={() =>
                        addZoomKeyframe(selectedClip.id, {
                          time: Math.max(
                            0,
                            Number((useEditorStore.getState().playhead - selectedClip.startTime).toFixed(2))
                          ),
                          scale: 1.45,
                          x: 0.5,
                          y: 0.5,
                        })
                      }
                      className="w-full py-1.5 rounded bg-[#161c2b] hover:bg-[#1f283d] border border-[#25304a] text-[11px] text-sky-300 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add 1.45x Zoom at Playhead
                    </button>

                    {selectedClip.zoomKeyframes.length > 0 && (
                      <div className="space-y-1 max-h-32 overflow-y-auto">
                        {selectedClip.zoomKeyframes.map((z) => (
                          <div
                            key={z.id}
                            className="flex items-center justify-between px-2 py-1 rounded bg-[#0e121c] border border-[#20283d] text-[10px]"
                          >
                            <span className="font-mono text-slate-300">
                              t={z.time.toFixed(1)}s • <strong className="text-sky-400">{z.scale}x</strong>{" "}
                              ({Math.round(z.x * 100)}%,{Math.round(z.y * 100)}%)
                            </span>
                            <button
                              onClick={() => removeZoomKeyframe(selectedClip.id, z.id)}
                              className="text-slate-500 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Phase 3 Local AI Filters */}
                  <div className="pt-2 border-t border-[#1e2436] space-y-2">
                    <div className="text-[10px] uppercase text-slate-500 font-semibold">
                      AI Video Filters (Local ONNX Flags)
                    </div>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-[#141926] border border-[#222b40] cursor-pointer">
                      <span className="flex items-center gap-1.5 text-slate-200">
                        <Sparkles className="w-3.5 h-3.5 text-fuchsia-400" />
                        Rotoscoping (RVM)
                      </span>
                      <input
                        type="checkbox"
                        checked={selectedClip.rotoscopeEnabled}
                        onChange={(e) =>
                          updateClip(selectedClip.id, { rotoscopeEnabled: e.target.checked })
                        }
                        className="accent-fuchsia-500"
                      />
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-[#141926] border border-[#222b40] cursor-pointer">
                      <span className="flex items-center gap-1.5 text-slate-200">
                        <Eye className="w-3.5 h-3.5 text-cyan-400" />
                        Eye Contact Correction
                      </span>
                      <input
                        type="checkbox"
                        checked={selectedClip.gazeCorrectionEnabled}
                        onChange={(e) =>
                          updateClip(selectedClip.id, { gazeCorrectionEnabled: e.target.checked })
                        }
                        className="accent-cyan-500"
                      />
                    </label>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </aside>
  );
};
