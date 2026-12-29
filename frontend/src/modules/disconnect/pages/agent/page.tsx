"use client";

import dynamic from "next/dynamic";
const AgentManifestExplorer = dynamic(() => import("@disconnect/components/AgentManifestExplorer"), { ssr: false });
const LayerInspector = dynamic(() => import("@disconnect/components/LayerInspector"), { ssr: false });
import { Bot, Layers } from "lucide-react";
import { useState } from "react";

const TABS = [
  { id: "manifest",  label: "Manifest",        icon: Bot,    description: "Actions, systems, rules, and coverage" },
  { id: "layers",    label: "Layer Inspector",  icon: Layers, description: "Pre-flight health check for each layer" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function AgentExplorerPage() {
  const [activeTab, setActiveTab] = useState<TabId>("manifest");

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-3">
          <Bot className="w-7 h-7 text-blue-600" />
          Agent Explorer
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Inspect agent capabilities, process steps, rules, and layer health similar to a Swagger page for your AI agent.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-sky-50 border border-sky-200 rounded-xl p-1 w-fit">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                isActive
                  ? "bg-white text-blue-600 shadow-sm border border-sky-200"
                  : "text-slate-500 hover:text-slate-700 hover:bg-white/50"
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab description */}
      <p className="text-xs text-slate-400 -mt-4">
        {TABS.find((t) => t.id === activeTab)?.description}
      </p>

      {/* Tab content */}
      {activeTab === "manifest" && <AgentManifestExplorer />}
      {activeTab === "layers"   && <LayerInspector />}
    </div>
  );
}
