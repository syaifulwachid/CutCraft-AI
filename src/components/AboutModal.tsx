import React from "react";
import {
  ExternalLink,
  Github,
  Globe,
  Linkedin,
  Mail,
  MessageCircle,
  Scissors,
  Send,
  Sparkles,
  X,
  Youtube,
} from "lucide-react";
import { openExternalUrl } from "../lib/tauriBridge";

interface AboutModalProps {
  onClose: () => void;
}

const ECOSYSTEM_URL =
  "https://syaifulwachid.github.io/Production-Landing-Page-FTTH-Design-Planner-v3.6.9/#ekosistem";

const PRO_PRODUCTS = [
  {
    name: "FTTH Design Planner v3.6.9",
    badge: "PRO Suite",
    desc: "Solusi perencanaan & desain jaringan FTTH profesional terintegrasi.",
  },
  {
    name: "KMZ To HPDB & BOQ Converter v4.5 PRO",
    badge: "PRO Tool",
    desc: "Konversi otomatis file KMZ menjadi HPDB & BOQ secara akurat dan cepat.",
  },
  {
    name: "RadialMenu Setup v1.39.0",
    badge: "Productivity",
    desc: "Menu produktivitas radial cepat untuk mempercepat alur kerja Windows & CAD.",
  },
];

const AI_SUITE = [
  "1. Auto Rough Cut",
  "2. Smart B-Roll + yt-dlp",
  "3. HTML Motion Graphics",
  "4. Storyboard (Accept/Revise)",
  "5. Reverse Style Cloner",
  "6. Screen Rec + Auto-Zoom",
  "7. Eye Contact Correction",
  "8. RVM ONNX Rotoscoping",
  "9. Local SFX + Auto-Sync",
  "10. Mood BGM + Feedback",
];

const CONTACTS = [
  { label: "Ecosystem Website", url: ECOSYSTEM_URL, icon: Globe, accent: "text-sky-300" },
  { label: "GitHub", url: "https://github.com/syaifulwachid", icon: Github, accent: "text-slate-200" },
  {
    label: "LinkedIn",
    url: "https://www.linkedin.com/in/syaiful-wachid-5373n/",
    icon: Linkedin,
    accent: "text-blue-400",
  },
  {
    label: "YouTube Playlist",
    url: "https://www.youtube.com/playlist?list=PLLr975-jxOLU",
    icon: Youtube,
    accent: "text-rose-400",
  },
  {
    label: "Email",
    url: "mailto:syaiful.wachid@gmail.com",
    icon: Mail,
    accent: "text-amber-300",
  },
  {
    label: "WhatsApp (082230696953)",
    url: "https://wa.me/6282230696953",
    icon: MessageCircle,
    accent: "text-emerald-400",
  },
  {
    label: "Telegram",
    url: "https://t.me/+6282230696953",
    icon: Send,
    accent: "text-cyan-300",
  },
];

export const AboutModal: React.FC<AboutModalProps> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#111521] border border-[#252e45] rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#1f273b] bg-gradient-to-r from-[#131829] via-[#171d32] to-[#131829] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 via-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <Scissors className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">
                CutCraft <span className="text-sky-400">AI</span>{" "}
                <span className="text-xs font-mono font-normal text-slate-400">v0.1.0</span>
              </h2>
              <p className="text-[11px] text-slate-300">
                Offline AI-Native Video Editor & Screen Tutorial Maker
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#1e263b] text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto text-xs">
          {/* Developer Identity Card */}
          <div className="p-4 rounded-xl bg-[#0d1019] border border-[#222b40] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-sky-400 font-semibold">
                  Developer Profile
                </div>
                <div className="text-base font-bold text-white mt-0.5">Syaiful Wachid</div>
                <div className="text-xs text-slate-300 font-medium">
                  Lead Founder, SWD Soft Developer
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/35 text-indigo-200 text-[10px] font-semibold">
                SWD Soft Developer
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {CONTACTS.map((c) => {
                const Icon = c.icon;
                return (
                  <button
                    key={c.label}
                    onClick={() => openExternalUrl(c.url)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#151b2a] hover:bg-[#1e263c] border border-[#252f46] text-[11px] text-slate-200 transition cursor-pointer"
                  >
                    <Icon className={`w-3.5 h-3.5 ${c.accent}`} />
                    <span>{c.label}</span>
                    <ExternalLink className="w-2.5 h-2.5 text-slate-500" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Flagship Paid / PRO Ecosystem Products Showcase */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>SWD Soft Developer — PRO Ecosystem Products</span>
              </div>
              <button
                onClick={() => openExternalUrl(ECOSYSTEM_URL)}
                className="text-[11px] text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>Kunjungi Ekosistem</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {PRO_PRODUCTS.map((prod) => (
                <button
                  key={prod.name}
                  onClick={() => openExternalUrl(ECOSYSTEM_URL)}
                  className="p-3 rounded-xl bg-gradient-to-b from-[#151b2b] to-[#101421] hover:from-[#1b2338] hover:to-[#131929] border border-[#252f47] hover:border-sky-500/50 text-left flex flex-col justify-between gap-2 transition cursor-pointer group"
                >
                  <div>
                    <span className="inline-block px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[9px] font-semibold">
                      {prod.badge}
                    </span>
                    <div className="text-xs font-bold text-white mt-1.5 group-hover:text-sky-300 transition">
                      {prod.name}
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1 leading-relaxed">{prod.desc}</p>
                  </div>
                  <div className="text-[10px] text-sky-400 font-medium flex items-center gap-1">
                    <span>Pelajari Lebih Lanjut</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 10-Repo AI Suite (moved here from the media panel) */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>10-Repo AI Suite (10/10 Aktif)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {AI_SUITE.map((m) => (
                <div
                  key={m}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#0d1019] border border-[#222b40] text-[11px]"
                >
                  <span className="text-slate-300">{m}</span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-medium">
                    Active
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#1f273b] bg-[#0d1018] flex items-center justify-between text-[11px] text-slate-400">
          <span>Copyright © 2026 Syaiful Wachid — SWD Soft Developer</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#192030] hover:bg-[#222b40] text-xs text-slate-200 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
