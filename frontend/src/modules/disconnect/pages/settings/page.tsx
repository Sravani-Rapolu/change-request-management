"use client";

import { useAppStore } from "@disconnect/store";
import { ROLE_LABELS, ROLE_PERMISSIONS } from "@disconnect/types";
import { Settings, User, Shield, Key, Monitor } from "lucide-react";

export default function SettingsPage() {
  const { currentUser } = useAppStore();

  if (!currentUser) return null;

  const permissions = ROLE_PERMISSIONS[currentUser.role];

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-3">
          <Settings className="w-7 h-7 text-blue-600" />
          Settings
        </h1>
        <p className="text-sm text-slate-500 mt-1">Account settings, role permissions, and system configuration</p>
      </div>

      {/* Profile Section */}
      <div className="bg-white border border-sky-200 rounded-xl p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
          <User className="w-5 h-5 text-blue-600" />
          User Profile
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-slate-500 block mb-1">Name</label>
            <p className="text-sm text-slate-900 bg-sky-50/50 border border-sky-200 rounded-lg px-3 py-2.5">
              {currentUser.name}
            </p>
          </div>
          <div>
            <label className="text-xs text-slate-500 block mb-1">Email</label>
            <p className="text-sm text-slate-900 bg-sky-50/50 border border-sky-200 rounded-lg px-3 py-2.5">
              {currentUser.email}
            </p>
          </div>
          <div>
            <label className="text-xs text-slate-500 block mb-1">Role</label>
            <p className="text-sm text-slate-900 bg-sky-50/50 border border-sky-200 rounded-lg px-3 py-2.5">
              {ROLE_LABELS[currentUser.role]}
            </p>
          </div>
          <div>
            <label className="text-xs text-slate-500 block mb-1">Team</label>
            <p className="text-sm text-slate-900 bg-sky-50/50 border border-sky-200 rounded-lg px-3 py-2.5">
              {currentUser.team}
            </p>
          </div>
        </div>
      </div>

      {/* Permissions Section */}
      <div className="bg-white border border-sky-200 rounded-xl p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
          <Shield className="w-5 h-5 text-emerald-500" />
          Role Permissions (RBAC)
        </h2>
        <div className="flex flex-wrap gap-2">
          {permissions.map((perm) => (
            <span
              key={perm}
              className="px-3 py-1.5 text-xs font-medium bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg"
            >
              {perm.replace(/_/g, " ")}
            </span>
          ))}
        </div>
      </div>

      {/* System Integrations */}
      <div className="bg-white border border-sky-200 rounded-xl p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
          <Monitor className="w-5 h-5 text-blue-600" />
          System Integrations
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { name: "FUSION", status: "connected", color: "emerald" },
            { name: "SWIFT", status: "connected", color: "emerald" },
            { name: "PIPELINE", status: "connected", color: "emerald" },
            { name: "EON", status: "connected", color: "emerald" },
          ].map((sys) => (
            <div key={sys.name} className="bg-sky-50/50 border border-sky-200 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className={`w-2 h-2 rounded-full bg-${sys.color}-500`} />
                <span className="font-semibold text-slate-900 text-sm">{sys.name}</span>
              </div>
              <p className={`text-xs text-${sys.color}-600 capitalize`}>{sys.status}</p>
            </div>
          ))}
        </div>
      </div>

      {/* AI Configuration */}
      <div className="bg-white border border-sky-200 rounded-xl p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
          <Key className="w-5 h-5 text-purple-500" />
          AI Agent Configuration
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-sky-50/50 border border-sky-200 rounded-xl p-4">
            <p className="text-sm font-medium text-slate-900">CopilotKit Backend</p>
            <p className="text-xs text-slate-500 mt-1">LangGraph Agent Orchestration</p>
            <div className="flex items-center gap-2 mt-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="text-xs text-emerald-600">Active</span>
            </div>
          </div>
          <div className="bg-sky-50/50 border border-sky-200 rounded-xl p-4">
            <p className="text-sm font-medium text-slate-900">Validation Agent</p>
            <p className="text-xs text-slate-500 mt-1">Multi-system circuit validation</p>
            <div className="flex items-center gap-2 mt-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="text-xs text-emerald-600">Active</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
