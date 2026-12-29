"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Clipboard, Edit3, Eye, MessageSquare, Plus, Search, Send,
  Trash2, Undo2, X,
} from "lucide-react";
import type { AgentCatalogEntry, AgentCatalogFilter } from "@/modules/agent-catalog/types";
import { useCheckRole } from "@disconnect/hooks/useIsAdmin";
import { useAuthStore } from "@disconnect/store/authStore";
import AgentDetailModal from "@/modules/agent-catalog/components/AgentDetailModal";
import AgentRegistrationModal from "@/modules/agent-catalog/components/AgentRegistrationModal";
import agentCatalogService from "@/modules/agent-catalog/services/agentCatalogService";
import useLockBodyScroll from "@/shared/hooks/useLockBodyScroll";

type CatalogRole = "admin" | "user";
type ReviewAction = "Approve" | "Reject" | "Request Changes";
type CardAction = "Submit for review" | "Delete" | "Withdraw" | "Clone";
type DetailStatus = "loading" | "loaded" | "error";
type Notice = { type: "success" | "error"; message: string };
type PendingCardAction = { action: CardAction; agent: AgentCatalogEntry };
type ChipStyle = { idle: string; active: string; count: string; dot: string };

const USER_FILTERS: AgentCatalogFilter[] = [
  "All", "My Agents", "Pending Approval", "Approved", "Active",
  "Deactivated", "Rejected", "Changes Requested", "Draft",
];
const ADMIN_FILTERS: AgentCatalogFilter[] = [
  "All", "My Agents", "Pending Review", "Approved", "Active", "Deactivated", "Rejected",
];

const STATUS_BADGE_CLASS: Record<AgentCatalogEntry["status"], string> = {
  Draft: "border-slate-200 bg-slate-100 text-slate-600",
  "Pending Approval": "border-amber-200 bg-amber-50 text-amber-700",
  Approved: "border-cyan-200 bg-cyan-50 text-cyan-700",
  Active: "border-emerald-200 bg-emerald-50 text-emerald-700",
  Deactivated: "border-slate-200 bg-slate-100 text-slate-600",
  Rejected: "border-red-200 bg-red-50 text-red-700",
  "Changes Requested": "border-orange-200 bg-orange-50 text-orange-700",
  Archived: "border-slate-200 bg-slate-100 text-slate-500",
  Published: "border-emerald-200 bg-emerald-50 text-emerald-700",
  Pilot: "border-amber-200 bg-amber-50 text-amber-700",
  Production: "border-emerald-200 bg-emerald-50 text-emerald-700",
};
const STATUS_ACCENT_CLASS: Record<AgentCatalogEntry["status"], string> = {
  Draft: "bg-slate-400", "Pending Approval": "bg-amber-500", Approved: "bg-cyan-500",
  Active: "bg-emerald-500", Deactivated: "bg-slate-500", Rejected: "bg-red-500",
  "Changes Requested": "bg-orange-500", Archived: "bg-slate-400",
  Published: "bg-emerald-500", Pilot: "bg-amber-500", Production: "bg-emerald-500",
};
const DEFAULT_CHIP: ChipStyle = {
  idle: "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
  active: "border-slate-700 bg-slate-700 text-white shadow-sm",
  count: "bg-slate-100 text-slate-600", dot: "bg-slate-400",
};
const FILTER_STYLE: Partial<Record<AgentCatalogFilter, ChipStyle>> = {
  All: { idle: "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100", active: "border-blue-600 bg-blue-600 text-white shadow-sm shadow-blue-200", count: "bg-blue-100 text-blue-700", dot: "bg-blue-500" },
  "My Agents": { idle: "border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100", active: "border-violet-600 bg-violet-600 text-white shadow-sm shadow-violet-200", count: "bg-violet-100 text-violet-700", dot: "bg-violet-500" },
  "Pending Review": { idle: "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100", active: "border-amber-500 bg-amber-500 text-white shadow-sm shadow-amber-200", count: "bg-amber-100 text-amber-700", dot: "bg-amber-500" },
  "Pending Approval": { idle: "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100", active: "border-amber-500 bg-amber-500 text-white shadow-sm shadow-amber-200", count: "bg-amber-100 text-amber-700", dot: "bg-amber-500" },
  Approved: { idle: "border-cyan-200 bg-cyan-50 text-cyan-700 hover:bg-cyan-100", active: "border-cyan-600 bg-cyan-600 text-white shadow-sm shadow-cyan-200", count: "bg-cyan-100 text-cyan-700", dot: "bg-cyan-500" },
  Active: { idle: "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100", active: "border-emerald-600 bg-emerald-600 text-white shadow-sm shadow-emerald-200", count: "bg-emerald-100 text-emerald-700", dot: "bg-emerald-500" },
  Deactivated: { idle: "border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200", active: "border-slate-700 bg-slate-700 text-white shadow-sm", count: "bg-white text-slate-600", dot: "bg-slate-500" },
  Rejected: { idle: "border-red-200 bg-red-50 text-red-700 hover:bg-red-100", active: "border-red-600 bg-red-600 text-white shadow-sm shadow-red-200", count: "bg-red-100 text-red-700", dot: "bg-red-500" },
  "Changes Requested": { idle: "border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100", active: "border-orange-600 bg-orange-600 text-white shadow-sm shadow-orange-200", count: "bg-orange-100 text-orange-700", dot: "bg-orange-500" },
  Draft: DEFAULT_CHIP,
};

const norm = (v?: string | null) => (v ?? "").trim().toLowerCase();
const sameUser = (v: string | undefined, user: string) => Boolean(v) && norm(v) === norm(user);
const isOwner = (a: AgentCatalogEntry, user: string) => sameUser(a.created_by, user);
const isMyAgent = (a: AgentCatalogEntry, user: string) => sameUser(a.created_by, user) || sameUser(a.owner, user) || sameUser(a.businessOwner, user);
const isLive = (s: AgentCatalogEntry["status"]) => s === "Active" || s === "Published" || s === "Production";
const formatDate = (value?: string) => {
  if (!value) return "Not recorded";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "Not recorded" : new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(d);
};
const matchesFilter = (a: AgentCatalogEntry, f: AgentCatalogFilter, user: string) => {
  if (f === "All") return true;
  if (f === "My Agents") return isMyAgent(a, user);
  if (f === "Pending Review" || f === "Pending Approval") return a.status === "Pending Approval";
  return a.status === f;
};

function createDraftRevision(agent: AgentCatalogEntry, user: string): AgentCatalogEntry {
  const now = new Date().toISOString();
  return { ...agent, id: `${agent.id}-draft-${Date.now()}`, status: "Draft", versionOf: agent.id,
    lineageId: agent.lineageId ?? agent.id, previousVersionId: undefined, approvalComment: undefined,
    published: false, created_by: user, updated_at: now, lastUpdated: now };
}
function cloneAgent(agent: AgentCatalogEntry, user: string): AgentCatalogEntry {
  const now = new Date().toISOString();
  return { ...agent, id: `${agent.id}-clone-${Date.now()}`, name: `${agent.name} (Copy)`, status: "Draft",
    created_by: user, updated_at: now, lastUpdated: now, approvalComment: undefined, versionOf: undefined,
    previousVersionId: undefined, lineageId: undefined, published: false,
    activities: [{ label: "Cloned", date: now, status: "current" }] };
}

function ConfirmModal({ action, agent, processing, onCancel, onConfirm }: {
  action: CardAction; agent: AgentCatalogEntry; processing: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm" onClick={processing ? undefined : onCancel}>
    <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
      <h2 className="text-lg font-bold text-slate-900">Confirm {action}</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">Are you sure you want to {action.toLowerCase()} <strong>{agent.name}</strong>?</p>
      <div className="mt-5 flex justify-end gap-2"><button disabled={processing} onClick={onCancel} className="h-9 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700">Cancel</button><button disabled={processing} onClick={onConfirm} className={`h-9 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-60 ${action === "Delete" ? "bg-red-600" : "bg-blue-600"}`}>{processing ? "Processing..." : "Confirm"}</button></div>
    </div>
  </div>;
}
function CommentsModal({ agent, onClose }: { agent: AgentCatalogEntry; onClose: () => void }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" onClick={onClose}><div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}><div className="flex justify-between"><div><h2 className="text-lg font-bold">Review comments</h2><p className="mt-1 text-xs text-slate-500">{agent.name}</p></div><button onClick={onClose}><X className="h-4 w-4" /></button></div><p className="mt-4 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{agent.approvalComment?.trim() || "No comments were recorded."}</p></div></div>;
}
function ReviewDrawer({ agent, loading, processing, onClose, onAction }: { agent: AgentCatalogEntry; loading: boolean; processing: boolean; onClose: () => void; onAction: (a: ReviewAction, c: string) => void }) {
  const [comment, setComment] = useState(""); const [error, setError] = useState(false);
  const reject = () => { if (!comment.trim()) return setError(true); onAction("Reject", comment); };
  return <div className="fixed inset-0 z-50 bg-slate-950/35" onClick={loading || processing ? undefined : onClose}><aside className="absolute inset-y-0 right-0 flex w-full max-w-lg flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}><div className="flex items-center justify-between border-b px-5 py-4"><div><p className="text-xs font-bold uppercase tracking-wider text-amber-600">Admin review</p><h2 className="mt-1 text-lg font-bold">{agent.name}</h2></div><button onClick={onClose}><X className="h-5 w-5" /></button></div><div className="flex-1 overflow-y-auto p-5">{loading && <p className="mb-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-700">Loading full details...</p>}<p className="text-sm leading-6 text-slate-700">{agent.description || "No description recorded."}</p><dl className="mt-5 grid grid-cols-2 gap-4 text-sm"><div><dt className="text-slate-500">Owner</dt><dd className="font-semibold">{agent.businessOwner ?? agent.owner ?? agent.team}</dd></div><div><dt className="text-slate-500">Submitted by</dt><dd className="font-semibold">{agent.created_by ?? "Not recorded"}</dd></div></dl><textarea rows={4} value={comment} onChange={(e) => { setComment(e.target.value); setError(false); }} placeholder="Add review comments" className={`mt-6 w-full rounded-xl border p-3 text-sm outline-none focus:ring-2 ${error ? "border-red-300 focus:ring-red-200" : "border-slate-200 focus:ring-blue-200"}`} />{error && <p className="mt-1 text-xs text-red-600">Comment is required for rejection.</p>}</div><div className="flex gap-2 border-t p-5"><button disabled={processing} onClick={() => onAction("Approve", comment)} className="h-9 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white">Approve</button><button disabled={processing} onClick={() => onAction("Request Changes", comment)} className="h-9 rounded-lg border border-blue-200 px-3 text-sm font-semibold text-blue-700">Request changes</button><button disabled={processing} onClick={reject} className="h-9 rounded-lg border border-red-200 px-3 text-sm font-semibold text-red-700">Reject</button></div></aside></div>;
}

export default function AgentCatalog({ role: roleOverride }: { role?: CatalogRole }) {
  const [agents, setAgents] = useState<AgentCatalogEntry[]>([]);
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<AgentCatalogFilter>("All");
  const [selectedAgent, setSelectedAgent] = useState<AgentCatalogEntry | null>(null);
  const [detailStatus, setDetailStatus] = useState<DetailStatus>("loading");
  const [showRegistration, setShowRegistration] = useState(false);
  const [editingAgent, setEditingAgent] = useState<AgentCatalogEntry | null>(null);
  const [reviewAgent, setReviewAgent] = useState<AgentCatalogEntry | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [commentAgent, setCommentAgent] = useState<AgentCatalogEntry | null>(null);
  const [pendingCardAction, setPendingCardAction] = useState<PendingCardAction | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [editLoadingId, setEditLoadingId] = useState<string | null>(null);
  const [activationLoadingId, setActivationLoadingId] = useState<string | null>(null);
  const [activationError, setActivationError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const account = useAuthStore((s) => s.account); const { role: authRole } = useCheckRole();
  const role = roleOverride ?? (authRole === "user" ? "user" : "admin");
  const user = account?.displayName ?? account?.email ?? "Current user";
  const filters = role === "admin" ? ADMIN_FILTERS : USER_FILTERS;
  useLockBodyScroll(Boolean(selectedAgent || showRegistration || reviewAgent || commentAgent || pendingCardAction));

  useEffect(() => { let cancelled = false; (async () => { setCatalogLoading(true); try { const data = await agentCatalogService.getAgents(); if (!cancelled) setAgents(data); } catch (e) { console.error(e); if (!cancelled) setNotice({ type: "error", message: "Unable to load the Agent Catalog." }); } finally { if (!cancelled) setCatalogLoading(false); } })(); return () => { cancelled = true; }; }, []);
  const counts = useMemo(() => new Map(filters.map((f) => [f, agents.filter((a) => matchesFilter(a, f, user)).length])), [agents, filters, user]);
  const filteredAgents = useMemo(() => { const q = search.trim().toLowerCase(); return agents.filter((a) => matchesFilter(a, activeFilter, user) && (!q || [a.name, a.description, a.domain, a.team, a.owner, a.owningTeam, a.businessOwner, a.created_by].some((v) => v?.toLowerCase().includes(q)))); }, [agents, search, activeFilter, user]);
  const replaceAgent = (updated: AgentCatalogEntry) => setAgents((list) => list.map((a) => a.id === updated.id ? { ...a, ...updated } : a));

  const openAgent = async (agent: AgentCatalogEntry) => { if (role === "admin" && agent.status === "Pending Approval") { setReviewAgent(agent); setReviewLoading(true); try { const d = await agentCatalogService.getAgentBriefDetail(agent.name); if (d) { setReviewAgent(d); replaceAgent(d); } } finally { setReviewLoading(false); } return; } setSelectedAgent(agent); setDetailStatus("loading"); try { const d = await agentCatalogService.getAgentBriefDetail(agent.name); if (!d) return setDetailStatus("error"); setSelectedAgent(d); replaceAgent(d); setDetailStatus("loaded"); } catch { setDetailStatus("error"); } };
  const startEdit = async (agent: AgentCatalogEntry) => { setEditLoadingId(agent.id); try { const d = await agentCatalogService.getAgentBriefDetail(agent.name); const source = d ?? agent; if (d) replaceAgent(d); setEditingAgent(isLive(source.status) ? createDraftRevision(source, user) : source); setSelectedAgent(null); setShowRegistration(true); } catch { setNotice({ type: "error", message: "Unable to load full agent details for editing." }); } finally { setEditLoadingId(null); } };
  const activateAgent = async (agent: AgentCatalogEntry, activate: boolean) => { setActivationLoadingId(agent.id); setActivationError(null); try { if (activate) await agentCatalogService.activateAgent(agent.id, user); else await agentCatalogService.deactivateAgent(agent.id, user); const d = await agentCatalogService.getAgentBriefDetail(agent.name); if (d) replaceAgent(d); setNotice({ type: "success", message: `${agent.name} ${activate ? "activated" : "deactivated"} successfully.` }); } catch { const message = `Unable to ${activate ? "activate" : "deactivate"} this agent.`; setActivationError(message); setNotice({ type: "error", message }); } finally { setActivationLoadingId(null); } };
  const finishReview = async (action: ReviewAction, comment: string) => { if (!reviewAgent) return; setProcessing(true); try { const r = action === "Approve" ? await agentCatalogService.approveAgent(reviewAgent.id, user) : action === "Reject" ? await agentCatalogService.rejectAgent(reviewAgent.id, comment, user) : await agentCatalogService.requestAgentChanges(reviewAgent.id, comment, user); replaceAgent({ ...reviewAgent, status: r.status, approvalComment: comment.trim() || undefined, updated_at: new Date().toISOString(), lastUpdated: new Date().toISOString() }); setReviewAgent(null); setNotice({ type: "success", message: `${action} completed for ${reviewAgent.name}.` }); } catch { setNotice({ type: "error", message: `Unable to complete ${action.toLowerCase()}.` }); } finally { setProcessing(false); } };
  const finishCardAction = async () => { if (!pendingCardAction) return; const { action, agent } = pendingCardAction; setProcessing(true); try { if (action === "Delete") { await agentCatalogService.deleteAgent(agent.id); setAgents((list) => list.filter((a) => a.id !== agent.id)); } else if (action === "Withdraw") { replaceAgent({ ...agent, status: "Draft" }); } else if (action === "Clone") { const d = await agentCatalogService.getAgentBriefDetail(agent.name); setEditingAgent(cloneAgent(d ?? agent, user)); setShowRegistration(true); } else { const r = await agentCatalogService.submitAgentForReview(agent.id, user); replaceAgent({ ...agent, status: r.status }); } setPendingCardAction(null); setNotice({ type: "success", message: `${action} completed for ${agent.name}.` }); } catch { setNotice({ type: "error", message: `Unable to complete ${action.toLowerCase()}.` }); } finally { setProcessing(false); } };
  const registered = (agent: AgentCatalogEntry) => { const now = new Date().toISOString(); const saved = { ...agent, created_by: user, updated_at: agent.updated_at ?? now, lastUpdated: agent.lastUpdated ?? agent.updated_at ?? now }; setAgents((list) => list.some((a) => a.id === saved.id) ? list.map((a) => a.id === saved.id ? { ...a, ...saved } : a) : [saved, ...list]); setShowRegistration(false); setEditingAgent(null); };

  return <div className="flex h-full min-h-0 w-full flex-col overflow-hidden px-5 pb-4 pt-3 md:px-7">
    <header className="flex shrink-0 items-start justify-between gap-4"><div><h1 className="text-xl font-bold tracking-tight text-slate-950 md:text-2xl">Agent Catalog/Registry</h1><p className="mt-0.5 text-sm text-slate-500">Browse, filter, and manage every agent from one view</p></div><button onClick={() => { setEditingAgent(null); setShowRegistration(true); }} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"><Plus className="h-4 w-4" /><span className="hidden sm:inline">Register agent</span></button></header>
    {notice && <div className={`mt-3 flex shrink-0 items-center justify-between rounded-lg border px-3 py-2 text-sm ${notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}><span>{notice.message}</span><button onClick={() => setNotice(null)}><X className="h-4 w-4" /></button></div>}

    <section className="sticky top-0 z-20 mt-3 shrink-0 rounded-xl border border-slate-200 bg-white/95 p-2.5 shadow-sm backdrop-blur">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="relative w-full lg:w-80 xl:w-96"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search agents, owners, teams, or categories" className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-8 text-sm outline-none focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100" />{search && <button onClick={() => setSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400"><X className="h-3.5 w-3.5" /></button>}</div>
        <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:thin]">{filters.map((filter) => { const selected = activeFilter === filter; const style = FILTER_STYLE[filter] ?? DEFAULT_CHIP; return <button key={filter} onClick={() => setActiveFilter(filter)} aria-pressed={selected} className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${selected ? style.active : style.idle}`}><span className={`h-1.5 w-1.5 rounded-full ${selected ? "bg-white" : style.dot}`} /><span>{filter}</span><span className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold ${selected ? "bg-white/20 text-white" : style.count}`}>{catalogLoading ? "–" : counts.get(filter) ?? 0}</span></button>; })}</div>
        <p className="shrink-0 whitespace-nowrap px-1 text-xs text-slate-500"><strong className="text-slate-800">{filteredAgents.length}</strong> of {agents.length}</p>
      </div>
    </section>

    <main className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 [scrollbar-gutter:stable]">
      {catalogLoading ? <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-48 animate-pulse rounded-xl border bg-white p-4"><div className="h-5 w-2/3 rounded bg-slate-200" /><div className="mt-4 h-12 rounded bg-slate-100" /><div className="mt-5 h-8 rounded bg-slate-100" /></div>)}</div> : filteredAgents.length === 0 ? <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-sm text-slate-500">No agents match your search or filter.</div> : <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{filteredAgents.map((agent) => { const owner = agent.businessOwner ?? agent.owner ?? agent.team ?? "Not recorded"; return <article key={agent.id} className="group relative flex min-h-[195px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md"><span className={`absolute inset-y-0 left-0 w-1 ${STATUS_ACCENT_CLASS[agent.status]}`} /><div className="flex items-start justify-between gap-3 pl-1"><div className="min-w-0"><button onClick={() => void openAgent(agent)} className="block max-w-full text-left"><h2 className="truncate text-base font-bold text-slate-900 group-hover:text-blue-700">{agent.name}</h2></button><p className="mt-1 truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500">{agent.domain || "General"}</p></div><span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE_CLASS[agent.status]}`}>{agent.status}</span></div><p className="mt-3 line-clamp-2 min-h-10 pl-1 text-sm leading-5 text-slate-600">{agent.description || "No description available."}</p><div className="mt-3 flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2"><div className="min-w-0"><p className="truncate text-xs font-semibold text-slate-800">{owner}</p><p className="text-[11px] text-slate-500">Updated {formatDate(agent.updated_at ?? agent.lastUpdated)}</p></div><div className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-100 text-[11px] font-bold text-blue-700">{owner.charAt(0).toUpperCase()}</div></div><div className="mt-auto flex flex-wrap gap-1.5 border-t border-slate-100 pt-3"><button onClick={() => void openAgent(agent)} className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold"><Eye className="h-3.5 w-3.5" />{role === "admin" && agent.status === "Pending Approval" ? "Review" : "View"}</button>{(["Draft", "Rejected", "Changes Requested"].includes(agent.status) || isLive(agent.status)) && isOwner(agent, user) && <button disabled={editLoadingId === agent.id} onClick={() => void startEdit(agent)} className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold"><Edit3 className="h-3.5 w-3.5" />{editLoadingId === agent.id ? "Loading" : "Edit"}</button>}{agent.status === "Draft" && isOwner(agent, user) && <><button onClick={() => setPendingCardAction({ action: "Submit for review", agent })} className="inline-flex h-7 items-center gap-1 rounded-md bg-blue-600 px-2 text-[11px] font-semibold text-white"><Send className="h-3.5 w-3.5" />Submit</button><button onClick={() => setPendingCardAction({ action: "Delete", agent })} className="h-7 w-7 rounded-md border border-red-200 text-red-600"><Trash2 className="mx-auto h-3.5 w-3.5" /></button></>}{(agent.status === "Rejected" || agent.status === "Changes Requested") && isOwner(agent, user) && <><button onClick={() => setCommentAgent(agent)} className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold"><MessageSquare className="h-3.5 w-3.5" />Comments</button><button onClick={() => setPendingCardAction({ action: "Submit for review", agent })} className="inline-flex h-7 items-center gap-1 rounded-md bg-blue-600 px-2 text-[11px] font-semibold text-white"><Send className="h-3.5 w-3.5" />Resubmit</button></>}{agent.status === "Pending Approval" && role === "user" && isOwner(agent, user) && <button onClick={() => setPendingCardAction({ action: "Withdraw", agent })} className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold"><Undo2 className="h-3.5 w-3.5" />Withdraw</button>}{agent.status === "Approved" && role === "admin" && <button disabled={activationLoadingId === agent.id} onClick={() => void activateAgent(agent, true)} className="inline-flex h-7 items-center rounded-md bg-emerald-600 px-2 text-[11px] font-semibold text-white">{activationLoadingId === agent.id ? "Activating" : "Activate"}</button>}{isLive(agent.status) && <><button onClick={() => setPendingCardAction({ action: "Clone", agent })} className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold"><Clipboard className="h-3.5 w-3.5" />Clone</button>{role === "admin" && <button disabled={activationLoadingId === agent.id} onClick={() => void activateAgent(agent, false)} className="inline-flex h-7 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 text-[11px] font-semibold text-rose-700"><Undo2 className="h-3.5 w-3.5" />{activationLoadingId === agent.id ? "Working" : "Deactivate"}</button>}</>}</div></article>; })}</div>}
    </main>

    {selectedAgent && <AgentDetailModal agent={selectedAgent} detailStatus={detailStatus} canEdit={isOwner(selectedAgent, user)} showClone={isLive(selectedAgent.status)} canActivate={role === "admin" && ["Approved", "Published", "Archived", "Deactivated"].includes(selectedAgent.status)} canDeactivate={role === "admin" && ["Active", "Production"].includes(selectedAgent.status)} activationLoading={activationLoadingId === selectedAgent.id} activationError={activationError} onActivate={() => void activateAgent(selectedAgent, true)} onDeactivate={() => void activateAgent(selectedAgent, false)} onClose={() => { setActivationError(null); setSelectedAgent(null); }} onEdit={() => void startEdit(selectedAgent)} onClone={() => { setPendingCardAction({ action: "Clone", agent: selectedAgent }); setSelectedAgent(null); }} currentUser={user} />}
    {reviewAgent && role === "admin" && <ReviewDrawer agent={reviewAgent} loading={reviewLoading} processing={processing} onClose={() => setReviewAgent(null)} onAction={(a, c) => void finishReview(a, c)} />}
    {pendingCardAction && <ConfirmModal action={pendingCardAction.action} agent={pendingCardAction.agent} processing={processing} onCancel={() => setPendingCardAction(null)} onConfirm={() => void finishCardAction()} />}
    {commentAgent && <CommentsModal agent={commentAgent} onClose={() => setCommentAgent(null)} />}
    {showRegistration && <AgentRegistrationModal initialAgent={editingAgent ?? undefined} currentUser={user} onClose={() => { setShowRegistration(false); setEditingAgent(null); }} onSuccess={({ message }) => setNotice({ type: "success", message })} onRegister={registered} />}
  </div>;
}
