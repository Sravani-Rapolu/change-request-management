import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CopilotKit } from "@copilotkit/react-core";
import { CopilotChat } from "@copilotkit/react-ui";
import { useRenderTool } from "@copilotkit/react-core/v2";
import { useRouter } from "next/navigation";
import "@copilotkit/react-ui/styles.css";
import { getModuleMeta, getModuleRouteById } from "@shared/navigation/moduleNavigation";
import KPIDashboard from "@/modules/inventory/components/KPIIntelligence/KPIDashboard";
import InventoryAccessGate from "@/modules/inventory/components/InventoryAccessGate";
import AskDisconnectAccessGate from "@/modules/disconnect/components/AskDisconnectAccessGate";

import {
  Home,
  ChevronRight,
  Bot,
  LayoutDashboard,
  ListChecks,
  BookOpen,
  Sparkles,
  ArrowRight,
  ExternalLink,
  File,
  Plug,
  Wrench,
  CheckCircle,
  Lightbulb,
  DatabaseSearch,
  MessageCircle,
  MessageCirclePlus,
  Monitor,
  NotepadTextIcon,
  InfoIcon,
  ChevronLeft,
  ChevronDown,
  Search,
  Rocket,
  Check,
  Paperclip,
  RefreshCcw,
  Warehouse,
  Boxes,
  Workflow,
} from "lucide-react";
import { useAuthStore } from "@disconnect/store/authStore";
import { StorageUtils } from "@disconnect/utils/storageUtils";
import { acquireToken } from "@disconnect/utils/httpClient";
import {
  ASKOPS_SELECTED_AGENT_STORAGE_KEY,
  ASKOPS_SELECTED_AGENT_EVENT,
  ASKOPS_ORDER_ENTRY_RETURN_SELECTION_KEY,
} from "@shared/constants/askopsAgentSelection";
import OrderEntryAccessGate from "@order-entry/components/OrderEntryAccessGate";

const ORDER_ENTRY_AGENT_ID = "oe-rag-agent";

/* --------------------------------- Icons ---------------------------------- */

const iconMap = {
  home: Home,
  bot: Bot,
  dashboard: LayoutDashboard,
  list: ListChecks,
  book: BookOpen,
  external: ExternalLink,
  file: File,
  plug: Plug,
  wrench: Wrench,
  lightbulb: Lightbulb,
  checkCircle: CheckCircle,
  databaseSearch: DatabaseSearch,
  messageCircle: MessageCircle,
  messageCirclePlus: MessageCirclePlus,
  monitor: Monitor,
  notepad: NotepadTextIcon,
  infoIcon: InfoIcon,
  paperclip: Paperclip,
  warehouse: Warehouse,
  boxes: Boxes,
  workflow: Workflow,
};

const iconColors = {
  agent: "#2563eb",
  dashboard: "#6b7280",
  wip: "#f59e0b",
  complete: "#10b981",
  genie: "#8b5cf6",
  askgreg: "#ec4899",
  tool: "#374151",
  resource: "#0ea5e9",
};

const disconnectMeta = getModuleMeta("disconnect");
const disconnectRoute = (id: string, fallback: string) =>
  getModuleRouteById("disconnect", id, fallback);

const inventoryRoute = (id: string, fallback: string) =>
  getModuleRouteById("inventory", id, fallback);

// add more module-specific route helpers here as needed

/* ---------------------------------- Types --------------------------------- */

type NavItemType =
  | "chat"
  | "dashboard"
  | "navigate"
  | "link"
  | "service"
  | "noRoute"
  | "comingsoon";

type NavChild = {
  id: string;
  label: string;
  type: NavItemType;
  path: string[];
  icon?: keyof typeof iconMap;
  runtimeUrl?: string;
  agent?: string;
  route?: string;
  url?: string;
  isDisabled?: boolean;
};

type NavParent = {
  id: string;
  label: string;
  path: string[];
  route?: string;
  icon?: keyof typeof iconMap;
  description?: string;
  children?: NavChild[];
  type?: NavItemType;
  runtimeUrl?: string;
  agent?: string;
  url?: string;
  isDisabled?: boolean;
  info?: boolean;
  color?: string;
  accessLevel?: "full" | "restricted" | "limited" | "none";
};

type NavSection = {
  section: string;
  subTitle?: string;
  items: NavParent[];
};

type ToolDetail = {
  label: string;
  value: string;
};

type ChatThread = {
  id: string;
  title: string;
  agentId: string;
  agentLabel: string;
  runtimeUrl: string;
  selectedPath: string[];
  createdAt: string;
  updatedAt: string;
  archived?: boolean;
  preview?: string;
  hasMessages: boolean;
  sessionKey: number;
};

type ChatHistoryState = {
  threadsByAgent: Record<string, ChatThread[]>;
  activeThreadIdByAgent: Record<string, string | null>;
};

type PromptSuggestion = {
  id: string;
  title: string;
  subtitle?: string;
  text: string;
  keywords?: string[];
};

/* -------------------------- Dynamic Tools Mapping ------------------------- */

const AGENT_TOOLS_MAP: Record<
  string,
  { label: string; icon?: keyof typeof iconMap }[]
> = {
  "askops-agent": [],
  "disco-agent": [
    { label: "Disconnect API", icon: "plug" },
    { label: "Approval Engine", icon: "checkCircle" },
  ],
  "inventory-agent": [
    { label: "DEMARC API", icon: "warehouse" },
    { label: "Inventory Catalog", icon: "boxes" },
    { label: "Inventory Training", icon: "workflow" },
  ],
  "oe-rag-agent": [
    { label: "Order Entry API", icon: "plug" },
    { label: "MCP", icon: "monitor" },
    { label: "Harness", icon: "wrench" },
  ],
  "dbx-ccm-agent": [
    { label: "Databricks", icon: "lightbulb" },
    { label: "SQL Warehouse", icon: "databaseSearch" },
  ],
  "askgreg-agent": [
    { label: "Greggable API", icon: "plug" },
    { label: "Knowledge Base", icon: "book" },
  ],
};

/* -------------------------- Typing Suggestions ---------------------------- */

const TYPING_SUGGESTIONS_BY_AGENT: Record<string, PromptSuggestion[]> = {
  "askops-agent": [
    {
      id: "askops-operation-summary",
      title: "Summarize operational updates",
      subtitle: "Get a quick operational overview",
      text: "Summarize recent operational updates",
      keywords: ["summary", "summarize", "updates", "recent", "operations"],
    },
    {
      id: "askops-ticket-status",
      title: "Check ticket status",
      subtitle: "Find status, owner and next step",
      text: "Check the latest status of ticket ",
      keywords: ["ticket", "status", "check", "latest"],
    },
  ],
  "disco-agent": [
    {
      id: "disco-wip",
      title: "Show WIP disconnect tickets",
      subtitle: "Review active disconnect work items",
      text: "Show WIP disconnect tickets",
      keywords: ["wip", "disconnect", "ticket", "active"],
    },
    {
      id: "disco-approval",
      title: "Check approval status",
      subtitle: "Find pending approval details",
      text: "Check approval status for disconnect ticket ",
      keywords: ["approval", "approve", "pending", "disconnect"],
    },
    {
      id: "disco-complete",
      title: "Show completed disconnect tickets",
      subtitle: "Review completed workflow items",
      text: "Show completed disconnect tickets",
      keywords: ["complete", "completed", "done", "disconnect"],
    },
  ],
  "oe-rag-agent": [
    {
      id: "oe-mac-request",
      title: "What qualifies as a MAC request?",
      subtitle: "Move, Add, Change request guidance",
      text: "What qualifies as a MAC (Move, Add, Change) request, and who should submit it?",
      keywords: ["mac", "move", "add", "change", "request"],
    },
    {
      id: "oe-change-documentation",
      title: "Required change request documentation",
      subtitle: "Review mandatory supporting documents",
      text: "What documentation is required to submit a change request?",
      keywords: ["change request", "documentation", "requirements"],
    },
    {
      id: "oe-reactivate-tn",
      title: "Reactivate disconnected TN",
      subtitle: "Telephone number reactivation guidance",
      text: "Can we reactivate a disconnected TN (telephone number)?",
      keywords: ["tn", "telephone number", "reactivate", "disconnect"],
    },
    {
      id: "oe-fastr-notes-quoted",
      title: "FASTR vs Notes Driven vs Quoted MAC",
      subtitle: "Identify the correct change type",
      text: "What type of Change requires a FASTR, Notes driven or Quoted MAC?",
      keywords: ["fastr", "notes", "quoted", "mac", "change"],
    },
    {
      id: "oe-port-speed-change",
      title: "Port Speed Change",
      subtitle: "Quoted MAC eligibility",
      text: "Can a Port Speed Change be done through a Quoted Mac?",
      keywords: ["port", "speed", "quoted mac"],
    },
    {
      id: "oe-sdf-products",
      title: "Products in Scope for SDF",
      subtitle: "Review supported products",
      text: "What product are in Scope for the SDF?",
      keywords: ["sdf", "scope", "products"],
    },
    {
      id: "oe-status",
      title: "Check order status",
      subtitle: "Find latest order progress",
      text: "Check the status of order ",
      keywords: ["order", "status", "check"],
    },
    {
      id: "oe-knowledge",
      title: "Search Order Entry knowledge",
      subtitle: "Ask from knowledge source",
      text: "Search Order Entry knowledge for ",
      keywords: ["knowledge", "search", "order", "entry"],
    },
    {
      id: "oe-api",
      title: "Explain Order Entry API behavior",
      subtitle: "Understand API workflow",
      text: "Explain how the Order Entry API handles ",
      keywords: ["api", "order", "entry", "explain"],
    },
  ],
  "dbx-ccm-agent": [
    {
      id: "ccm-metrics",
      title: "Show CCM metrics",
      subtitle: "Query Databricks-backed insights",
      text: "Show CCM metrics for last 7 days",
      keywords: ["ccm", "metrics", "databricks", "show"],
    },
    {
      id: "ccm-trend",
      title: "Analyze CCM trend",
      subtitle: "Explore operational trend data",
      text: "Analyze CCM trend for last 7 days",
      keywords: ["trend", "analyze", "ccm"],
    },
    {
      id: "ccm-summary",
      title: "Summarize CCM insights",
      subtitle: "Get concise insight summary",
      text: "Summarize CCM insights for last 7 days",
      keywords: ["summary", "summarize", "insights", "ccm"],
    },
  ],
  "askgreg-agent": [
    {
      id: "askgreg-help",
      title: "What can AskGreg help with?",
      subtitle: "See available AskGreg capabilities",
      text: "What can AskGreg help me with?",
      keywords: ["help", "askgreg", "capabilities", "what"],
    },
    {
      id: "askgreg-query",
      title: "Ask a question",
      subtitle: "Get assistance with your query",
      text: "I need help with ",
      keywords: ["help", "query", "question", "ask"],
    },
    {
      id: "askgreg-info",
      title: "Get detailed information",
      subtitle: "Find comprehensive answers",
      text: "Can you provide detailed information about ",
      keywords: ["information", "details", "about", "explain"],
    },
  ],
};

/* -------------------------------- Nav data -------------------------------- */

const navData: NavSection[] = [
  {
    section: "GLOBAL",
    items: [
      {
        id: "askops",
        label: "AskOps home",
        icon: "messageCircle",
        path: ["askops"],
        type: "chat",
        runtimeUrl: "/api/copilotkit/askops",
        agent: "askops-agent",
        description:
          "AskOps is the unified operations assistant across all connected domains.",
        accessLevel: "full"
      },
    ],
  },
  {
    section: "CAPABILITIES",
    subTitle: "Personas",
    items: [
      {
        id: "AskDisconnect",
        label: "AskDisconnect",
        icon: "bot",
        type: "chat",
        path: ["AskDisconnect"],
        runtimeUrl: "/api/copilotkit/disco",
        agent: "disco-agent",
        color: iconColors.agent,
        info: true,
        description:
          "Disco specializes in disconnect tickets, approvals, WIP and completion workflows.",
        accessLevel: "full",
        children: [
          {
            id: "home",
            label: "home",
            type: "navigate",
            icon: "home",
            path: ["AskDisconnect", "home"],
            route: "/disconnecthome",
          },
          // {
          //   id: "wip",
          //   label: "wip",
          //   type: "navigate",
          //   icon: "list",
          //   path: ["AskDisconnect", "wip"],
          //   route: disconnectRoute("disconnect-approval", "@disconnect/pages/approval/page"),
          // },
          // {
          //   id: "complete",
          //   label: "complete",
          //   type: "navigate",
          //   icon: "checkCircle",
          //   path: ["AskDisconnect", "complete"],
          //   route: disconnectRoute("disconnect-completed", "@disconnect/pages/completed/page"),
          // },
        ],
      },
      {
        id: "AskInventory",
        label: "AskInventory",
        icon: "bot",
        type: "dashboard",
        path: ["AskInventory"],
        color: iconColors.agent,
        info: true,
        description:
          "AskInventory provides KPI intelligence, DEMARC image recognition, Inventory catalog, and Inventoy Training tools.",
        accessLevel: "restricted",

        children: [
          {
            id: "demarc",
            label: "DEMARC",
            type: "navigate",
            icon: "warehouse",
            path: [
              "AskInventory",
              "demarc",
            ],
            route: inventoryRoute(
              "inventory-demarc",
              "/inventory/demarc",
            ),
          },
          {
            id: "inventory",
            label: "Inventory",
            type: "navigate",
            icon: "boxes",
            path: [
              "AskInventory",
              "inventory",
            ],
            route: inventoryRoute(
              "inventory-upload",
              "/inventory/upload",
            ),
          },
          {
            id: "ai-image-analyzer",
            label: "Inventory Training",
            type: "navigate",
            icon: "workflow",
            path: ["AskInventory", "ai-image-analyzer"],
            route: inventoryRoute("inventory-ai-image-analyzer", "/inventory/inventory-training"),
          },
          // {
          //   id: "kpi-intelligence",
          //   label: "KPI Intelligence",
          //   type: "dashboard",
          //   icon: "dashboard",
          //   path: [
          //     "AskInventory",
          //     "kpi-intelligence",
          //   ],
          // },
        ],
      },
      {
        id: "AskOrderEntry",
        label: "AskOrderEntry",
        icon: "bot",
        type: "chat",
        path: ["AskOrderEntry"],
        runtimeUrl: "/api/copilotkit/order-entry",
        agent: "oe-rag-agent",
        info: true,
        color: iconColors.agent,
        description:
          "Order Entry is an AI Driven Virtual Agent, for instant answers and effortless information retrieval. Empowering Your Day-to-Day Operations.",
        accessLevel: "restricted",
        children: [],
      },
      {
        id: "Genie",
        label: "Genie",
        type: "chat",
        icon: "lightbulb",
        path: ["Genie"],
        info: true,
        color: iconColors.agent,
        runtimeUrl: "/api/copilotkit/dbx-ccm-genie",
        agent: "dbx-ccm-agent",
        description:
          "Genie is a data insight assistant built on Databricks for CCM data.",
        accessLevel: "limited",
        children: [
          {
            id: "ccm-dashboard",
            label: "CCM",
            type: "chat",
            icon: "dashboard",
            path: ["Genie", "ccm"],
            runtimeUrl: "/api/copilotkit/dbx-ccm-genie",
            agent: "dbx-ccm-agent",
          },
        ],
      },
      {
        id: "AskNetworkPlanning",
        label: "AskNetworkPlanning",
        type: "navigate",
        icon: "bot",
        path: ["AskNetworkPlanning"],
        route: "/network-planning",
        info: true,
        color: iconColors.agent,
        description:
          "AskNetworkPlanning opens the Network Planning module for voice capacity operations.",
        accessLevel: "restricted",
        children: [],
      },
      {
        id: "AskIncidentManagement",
        label: "AskIncidentManagement",
        type: "navigate",
        icon: "wrench",
        path: ["AskIncidentManagement"],
        route: "/im-change-ui/incident",
        info: true,
        color: iconColors.agent,
        description:
          "AskIncidentManagement opens the IM Change UI incident workflow recommender.",
        accessLevel: "restricted",
        children: [],
      },
      {
        id: "AskChangeManagement",
        label: "AskChangeManagement",
        type: "navigate",
        icon: "wrench",
        path: ["AskChangeManagement"],
        route: "/im-change-ui/change",
        info: true,
        color: iconColors.agent,
        description:
          "AskChangeManagement opens the IM Change UI change request assistant.",
        accessLevel: "restricted",
        children: [],
      },
      // {
      //   id: "OrderManagement",
      //   label: "Order Management",
      //   type: "comingsoon",
      //   icon: "notepad",
      //   path: ["orderManagement"],
      //   description:
      //     "Order Management Genie is a data insight assistant built on Databricks for order management data.",
      //   accessLevel: "none",
      //   children: [],
      // },
    ],
  },
  // {
  //   section: "RESOURCE STORE",
  //   subTitle: "Scoped Knowledge Sources",
  //   items: [
  //     {
  //       id: "rs1",
  //       type: "link",
  //       label: "Order Entry Knowledge",
  //       icon: "file",
  //       path: [""],
  //       url: "https://app-dlheo-dev-eastus2-03.azurewebsites.net/order-entry-ai-assistant-ui",
  //     },
  //     {
  //       id: "rs2",
  //       type: "noRoute",
  //       label: "Unity Catalog",
  //       icon: "databaseSearch",
  //       path: ["/"],
  //     },
  //   ],
  // },
];

/* -------------------------------- Helpers -------------------------------- */

const CHAT_HISTORY_STORAGE_KEY = "askops-chat-history-v11";
const SELECTED_AGENT_STORAGE_KEY = ASKOPS_SELECTED_AGENT_STORAGE_KEY;
const SELECTED_AGENT_EVENT = ASKOPS_SELECTED_AGENT_EVENT;

function generateThreadId() {
  return `thread_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getNowIso() {
  return new Date().toISOString();
}

function loadChatHistory(): ChatHistoryState {
  if (typeof window === "undefined") {
    return { threadsByAgent: {}, activeThreadIdByAgent: {} };
  }

  try {
    const raw = localStorage.getItem(CHAT_HISTORY_STORAGE_KEY);
    if (!raw) return { threadsByAgent: {}, activeThreadIdByAgent: {} };

    const parsed = JSON.parse(raw);

    return {
      threadsByAgent:
        parsed && typeof parsed.threadsByAgent === "object"
          ? parsed.threadsByAgent
          : {},
      activeThreadIdByAgent:
        parsed && typeof parsed.activeThreadIdByAgent === "object"
          ? parsed.activeThreadIdByAgent
          : {},
    };
  } catch {
    return { threadsByAgent: {}, activeThreadIdByAgent: {} };
  }
}

function saveChatHistory(history: ChatHistoryState) {
  if (typeof window === "undefined") return;
  localStorage.setItem(CHAT_HISTORY_STORAGE_KEY, JSON.stringify(history));
}

function formatThreadTime(iso: string) {
  const d = new Date(iso);

  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getDefaultThreadTitle(agentLabel: string) {
  return `New ${agentLabel} chat`;
}

function getHeaderText(selectedPath: string[], username?: string) {
  const parent = selectedPath[0];

  if (parent === "AskDisconnect") {
    return {
      title: `Hi ${username ?? ""}, how can I help with disconnect operations today?`,
      subtitle:
        "I can help with disconnect tickets, approvals, WIP and completion workflows.",
    };
  }

  if (parent === "AskInventory") {
    return {
      title: "AskInventory Dashboard",
      subtitle:
        "Review KPIs, DEMARC insights, inventory intelligence, and AI image analysis results.",
    };
  }

  if (parent === "AskOrderEntry") {
    return {
      title: `Hi ${username ?? ""}, how can I help with order operations today?`,
      subtitle:
        "I can help with order workflows, knowledge, APIs and completion states.",
    };
  }

  if (parent === "Genie") {
    return {
      title: `Hi ${username ?? ""}, what analytics would you like to explore today?`,
      subtitle:
        "I can surface SQL-backed operational insights and summaries across your connected data.",
    };
  }

  return {
    title: `Hi ${username ?? ""}, what can I help with today?`,
    subtitle:
      "I surface answers across every operations domain or route you to the right specialist agent for deeper workflows.",
  };
}

function setNativeInputValue(
  el: HTMLTextAreaElement | HTMLInputElement,
  value: string
) {
  const prototype =
    el instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;

  const valueSetter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;

  valueSetter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.focus();
}

function populateCopilotInput(text: string, threadId?: string) {
  const scope = threadId
    ? document.querySelector(`[data-thread-id="${threadId}"]`)
    : document;

  const el = scope?.querySelector("textarea, input") as
    | HTMLTextAreaElement
    | HTMLInputElement
    | null;

  if (!el) return;

  setNativeInputValue(el, text);
}

function getTypingSuggestions(agentId: string, draft: string) {
  const suggestions =
    TYPING_SUGGESTIONS_BY_AGENT[agentId] ??
    TYPING_SUGGESTIONS_BY_AGENT["askops-agent"] ??
    [];

  const query = draft.trim().toLowerCase();

  // No typing -> show default suggestions
  if (!query) {
    return suggestions.slice(0, 5);
  }

  return suggestions
    .map((suggestion) => {
      const searchableText = [
        suggestion.title,
        suggestion.subtitle,
        suggestion.text,
        ...(suggestion.keywords || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      let score = 0;

      // Exact phrase match
      if (searchableText.includes(query)) {
        score += 100;
      }

      // Word matches
      query.split(/\s+/).forEach((word) => {
        if (!word) return;

        if (searchableText.includes(word)) {
          score += 20;
        }

        if (suggestion.title.toLowerCase().startsWith(word)) {
          score += 30;
        }

        if (
          suggestion.keywords?.some((k) =>
            k.toLowerCase().startsWith(word)
          )
        ) {
          score += 40;
        }
      });

      return {
        ...suggestion,
        score,
      };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}

function matchesThreadSearch(thread: ChatThread, query: string) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;

  const title = thread.title?.toLowerCase() || "";
  const preview = thread.preview?.toLowerCase() || "";
  const agentLabel = thread.agentLabel?.toLowerCase() || "";

  return (
    title.includes(normalized) ||
    preview.includes(normalized) ||
    agentLabel.includes(normalized)
  );
}

/* ----------------------------- Expandables ------------------------------- */

function ExpandableList<T>({
  items,
  initialCount = 3,
  renderItem,
  emptyText = "No items available.",
}: {
  items: T[];
  initialCount?: number;
  renderItem: (item: T, index: number) => React.ReactNode;
  emptyText?: string;
}) {
  const [showAll, setShowAll] = useState(false);

  if (!items || items.length === 0) {
    return <div className="text-sm text-slate-400">{emptyText}</div>;
  }

  const visibleItems = showAll ? items : items.slice(0, initialCount);
  const shouldToggle = items.length > initialCount;

  return (
    <div>
      <div className="space-y-2">
        {visibleItems.map((item, index) => (
          <div key={index}>{renderItem(item, index)}</div>
        ))}
      </div>

      {shouldToggle && (
        <div className="mt-3 text-right">
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="text-sm text-blue-600 hover:text-blue-700"
          >
            {showAll
              ? "Show less"
              : `Show more (${items.length - initialCount} more)`}
          </button>
        </div>
      )}
    </div>
  );
}

function ExpandableText({
  text,
  initialLines = 3,
  preformatted = false,
}: {
  text: string;
  initialLines?: number;
  preformatted?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const textRef = useRef<HTMLDivElement | HTMLPreElement | null>(null);

  // Detect real overflow (vs. a char-count guess) so "Show more" only appears when needed
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    setIsOverflowing(el.scrollHeight > el.clientHeight + 1);
  }, [text, initialLines]);

  if (!text) return null;

  // Tailwind needs the literal class name at build time, so map instead of interpolating
  const clampClass = expanded
    ? ""
    : initialLines === 1
      ? "line-clamp-1"
      : initialLines === 3
        ? "line-clamp-3"
        : "line-clamp-2";

  return (
    <div>
      {preformatted ? (
        <pre
          ref={textRef as React.RefObject<HTMLPreElement>}
          className={`whitespace-pre-wrap break-words text-xs text-slate-600 ${clampClass}`}
        >
          {text}
        </pre>
      ) : (
        <div
          ref={textRef as React.RefObject<HTMLDivElement>}
          className={`whitespace-pre-wrap break-words text-[15px] leading-7 text-slate-700 ${clampClass}`}
        >
          {text}
        </div>
      )}

      {isOverflowing && (
        <div className="mt-2 text-right">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="text-sm text-blue-600 hover:text-blue-700"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        </div>
      )}
    </div>
  );
}

/* ----------------------------- Tool Cards -------------------------------- */

function ToolSuggestionRenderer({
  title,
  items,
  agentLabel,
  onItemClick,
}: {
  title?: string;
  items: any[];
  agentLabel: string;
  onItemClick: (item: any) => void;
}) {
  return (
    <div className="my-3 rounded-xl border bg-white p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          {title || "Suggested"}
        </div>

        <div className="rounded-full border border-blue-100 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700">
          via {agentLabel}
        </div>
      </div>

      <ExpandableList
        items={items}
        initialCount={2}
        renderItem={(s, idx) => (
          <button
            key={s.id || `${s.title}-${idx}`}
            type="button"
            onClick={() => onItemClick(s)}
            className="w-full rounded-lg border px-4 py-4 text-left transition hover:bg-slate-50"
          >
            <div className="text-[15px] text-slate-900">{s.title}</div>
            {s.subtitle ? (
              <div className="mt-1 text-xs text-slate-400">{s.subtitle}</div>
            ) : null}
          </button>
        )}
      />
    </div>
  );
}

function ToolDetailsRenderer({
  title,
  details,
  agentLabel,
  onToolUsed,
}: {
  title?: string;
  details: ToolDetail[];
  agentLabel: string;
  onToolUsed: (toolName: string) => void;
}) {
  return (
    <div className="my-3 rounded-xl border bg-slate-50 p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="mb-3 text-[15px] font-medium text-slate-900">
          {title || "Details"}
        </div>

        <div className="rounded-full border border-blue-100 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700">
          via {agentLabel}
        </div>
      </div>

      <ExpandableList
        items={details}
        initialCount={4}
        renderItem={(detail, idx) => (
          <div
            key={idx}
            className="flex justify-between gap-4 rounded-md border bg-white px-3 py-2"
          >
            <span className="text-sm text-slate-500">{detail.label}</span>
            <span className="text-sm font-medium text-slate-900">
              {detail.value}
            </span>
          </div>
        )}
      />
    </div>
  );
}

function ToolResponseCardRenderer({
  title,
  body,
  badge,
  source,
  actionLabel,
  onAction,
  onToolUsed,
}: {
  title?: string;
  body?: string;
  badge?: string;
  source?: string;
  actionLabel?: string;
  onAction?: () => void;
  onToolUsed?: (toolName: string) => void;
}) {
  return (
    <div className="my-3 rounded-xl border bg-slate-50 p-4">
      <div className="mb-3 flex items-center gap-2 text-[15px] font-medium text-slate-900">
        <Bot size={16} className="text-slate-500" color={iconColors.agent} />
        {title}
      </div>

      <ExpandableText text={body || ""} />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {badge ? (
          <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-medium text-blue-700">
            {badge}
          </span>
        ) : null}

        {source ? (
          <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-medium text-slate-600">
            {source}
          </span>
        ) : null}

        {actionLabel ? (
          <button
            type="button"
            className="ml-auto flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700"
            onClick={onAction}
          >
            {actionLabel}
            <ArrowRight size={14} />
          </button>
        ) : null}
      </div>
    </div>
  );
}

/* --------------------------- History Sidebar ----------------------------- */

function HistoryChatsSidebar({
  threads,
  activeThreadId,
  onSelect,
  onArchive,
  isCollapsed,
  onToggleCollapse,
}: {
  threads: ChatThread[];
  activeThreadId: string | null;
  onSelect: (threadId: string) => void;
  onArchive: (threadId: string) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}) {
  const [searchQuery, setSearchQuery] = useState("");

  const activeThreads = useMemo(
    () =>
      threads
        .filter(
          (t) =>
            !t.archived &&
            matchesThreadSearch(t, searchQuery)
        )
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() -
            new Date(a.updatedAt).getTime()
        ),
    [threads, searchQuery]
  );

  const archivedThreads = useMemo(
    () =>
      threads.filter(
        (t) => t.archived && matchesThreadSearch(t, searchQuery)
      ),
    [threads, searchQuery]
  );

  const hasAnyMatches =
    activeThreads.length > 0 || archivedThreads.length > 0;

  return (
    <aside
      className={`border-l border-slate-200 bg-[#efefef] py-3 transition-all duration-300 overflow-y-auto ${isCollapsed ? "w-[60px] md:w-[84px]" : "w-full md:w-[320px]"
        }`}
    >
      <div
        className={`flex items-center ${isCollapsed
          ? "justify-center px-2"
          : "justify-between px-4 pb-3"
          }`}
      >
        {!isCollapsed ? (
          <>
            <h3 className="text-[18px] font-medium text-slate-700">
              Chats
            </h3>

            {/* <button
              type="button"
              onClick={onToggleCollapse}
              className="rounded-full p-2 text-slate-600 hover:bg-slate-200 transition"
            >
              <ChevronRight size={18} />
            </button> */}
          </>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="rounded-full p-2 text-slate-600 hover:bg-slate-200 transition"
          >
            <ChevronLeft size={18} />
          </button>
        )}
      </div>

      {!isCollapsed && (
        <div className="px-3 pb-3">
          <div className="relative">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats"
              className="w-full rounded-full border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
            />
          </div>
        </div>
      )}

      <div className={isCollapsed ? "px-2" : "px-3"}>
        {!hasAnyMatches ? (
          <div
            className={`text-slate-400 ${isCollapsed
              ? "flex justify-center py-3 text-xs"
              : "px-3 py-4 text-sm"
              }`}
          >
            {isCollapsed
              ? "—"
              : searchQuery
                ? "No matching chats"
                : "No chats yet"}
          </div>
        ) : (
          <>
            {activeThreads.length > 0 && (
              <div className="space-y-2">
                {activeThreads.map((thread) => {
                  const isActive = activeThreadId === thread.id;

                  if (isCollapsed) {
                    return (
                      <div
                        key={thread.id}
                        className="relative group"
                      >
                        <button
                          type="button"
                          onClick={() => onSelect(thread.id)}
                          className={`flex w-full justify-center rounded-xl px-2 py-3 transition ${isActive
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-600 hover:bg-white/70"
                            }`}
                          title={thread.title}
                        >
                          <MessageCircle size={16} />
                        </button>

                        <div className="pointer-events-none absolute right-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-xs text-white opacity-0 shadow-md transition-opacity duration-200 group-hover:opacity-100">
                          <div className="font-medium truncate">
                            {thread.title}
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={thread.id}
                      className="relative"
                    >
                      {isActive && (
                        <div className="absolute left-0 top-3 h-10 w-[3px] rounded-full bg-blue-500" />
                      )}

                      <div
                        className={`group ml-2 rounded-xl px-4 py-3 transition ${isActive
                          ? "bg-blue-50 border border-blue-200 shadow-sm"
                          : "bg-transparent hover:bg-slate-50"
                          }`}
                      >
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelect(thread.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div
                              className={`truncate ${isActive
                                ? "text-[15px] font-semibold text-slate-800"
                                : "text-[15px] font-medium text-slate-700"
                                }`}
                            >
                              {thread.title}
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => onArchive(thread.id)}
                            className="shrink-0 rounded-md px-2 py-1 text-[11px] text-slate-400 opacity-0 transition hover:bg-slate-200 hover:text-slate-600 group-hover:opacity-100"
                          >
                            Archive
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {!isCollapsed && archivedThreads.length > 0 && (
              <div className="mt-6">
                <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Archived
                </div>

                <div className="space-y-2">
                  {archivedThreads.map((thread) => (
                    <div
                      key={thread.id}
                      className="ml-2 rounded-xl px-4 py-3 text-slate-400"
                    >
                      <div className="truncate text-[14px] font-medium">
                        {thread.title}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

/* ----------------------------- Chat Content ------------------------------ */

function ChatContent({
  chatKey,
  agentLabel,
  onActionSuggestion,
  runtimeUrl,
  agent,
  onToolUsed,
  resetToken,
}: {
  chatKey: number;
  agentLabel: string;
  onActionSuggestion: (s: any) => void;
  runtimeUrl: string;
  agent: any;
  onToolUsed: (toolName: string) => void;
  resetToken: number;
}) {
  const capturedToolsRef = useRef(new Set<string>());

  // Forget prior tool captures so a new prompt's tool calls aren't skipped as "already used"
  useEffect(() => {
    capturedToolsRef.current.clear();
  }, [resetToken]);


  useRenderTool(
    {
      name: "*",
      render: ({ name, toolCallId, status, parameters, result }: any) => {

        // Key by toolCallId (unique per invocation) so repeat calls to the same tool name aren't conflated
        const captureKey = toolCallId || name;
        if (
          status === "complete" &&
          name &&
          captureKey &&
          !capturedToolsRef.current.has(captureKey)
        ) {
          capturedToolsRef.current.add(captureKey);

          setTimeout(() => {
            onToolUsed(name);
          }, 0);
        }



        if (
          parameters &&
          typeof parameters === "object" &&
          Array.isArray(parameters.items)
        ) {
          return (
            <ToolSuggestionRenderer
              title={parameters.title || name || "Suggested"}
              items={parameters.items}
              agentLabel={agentLabel}
              onItemClick={onActionSuggestion}
            />
          );
        }

        if (
          parameters &&
          typeof parameters === "object" &&
          Array.isArray(parameters.details)
        ) {
          return (
            <ToolDetailsRenderer
              title={parameters.title || "Details"}
              details={parameters.details}
              agentLabel={agentLabel}
              onToolUsed={onToolUsed}
            />
          );
        }

        if (
          parameters &&
          typeof parameters === "object" &&
          parameters.title &&
          parameters.body
        ) {
          return (
            <ToolResponseCardRenderer
              title={parameters.title}
              body={parameters.body}
              badge={parameters.badge}
              source={parameters.source}
              actionLabel={parameters.actionLabel}
              onAction={() => onActionSuggestion(parameters)}
              onToolUsed={onToolUsed}
            />
          );
        }

        if (
          result &&
          typeof result === "object" &&
          Array.isArray(result.items)
        ) {
          return (
            <ToolSuggestionRenderer
              title={result.title || name || "Suggested"}
              items={result.items}
              agentLabel={agentLabel}
              onItemClick={onActionSuggestion}
            />
          );
        }

        if (
          result &&
          typeof result === "object" &&
          Array.isArray(result.details)
        ) {
          return (
            <ToolDetailsRenderer
              title={result.title || "Details"}
              details={result.details}
              agentLabel={result.agentLabel || agentLabel}
              onToolUsed={onToolUsed}
            />
          );
        }

        return (
          <div className="my-3 rounded-lg border border-dashed p-3 text-sm text-slate-500">
            <div className="mb-2">
              {status === "complete" ? "✓" : "⏳"} {name}
            </div>

            {result ? (
              <ExpandableText
                text={
                  typeof result === "string"
                    ? result
                    : JSON.stringify(result, null, 2)
                }
                preformatted={true}
              />
            ) : parameters ? (
              <ExpandableText
                text={
                  typeof parameters === "string"
                    ? parameters
                    : JSON.stringify(parameters, null, 2)
                }
                preformatted={true}
              />
            ) : null}
          </div>
        );
      },
    },
    [onActionSuggestion, agentLabel, onToolUsed]
  );

  return (
    <CopilotChat
      key={chatKey}
      className="validation-not-triggered-chat"
      labels={{
        title: "AskOps",
        placeholder: "Ask anything about operations...",
      }}
    />
  );
}

function ChatSurface({
  runtimeUrl,
  agent,
  agentLabel,
  chatKey,
  onActionSuggestion,
  onToolUsed,
  resetToken,
}: {
  runtimeUrl: string;
  agent: string;
  agentLabel: string;
  chatKey: number;
  onActionSuggestion: (s: any) => void;
  onToolUsed: (toolName: string) => void;
  resetToken: number;
}) {
  // Last line of defense: never let a non-CopilotKit URL (e.g. a raw MCP
  // server address) reach the network, no matter how it got into state.
  const safeRuntimeUrl = runtimeUrl?.startsWith("/api/copilotkit")
    ? runtimeUrl
    : "/api/copilotkit/askops";
  const safeAgent = safeRuntimeUrl === runtimeUrl ? agent : "askops-agent";

  return (
    <CopilotErrorBoundary>
      <CopilotKit
        key={chatKey}
        runtimeUrl={safeRuntimeUrl}
        agent={safeAgent}
        enableInspector={false}
      >
        <ChatContent
          chatKey={chatKey}
          agentLabel={agentLabel}
          runtimeUrl={safeRuntimeUrl}
          agent={safeAgent}
          onActionSuggestion={onActionSuggestion}
          onToolUsed={onToolUsed}
          resetToken={resetToken}
        />
      </CopilotKit>
    </CopilotErrorBoundary>
  );
}

class CopilotErrorBoundary extends React.Component<{
  children: React.ReactNode;
}, { hasError: boolean; error?: Error }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    // Log or report the error
    // console.error("CopilotKit render error:", error);
    this.setState({ error });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <div className="font-semibold">Agent runtime error</div>
          <div className="mt-2">There was a problem initialising the agent runtime. Check the developer console or network tab for the failing CopilotKit request.</div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg border border-rose-200 bg-white px-3 py-1 text-sm font-semibold text-rose-700 hover:bg-rose-100"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem(SELECTED_AGENT_STORAGE_KEY);
                window.location.reload();
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Clear agent selection
            </button>
          </div>
        </div>
      );
    }

    return this.props.children as React.ReactElement;
  }
}

/* ---------------------- Copilot Typing Suggestions ------------------------ */

function CopilotTypingSuggestions({
  containerRef,
  agentId,
  isResponseInProgress,
  onResponseCompleted,
}: {
  containerRef: React.MutableRefObject<HTMLDivElement | null>;
  agentId: string;
  isResponseInProgress: boolean;
  onResponseCompleted: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const [inputEl, setInputEl] = useState<
    HTMLTextAreaElement | HTMLInputElement | null
  >(null);
  const [portalHost, setPortalHost] = useState<HTMLDivElement | null>(null);

  const responseStartedAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (isResponseInProgress) {
      responseStartedAtRef.current = Date.now();
      setIsFocused(false);
    }
  }, [isResponseInProgress]);

  useEffect(() => {
    if (!containerRef.current) return;

    let cleanupInputListeners: (() => void) | undefined;

    const isCopilotCurrentlyResponding = () => {
      const root = containerRef.current;
      if (!root) return false;

      const input = root.querySelector("textarea, input") as
        | HTMLTextAreaElement
        | HTMLInputElement
        | null;

      const inputDisabled =
        !!input?.disabled || input?.getAttribute("aria-disabled") === "true";

      const buttons = Array.from(root.querySelectorAll("button"));

      const hasStopOrCancelButton = buttons.some((button) => {
        const text = button.textContent?.toLowerCase() || "";
        const aria = button.getAttribute("aria-label")?.toLowerCase() || "";
        const title = button.getAttribute("title")?.toLowerCase() || "";

        return (
          text.includes("stop") ||
          aria.includes("stop") ||
          title.includes("stop") ||
          text.includes("cancel") ||
          aria.includes("cancel") ||
          title.includes("cancel")
        );
      });

      const hasGeneratingIndicator = !!root.querySelector(
        '[aria-label*="Stop"], [title*="Stop"], [data-testid*="stop"], [data-testid*="generating"], [class*="generating"], [class*="loading"], [class*="spinner"]'
      );

      return inputDisabled || hasStopOrCancelButton || hasGeneratingIndicator;
    };

    const attachToCopilotInput = () => {
      const root = containerRef.current;
      if (!root) return false;

      const input = root.querySelector("textarea, input") as
        | HTMLTextAreaElement
        | HTMLInputElement
        | null;

      if (!input) return false;

      setInputEl(input);
      setDraft(input.value || "");

      const composer =
        input.closest("form") ||
        input.closest('[class*="ChatInput"]') ||
        input.closest('[class*="Input"]') ||
        input.parentElement;

      if (!composer) return false;

      let host = composer.querySelector(
        ".askops-live-suggestions-host"
      ) as HTMLDivElement | null;

      if (!host) {
        host = document.createElement("div");
        host.className = "askops-live-suggestions-host";
        // Position host absolutely ABOVE the input, not in document flow
        host.style.position = "absolute";
        host.style.bottom = "100%";
        host.style.left = "0";
        host.style.right = "0";
        host.style.zIndex = "9999";
        host.style.marginBottom = "8px";
        // Ensure composer is positioned so absolute positioning works
        if (getComputedStyle(composer).position === "static") {
          composer.style.position = "relative";
        }
        composer.appendChild(host);
      }

      setPortalHost(host);

      cleanupInputListeners?.();

      const handleInput = () => {
        if (isResponseInProgress) return;
        setDraft(input.value || "");
      };

      const handleFocus = () => {
        if (isResponseInProgress) {
          setIsFocused(false);
          return;
        }

        setIsFocused(true);
        setDraft(input.value || "");
      };

      const handleBlur = () => {
        window.setTimeout(() => {
          setIsFocused(false);
        }, 160);
      };

      input.addEventListener("input", handleInput);
      input.addEventListener("focus", handleFocus);
      input.addEventListener("blur", handleBlur);

      cleanupInputListeners = () => {
        input.removeEventListener("input", handleInput);
        input.removeEventListener("focus", handleFocus);
        input.removeEventListener("blur", handleBlur);
      };

      return true;
    };

    attachToCopilotInput();

    const observer = new MutationObserver(() => {
      attachToCopilotInput();

      if (!isResponseInProgress) return;

      const responseStartedAt = responseStartedAtRef.current;
      const enoughTimePassed =
        responseStartedAt !== null && Date.now() - responseStartedAt > 800;

      if (enoughTimePassed && !isCopilotCurrentlyResponding()) {
        onResponseCompleted();
      }
    });

    observer.observe(containerRef.current, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });

    const intervalId = window.setInterval(() => {
      if (!isResponseInProgress) return;

      const responseStartedAt = responseStartedAtRef.current;
      const enoughTimePassed =
        responseStartedAt !== null && Date.now() - responseStartedAt > 800;

      if (enoughTimePassed && !isCopilotCurrentlyResponding()) {
        onResponseCompleted();
      }
    }, 500);

    return () => {
      observer.disconnect();
      window.clearInterval(intervalId);
      cleanupInputListeners?.();
    };
  }, [containerRef, agentId, isResponseInProgress, onResponseCompleted]);

  const suggestions = useMemo(() => {
    return getTypingSuggestions(agentId, draft);
  }, [agentId, draft]);

  const shouldShow =
    !!portalHost &&
    !!inputEl &&
    isFocused &&
    !isResponseInProgress &&
    suggestions.length > 0;

  if (!shouldShow) return null;

  return createPortal(
    <div className="mt-2 rounded-2xl border border-slate-200 bg-white shadow-lg flex flex-col max-h-[260px] w-full">
      <div className="sticky top-0 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400 bg-white rounded-t-2xl border-b border-slate-100">
        Suggestions
      </div>

      <div className="overflow-y-auto flex-1 px-2 py-2">
        <div className="space-y-1">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();

                if (!inputEl || isResponseInProgress) return;

                setNativeInputValue(inputEl, suggestion.text);
                setDraft(suggestion.text);
                setIsFocused(true);
              }}
              className="group flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-blue-50"
            >
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-medium text-slate-800 group-hover:text-blue-800">
                  {suggestion.title}
                </span>

                {suggestion.subtitle ? (
                  <span className="mt-0.5 block truncate text-xs text-slate-400">
                    {suggestion.subtitle}
                  </span>
                ) : null}
              </span>

              <ArrowRight
                size={14}
                className="shrink-0 text-slate-300 group-hover:text-blue-600"
              />
            </button>
          ))}
        </div>
      </div>
    </div>,
    portalHost
  );
}

/* ------------------------------ Thread Pane ------------------------------ */

function ThreadChatPane({
  thread,
  isActive,
  onActionSuggestion,
  onMarkThreadUsed,
  onToolUsed,
  onNewPrompt,
}: {
  thread: ChatThread;
  isActive: boolean;
  onActionSuggestion: (s: any) => void;
  onMarkThreadUsed: (threadId: string, text: string) => void;
  onToolUsed: (toolName: string) => void;
  onNewPrompt: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isResponseInProgress, setIsResponseInProgress] = useState(false);
  const [toolResetToken, setToolResetToken] = useState(0);

  const getCurrentInputValue = () => {
    if (!containerRef.current || !isActive) return "";

    const input = containerRef.current.querySelector(
      "textarea, input"
    ) as HTMLTextAreaElement | HTMLInputElement | null;

    return input?.value?.trim() || "";
  };

  const handlePotentialSend = () => {
    const value = getCurrentInputValue();

    if (!value) return;

    onNewPrompt();

    onMarkThreadUsed(thread.id, value);

    setIsResponseInProgress(true);
    setToolResetToken((t) => t + 1);
  };

  return (
    <div
      ref={containerRef}
      data-thread-id={thread.id}
      className={isActive ? "block h-full" : "hidden h-full"}
      onSubmitCapture={() => {
        handlePotentialSend();
      }}
      onKeyDownCapture={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          handlePotentialSend();
        }
      }}
    >
      <div className="relative h-full">
        <ChatSurface
          runtimeUrl={thread.runtimeUrl}
          agent={thread.agentId}
          agentLabel={thread.agentLabel}
          chatKey={thread.sessionKey}
          onActionSuggestion={onActionSuggestion}
          onToolUsed={onToolUsed}
          resetToken={toolResetToken}
        />

        <CopilotTypingSuggestions
          containerRef={containerRef}
          agentId={thread.agentId}
          isResponseInProgress={isResponseInProgress}
          onResponseCompleted={() => {
            setIsResponseInProgress(false);
          }}
        />
      </div>
    </div>
  );
}

/* ----------------------------- Main UI Shell ----------------------------- */

export default function AskOpsContent({
  config,
  setConfig,
  chatKey,
  setChatKey,
  selectedPath,
  setSelectedPath,
}: {
  config: { runtimeUrl: string; agent: string };
  setConfig: (v: { runtimeUrl: string; agent: string }) => void;
  chatKey: number;
  setChatKey: React.Dispatch<React.SetStateAction<number>>;
  selectedPath: string[];
  setSelectedPath: React.Dispatch<React.SetStateAction<string[]>>;
}) {
  const router = useRouter();
  const authAccount = useAuthStore((s) => s.account);
  const username = authAccount?.displayName ?? authAccount?.email ?? undefined;
  const isOrderEntryActive = config.agent === ORDER_ENTRY_AGENT_ID || selectedPath[0] === "AskOrderEntry";

  const setActiveAgentConfig = (
    nextConfig: { runtimeUrl: string; agent: string },
    _path: string[],
  ) => {
    setConfig(nextConfig);
  };

  const [expandedParentId, setExpandedParentId] = useState<string | null>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isHistoryCollapsed, setIsHistoryCollapsed] = useState(false);
  const [isHistoryVisible, setIsHistoryVisible] = useState(false);

  const [historyState, setHistoryState] = useState<ChatHistoryState>({
    threadsByAgent: {},
    activeThreadIdByAgent: {},
  });

  const [historyLoaded, setHistoryLoaded] = useState(false);

  // Make nav data stateful so runtime-injected dynamic agents can be added
  const [navSections, setNavSections] = useState<NavSection[]>(navData);

  // Self-heal: CopilotKit logs this via console.error rather than throwing,
  // so our React error boundary never sees it. Only act when the CURRENTLY
  // stored selection is actually malformed (not a plain "/api/copilotkit/..."
  // path) — a well-formed selection whose upstream agent id is simply unknown
  // to the backend must surface normally, not get silently wiped.
  useEffect(() => {
    const HEAL_FLAG = "askops-auto-heal-attempted";
    const originalConsoleError = console.error;

    console.error = (...args: unknown[]) => {
      originalConsoleError(...args);

      const text = args.map((a) => (typeof a === "string" ? a : "")).join(" ");
      const looksLikeRuntimeInfoFailure =
        text.includes("runtime_info_fetch_failed") ||
        text.includes("Runtime info request failed");

      if (!looksLikeRuntimeInfoFailure || sessionStorage.getItem(HEAL_FLAG)) {
        return;
      }

      try {
        const raw = localStorage.getItem(SELECTED_AGENT_STORAGE_KEY);
        const runtimeUrl = raw ? JSON.parse(raw)?.runtimeUrl : undefined;
        const isMalformed = !runtimeUrl || !String(runtimeUrl).startsWith("/api/copilotkit");

        if (isMalformed) {
          sessionStorage.setItem(HEAL_FLAG, "1");
          localStorage.removeItem(SELECTED_AGENT_STORAGE_KEY);
          window.location.reload();
        }
      } catch {
        // ignore — don't let a parsing error trigger an unwanted reload
      }
    };

    return () => {
      console.error = originalConsoleError;
    };
  }, []);

  useEffect(() => {
    const loaded = loadChatHistory();
    setHistoryState(loaded);
    setHistoryLoaded(true);
  }, []);

  useEffect(() => {
    const restoreSelectedAgent = () => {
      const savedAgent = localStorage.getItem(SELECTED_AGENT_STORAGE_KEY);

      if (!savedAgent) return;

      try {
        const parsed = JSON.parse(savedAgent);

        const agentId: string = parsed.agentId;
        const runtimeUrl: string = parsed.runtimeUrl;
        const label: string = parsed.label ?? parsed.agentId;
        const restoredPath: string[] = parsed.path ?? ["askops"];

        // Guard against stale/malformed entries (e.g. a raw backend URL that was
        // never meant to be passed to CopilotKit directly) saved before this check existed.
        if (!agentId || !runtimeUrl || !runtimeUrl.startsWith("/api/copilotkit")) {
          localStorage.removeItem(SELECTED_AGENT_STORAGE_KEY);
          return;
        }

        // Use the existing persona when its path and runtime already match.
        setNavSections((prev) => {
          if (restoredPath[0] === "AskInventory" || prev.some((section) => section.items.some((item) =>
            item.path[0] === restoredPath[0] &&
            item.agent === agentId &&
            item.runtimeUrl === runtimeUrl
          ))) return prev;

          const withoutExisting = prev.map((section) => ({
            ...section,
            items: section.items.filter((item) => item.id !== restoredPath[0]),
          }));

          const dynamicParent: NavParent = {
            id: restoredPath[0],
            label: label,
            icon: "bot",
            type: "chat",
            path: [restoredPath[0]],
            runtimeUrl,
            agent: agentId,
            color: iconColors.agent,
            info: true,
            children: [],
          };

          const idx = withoutExisting.findIndex((s) => s.section === "CAPABILITIES");
          const next = withoutExisting.slice();

          if (idx !== -1) {
            next[idx] = { ...next[idx], items: [dynamicParent, ...next[idx].items] };
          } else {
            next[0] = { ...next[0], items: [dynamicParent, ...next[0].items] };
          }

          return next;
        });

        // restore config / selected path using parsed values
        setActiveAgentConfig({ agent: agentId, runtimeUrl }, restoredPath);
        setSelectedPath(restoredPath);
        setChatKey((k) => k + 1);

        if (restoredPath?.length > 0) {
          setExpandedParentId(restoredPath[0]);
        }
      } catch (error) {
        console.error("Failed to restore selected agent", error);
      }
    };

    // Run on mount, and again whenever "Run test" stores a new selection while
    // AskOps is already mounted (same-route navigation doesn't remount the page).
    restoreSelectedAgent();
    window.addEventListener(SELECTED_AGENT_EVENT, restoreSelectedAgent);
    return () => window.removeEventListener(SELECTED_AGENT_EVENT, restoreSelectedAgent);
  }, []);

  useEffect(() => {
    if (!historyLoaded) return;
    saveChatHistory(historyState);
  }, [historyState, historyLoaded]);

  const header = getHeaderText(selectedPath, username);

  const getAgentDisplayName = (agentId: string) => {
    if (agentId === "askops-agent") return "AskOps";

    // prefer dynamic label from navSections if present
    for (const section of navSections) {
      for (const item of section.items) {
        if (item.agent === agentId) return item.label;
        if (item.id === `dynamic-${agentId}`) return item.label;
      }
    }

    const map: Record<string, string> = {
      "askops-agent": "AskOps",
      "disco-agent": "AskDisconnect",
      "inventory-agent": "AskInventory",
      "dbx-ccm-agent": "Genie",
      "oe-rag-agent": "AskOrderEntry",
      "askgreg-agent": "AskGreg",
    };

    return map[agentId] || agentId;
  };

  const activeTools = useMemo(() => {
    return AGENT_TOOLS_MAP[config.agent] || [];
  }, [config.agent]);
  const [usedTools, setUsedTools] = useState<string[]>([]);
  useEffect(() => {
    setUsedTools([]);
  }, [config.agent]);

  const currentAgentId = config.agent;
  const currentThreads = historyState.threadsByAgent[currentAgentId] || [];
  const activeThreadId =
    historyState.activeThreadIdByAgent[currentAgentId] || null;

  const activeThread =
    currentThreads.find((t) => t.id === activeThreadId && !t.archived) || null;

  const allThreads = useMemo(
    () => Object.values(historyState.threadsByAgent).flat(),
    [historyState.threadsByAgent]
  );

  const updateThreadUsage = (threadId: string, text: string) => {
    if (!text?.trim()) return;

    setHistoryState((prev) => {
      const nextThreadsByAgent = { ...prev.threadsByAgent };

      for (const agentId of Object.keys(nextThreadsByAgent)) {
        const threads = nextThreadsByAgent[agentId] || [];

        const threadIndex = threads.findIndex(
          (t) => t.id === threadId
        );

        if (threadIndex === -1) continue;

        const existingThread = threads[threadIndex];

        const updatedThread: ChatThread = {
          ...existingThread,
          title: existingThread.title.startsWith("New ")
            ? text.slice(0, 50)
            : existingThread.title,
          preview: text,
          hasMessages: true,
          updatedAt: getNowIso(),
        };

        const reorderedThreads = [
          updatedThread,
          ...threads.filter((t) => t.id !== threadId),
        ];

        nextThreadsByAgent[agentId] = reorderedThreads;
      }

      return {
        ...prev,
        threadsByAgent: nextThreadsByAgent,
      };
    });
  };

  const createNewThread = (params?: {
    title?: string;
    agentId?: string;
    runtimeUrl?: string;
    selectedPath?: string[];
    preview?: string;
    forceCreate?: boolean;
  }) => {
    setUsedTools([]);
    const threadAgentId = params?.agentId ?? config.agent;
    const threadRuntimeUrl = params?.runtimeUrl ?? config.runtimeUrl;
    const threadSelectedPath = params?.selectedPath ?? selectedPath;
    const agentLabel = getAgentDisplayName(threadAgentId);

    const existingThreads = historyState.threadsByAgent[threadAgentId] || [];
    const currentActiveId =
      historyState.activeThreadIdByAgent[threadAgentId] || null;

    const currentActiveThread =
      existingThreads.find((t) => t.id === currentActiveId && !t.archived) ||
      null;

    if (
      !params?.forceCreate &&
      currentActiveThread &&
      !currentActiveThread.hasMessages &&
      !currentActiveThread.preview
    ) {
      setActiveAgentConfig({
        runtimeUrl: currentActiveThread.runtimeUrl,
        agent: currentActiveThread.agentId,
      }, currentActiveThread.selectedPath);

      setSelectedPath(currentActiveThread.selectedPath);
      setChatKey(currentActiveThread.sessionKey);

      return currentActiveThread;
    }

    const newThread: ChatThread = {
      id: generateThreadId(),
      title: params?.title || getDefaultThreadTitle(agentLabel),
      agentId: threadAgentId,
      agentLabel,
      runtimeUrl: threadRuntimeUrl,
      selectedPath: threadSelectedPath,
      createdAt: getNowIso(),
      updatedAt: getNowIso(),
      preview: params?.preview || "",
      hasMessages: !!params?.preview?.trim(),
      sessionKey: Date.now(),
    };

    localStorage.setItem(
      SELECTED_AGENT_STORAGE_KEY,
      JSON.stringify({
        agentId: threadAgentId,
        runtimeUrl: threadRuntimeUrl,
        path: threadSelectedPath,
      })
    );

    setHistoryState((prev) => ({
      threadsByAgent: {
        ...prev.threadsByAgent,
        [threadAgentId]: [
          newThread,
          ...(prev.threadsByAgent[threadAgentId] || []),
        ],
      },
      activeThreadIdByAgent: {
        ...prev.activeThreadIdByAgent,
        [threadAgentId]: newThread.id,
      },
    }));

    setActiveAgentConfig({
      runtimeUrl: threadRuntimeUrl,
      agent: threadAgentId,
    }, threadSelectedPath);

    setSelectedPath(threadSelectedPath);
    setChatKey(newThread.sessionKey);

    return newThread;
  };
  const isAskInventoryActive = selectedPath[0] === "AskInventory";
  const isAskDisconnectActive = selectedPath[0] === "AskDisconnect";
  const isAskInventoryDashboard =
    isAskInventoryActive &&
    (
      selectedPath.length === 1 ||
      selectedPath[1] === "kpi-intelligence"
    );
  const inventoryAccessPath = selectedPath[1] === "demarc"
    ? "/inventory/demarc"
    : selectedPath[1] === "catalog"
      ? "/inventory/catalog"
    : selectedPath[1] === "inventory"
      ? "/inventory/upload"
      : selectedPath[1] === "ai-image-analyzer"
        ? "/inventory/inventory-training"
        : "/inventory/kpi-intelligence";

  const selectInventoryView = (path: string[]) => {
    localStorage.setItem(SELECTED_AGENT_STORAGE_KEY, JSON.stringify({
      agentId: config.agent,
      runtimeUrl: config.runtimeUrl,
      path,
    }));
    setSelectedPath(path);
    setExpandedParentId("AskInventory");
    setIsHistoryVisible(false);
  };

  const returnToPreviousAskOpsAgent = () => {
    const storedSelection = sessionStorage.getItem(ASKOPS_ORDER_ENTRY_RETURN_SELECTION_KEY);
    sessionStorage.removeItem(ASKOPS_ORDER_ENTRY_RETURN_SELECTION_KEY);

    let previousSelection = {
      agentId: "askops-agent",
      runtimeUrl: "/api/copilotkit/askops",
      path: ["askops"],
    };

    try {
      const parsed = storedSelection ? JSON.parse(storedSelection) : null;
      if (
        parsed?.agentId &&
        typeof parsed.runtimeUrl === "string" &&
        parsed.runtimeUrl.startsWith("/api/copilotkit") &&
        Array.isArray(parsed.path) &&
        parsed.path.every((part: unknown) => typeof part === "string")
      ) {
        previousSelection = parsed;
      }
    } catch {
      // Fall back to AskOps home if the saved selection is malformed.
    }

    localStorage.setItem(SELECTED_AGENT_STORAGE_KEY, JSON.stringify(previousSelection));
    setActiveAgentConfig({
      agent: previousSelection.agentId,
      runtimeUrl: previousSelection.runtimeUrl,
    }, previousSelection.path);
    setSelectedPath(previousSelection.path);
    setChatKey((current) => current + 1);
  };

  const requestMainSsoToken = (agentId: string) => {
    if (agentId !== "askops-agent" && agentId !== "disco-agent") return;

    void acquireToken().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes("Redirecting to login") && !message.includes("Redirecting to re-authenticate")) {
        console.error("[AskOps Auth] Main SSO token request failed:", error);
      }
    });
  };

  const switchToAgent = ({
    agentId,
    runtimeUrl,
    path,
  }: {
    agentId: string;
    runtimeUrl: string;
    path: string[];
  }) => {
    setUsedTools([]);
    if (agentId === ORDER_ENTRY_AGENT_ID && config.agent !== ORDER_ENTRY_AGENT_ID) {
      sessionStorage.setItem(ASKOPS_ORDER_ENTRY_RETURN_SELECTION_KEY, JSON.stringify({
        agentId: config.agent,
        runtimeUrl: config.runtimeUrl,
        path: selectedPath,
      }));
    }
    localStorage.setItem(
      SELECTED_AGENT_STORAGE_KEY,
      JSON.stringify({
        agentId,
        runtimeUrl,
        path,
      })
    );
    requestMainSsoToken(agentId);

    const agentThreads = historyState.threadsByAgent[agentId] || [];
    const activeId = historyState.activeThreadIdByAgent[agentId] || null;

    const existingActiveThread =
      agentThreads.find((t) => t.id === activeId && !t.archived) ||
      agentThreads.find((t) => !t.archived) ||
      null;

    setActiveAgentConfig({
      runtimeUrl,
      agent: agentId,
    }, path);

    setSelectedPath(path);

    if (existingActiveThread) {
      setChatKey(existingActiveThread.sessionKey);

      setHistoryState((prev) => ({
        ...prev,
        activeThreadIdByAgent: {
          ...prev.activeThreadIdByAgent,
          [agentId]: existingActiveThread.id,
        },
      }));
    } else {
      createNewThread({
        agentId,
        runtimeUrl,
        selectedPath: path,
      });
    }
  };

  const openThread = (threadId: string) => {
    setUsedTools([]);
    const agentId = config.agent;
    const threads = historyState.threadsByAgent[agentId] || [];
    const thread = threads.find((t) => t.id === threadId && !t.archived);

    if (!thread) return;
    requestMainSsoToken(thread.agentId);

    localStorage.setItem(
      SELECTED_AGENT_STORAGE_KEY,
      JSON.stringify({
        agentId: thread.agentId,
        runtimeUrl: thread.runtimeUrl,
        path: thread.selectedPath,
      })
    );

    setHistoryState((prev) => ({
      ...prev,
      activeThreadIdByAgent: {
        ...prev.activeThreadIdByAgent,
        [agentId]: threadId,
      },
    }));

    setActiveAgentConfig({
      runtimeUrl: thread.runtimeUrl,
      agent: thread.agentId,
    }, thread.selectedPath);

    setSelectedPath(thread.selectedPath);
    setChatKey(thread.sessionKey);
  };

  const archiveThread = (threadId: string) => {
    const agentId = config.agent;

    setHistoryState((prev) => {
      const threads = prev.threadsByAgent[agentId] || [];

      const updatedThreads = threads.map((thread) =>
        thread.id === threadId
          ? { ...thread, archived: true, updatedAt: getNowIso() }
          : thread
      );

      const currentActiveId = prev.activeThreadIdByAgent[agentId] || null;
      let nextActiveId = currentActiveId;

      if (currentActiveId === threadId) {
        nextActiveId = updatedThreads.find((t) => !t.archived)?.id ?? null;
      }

      return {
        threadsByAgent: {
          ...prev.threadsByAgent,
          [agentId]: updatedThreads,
        },
        activeThreadIdByAgent: {
          ...prev.activeThreadIdByAgent,
          [agentId]: nextActiveId,
        },
      };
    });
  };

  useEffect(() => {
    if (!historyLoaded) return;

    const agentThreads = historyState.threadsByAgent[config.agent] || [];
    const savedActiveId =
      historyState.activeThreadIdByAgent[config.agent] || null;

    const matchesSelection = (thread: ChatThread) =>
      !thread.archived &&
      thread.runtimeUrl === config.runtimeUrl &&
      JSON.stringify(thread.selectedPath) === JSON.stringify(selectedPath);
    const restoredThread =
      agentThreads.find((t) => t.id === savedActiveId && matchesSelection(t)) ||
      agentThreads.find(matchesSelection) ||
      null;

    if (restoredThread) {
      if (savedActiveId !== restoredThread.id) {
        setHistoryState((prev) => ({
          ...prev,
          activeThreadIdByAgent: {
            ...prev.activeThreadIdByAgent,
            [config.agent]: restoredThread.id,
          },
        }));
      }

      if (chatKey !== restoredThread.sessionKey) {
        setChatKey(restoredThread.sessionKey);
      }

      const selectedPathChanged =
        JSON.stringify(selectedPath) !==
        JSON.stringify(restoredThread.selectedPath);

      if (selectedPathChanged) {
        setSelectedPath(restoredThread.selectedPath);
      }

      if (
        config.runtimeUrl !== restoredThread.runtimeUrl ||
        config.agent !== restoredThread.agentId
      ) {
        setActiveAgentConfig({
          runtimeUrl: restoredThread.runtimeUrl,
          agent: restoredThread.agentId,
        }, restoredThread.selectedPath);
      }

      return;
    }

    createNewThread({
      agentId: config.agent,
      runtimeUrl: config.runtimeUrl,
      selectedPath,
      forceCreate: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.agent, historyLoaded]);

  const onParentClick = (
    parent: NavParent,
  ) => {
    if (
      parent.type === "link" &&
      parent.url
    ) {
      window.open(
        parent.url,
        "_blank",
        "noopener,noreferrer",
      );

      return;
    }

    if (
      parent.type === "comingsoon"
    ) {
      return;
    }

    /*
     * Render a dashboard locally in the
     * existing AskOps content area.
     */
   if (parent.type === "dashboard") {
  selectInventoryView([
    "AskInventory",
    "kpi-intelligence",
  ]);

  return;
}

    /*
     * Normal page navigation.
     */
    if (
      parent.type === "navigate" &&
      parent.route
    ) {
      setSelectedPath([
        ...parent.path,
      ]);

      router.push(parent.route);

      return;
    }

    /*
     * Existing chat-persona behavior.
     */
    setExpandedParentId(
      (previous) =>
        previous === parent.id
          ? null
          : parent.id,
    );

    if (
      parent.type === "chat" &&
      parent.runtimeUrl &&
      parent.agent
    ) {
      switchToAgent({
        agentId: parent.agent,
        runtimeUrl:
          parent.runtimeUrl,
        path: parent.path,
      });
    }
  };

  const setParentChatContext = (parentId: string) => {
    for (const section of navSections) {
      for (const parent of section.items) {
        if (parent.id === parentId && parent.children) {
          const firstChatChild =
            parent.children.find((c) => c.type === "chat") ||
            parent.children[0];

          if (!firstChatChild) return;

          setExpandedParentId(parent.id);
          setSelectedPath([...firstChatChild.path]);

          if (
            firstChatChild.type === "chat" &&
            firstChatChild.runtimeUrl &&
            firstChatChild.agent
          ) {
            switchToAgent({
              agentId: firstChatChild.agent,
              runtimeUrl: firstChatChild.runtimeUrl,
              path: firstChatChild.path,
            });
          }

          return;
        }
      }
    }
  };

  const onChildClick = async (
    child: NavChild,
  ) => {
    if (child.path[0] === "AskInventory") {
      selectInventoryView([...child.path]);
      return;
    }

    /*
     * Render KPI Intelligence locally.
     */
    if (
      child.type === "dashboard"
    ) {
      setSelectedPath([
        ...child.path,
      ]);

      setExpandedParentId(
        child.path[0],
      );

      setIsHistoryVisible(false);

      return;
    }

    /*
     * Existing child chat behavior.
     */
    if (
      child.type === "chat" &&
      child.runtimeUrl &&
      child.agent
    ) {
      switchToAgent({
        agentId: child.agent,
        runtimeUrl:
          child.runtimeUrl,
        path: child.path,
      });

      return;
    }

    /*
     * Existing module-page navigation.
     */
    if (
      child.type === "navigate" &&
      child.route
    ) {
      if (child.id === "home") {
        StorageUtils.safeRemoveSessionItem("selectedRole");
        StorageUtils.safeRemoveSessionItem("selectedNetwork");
      } else {
        StorageUtils.safeSetSessionItem(
          "selectedRole",
          "order-entry",
        );

        StorageUtils.safeSetSessionItem(
          "selectedNetwork",
          "GREEN",
        );
      }

      setSelectedPath([
        ...child.path,
      ]);

      router.push(child.route);

      return;
    }

    /*
     * Existing external-link behavior.
     */
    if (
      child.type === "link" &&
      child.url
    ) {
      const parentId =
        child.path[0];

      setParentChatContext(
        parentId,
      );

      window.open(
        child.url,
        "_blank",
        "noopener,noreferrer",
      );
    }
  };

  const onActionSuggestion = (s: any) => {
    const textToAsk = s.text || s.title;
    if (!textToAsk || !activeThread) return;

    updateThreadUsage(activeThread.id, textToAsk);

    setTimeout(() => {
      populateCopilotInput(textToAsk, activeThread.id);
    }, 0);
  };

  const getAgentAccessLevel = (agentId: string) => {
    for (const section of navSections) {
      for (const item of section.items) {
        if (item.agent === agentId) {
          return item.accessLevel || "full";
        }
      }
    }
    return "full";
  };

  const personaAccessStyles = {
    full: {
      color: "#16a34a",
      bg: "bg-green-50",
      border: "border-green-500",
      text: "text-green-700",
    },
    restricted: {
      color: "#f59e0b",
      bg: "bg-amber-50",
      border: "border-amber-500",
      text: "text-amber-700",
    },
    limited: {
      color: "#2563eb",
      bg: "bg-blue-50",
      border: "border-blue-500",
      text: "text-blue-700",
    },
    none: {
      color: "#dc2626",
      bg: "bg-red-50",
      border: "border-red-500",
      text: "text-red-700",
    },
  };

  return (
    <div>
      <div className="flex items-center gap-2 px-6 py-3 text-sm text-gray-500">
        <Home size={12} />

        {selectedPath.map((p, idx) => (
          <div key={`${p}-${idx}`} className="flex items-center gap-1">
            <ChevronRight size={12} />

            <span className="text-blue-600">
              {p.replace(/\b\w/g, (c) => c.toUpperCase())}
            </span>
          </div>
        ))}
      </div>

      <div className="flex h-screen bg-slate-50 askops-screen">
        <aside
          className={`
            ${isSidebarCollapsed ? "w-[84px]" : "w-[290px]"}
            border-r bg-white py-5 overflow-y-auto transition-all duration-300
          `}
        >
          <div
            className={`mb-4 flex items-center ${isSidebarCollapsed
              ? "justify-center px-2"
              : "justify-between px-4"
              }`}
          >
            {!isSidebarCollapsed && (
              <div className="text-xs font-medium text-slate-500">
                Navigation
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setIsSidebarCollapsed((prev) => !prev);
              }}
              className="rounded-md p-2 text-slate-500 hover:bg-slate-100 transition"
            >
              {isSidebarCollapsed ? (
                <ChevronRight size={16} />
              ) : (
                <ChevronLeft size={16} />
              )}
            </button>
          </div>

          <div className={isSidebarCollapsed ? "px-2" : "px-4"}>
            {navSections.map((section) => (
              <div key={section.section} className="mb-5">
                {!isSidebarCollapsed && (
                  <>
                    <div className="mb-2 text-[11px] uppercase tracking-wide text-slate-400">
                      {section.section}
                    </div>

                    {section.subTitle && (
                      <p className="text-xs text-gray-500 italic mb-2">
                        {section.subTitle}
                      </p>
                    )}
                  </>
                )}

                {section.items.map((item) => {
                  const ParentIcon = item.icon ? iconMap[item.icon] : null;
                  const hasChildren = !!item.children?.length;
                  const accessStyle =
                    item.accessLevel === "full"
                      ? personaAccessStyles.full
                      : item.accessLevel === "restricted"
                        ? personaAccessStyles.restricted
                        : item.accessLevel === "limited"
                          ? personaAccessStyles.limited
                          : personaAccessStyles.none;
                  const checkboxClass =
                    item.id === "askops"
                      ? "border-green-500 bg-green-500"
                      : item.id === "AskDisconnect" ||
                        item.id === "AskInventory" ||
                        item.id === "AskOrderEntry" ||
                        item.id === "AskNetworkPlanning" ||
                        item.id === "AskIncidentManagement" ||
                        item.id === "AskChangeManagement"
                        ? "border-amber-500 bg-amber-500"
                        : item.id === "Genie"
                          ? "border-blue-500 bg-blue-500"
                          : "border-slate-300 bg-white";

                  return (
                    <div key={item.id} className="relative mb-1">
                      <div className="relative group">
                        <button
                          type="button"
                          disabled={item.type === "comingsoon"}
                          onClick={() => {
                            if (item.type !== "comingsoon") {
                              onParentClick(item);
                            }
                          }}
                          className={`group flex w-full items-center rounded-lg text-sm transition
                            ${isSidebarCollapsed
                              ? "justify-center px-2 py-2.5"
                              : "justify-between px-3 py-2"
                            }
                            ${item.type === "comingsoon"
                              ? "hover:bg-slate-50 text-gray-400 pointer-events-none cursor-not-allowed"
                              : selectedPath[0] === item.path[0]
                                ? `${accessStyle.bg} ${accessStyle.text} border-l-2 ${accessStyle.border}`
                                : "text-gray-700 hover:bg-slate-50"

                            }
                          `}
                        >
                          <span
                            className={`flex items-center ${isSidebarCollapsed ? "justify-center" : "gap-2"
                              }`}
                          >
                            {/* Selection Indicator */}

                            {item.type !== "comingsoon" && !isSidebarCollapsed && (

                              <div
                                className={`flex h-4 w-4 items-center justify-center rounded border text-white ${selectedPath[0] === item.path[0]
                                  ? checkboxClass
                                  : "border-slate-300 bg-white"
                                  }`}
                              >

                                {selectedPath[0] === item.path[0] && (
                                  <Check size={10} />
                                )}
                              </div>
                            )}

                            {ParentIcon ? (
                              <ParentIcon size={15} color={item.color} />
                            ) : null}

                            {!isSidebarCollapsed && (
                              <span className="text-[15px]">
                                {item.label}
                              </span>
                            )}
                          </span>

                          {!isSidebarCollapsed && (
                            <span className="flex items-center gap-2">
                              {item.type === "comingsoon" && (
                                <span className="flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700 border border-violet-200">
                                  <Rocket size={10} />
                                  Soon
                                </span>
                              )}

                              {item.info && item.description ? (
                                <div className="relative inline-block">
                                  <InfoIcon size={14} className="cursor-help text-slate-400 hover:text-slate-600 transition peer" />
                                  <div className="absolute bottom-full right-0 mb-2 hidden peer-hover:block z-50 w-48 rounded-lg bg-slate-900 px-3 py-2 text-xs text-white shadow-lg whitespace-normal pointer-events-none">
                                    {item.description}
                                    <div className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-slate-900"></div>
                                  </div>
                                </div>
                              ) : item.info ? (
                                <InfoIcon size={14} />
                              ) : null}

                              {hasChildren ? (
                                expandedParentId === item.id ? (
                                  <ChevronDown size={14} />
                                ) : (
                                  <ChevronRight size={14} />
                                )
                              ) : null}
                            </span>
                          )}
                        </button>

                        {isSidebarCollapsed && (
                          <div className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-xs text-white opacity-0 shadow-md transition-opacity duration-200 group-hover:opacity-100">
                            {item.label}
                          </div>
                        )}
                      </div>

                      {hasChildren && expandedParentId === item.id && (
                        <div
                          className={`mt-1 space-y-1 ${isSidebarCollapsed
                            ? "ml-0 flex flex-col items-center"
                            : "ml-5"
                            }`}
                        >
                          {item.children!.map((child) => {
                            const ChildIcon = child.icon
                              ? iconMap[child.icon]
                              : null;

                            const isChildActive =
                              selectedPath.length > 1 &&
                              child.path &&
                              selectedPath[0] === child.path[0] &&
                              selectedPath[1] === child.path[1];

                            return (
                              <div key={child.id} className="relative group">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onChildClick(child);
                                  }}
                                  className={`relative flex items-center rounded-md py-1.5 transition
                                    ${isSidebarCollapsed
                                      ? "justify-center px-2 w-10"
                                      : "w-full gap-2 pl-2"
                                    }
                                    ${isChildActive
                                      ? "bg-blue-100 text-blue-900 border-l-4 border-blue-600"
                                      : "hover:bg-slate-50"
                                    }
                                    ${child.isDisabled ? "cursor-not-allowed opacity-50" : ""}
                                  `}
                                  disabled={child.isDisabled}
                                >
                                  {ChildIcon ? <ChildIcon size={16} /> : null}

                                  {!isSidebarCollapsed && (
                                    <span className="text-[14px]">
                                      {child.label}
                                    </span>
                                  )}
                                </button>

                                {isSidebarCollapsed && (
                                  <div className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-xs text-white opacity-0 shadow-md transition-opacity duration-200 group-hover:opacity-100">
                                    {child.label}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </aside>

        <div className="flex-1 flex flex-col p-4 overflow-hidden">
          {!isAskInventoryActive && !isAskDisconnectActive && (
            <div className="mb-3 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-50">
                  <Sparkles
                    size={18}
                    className="text-blue-600"
                  />
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-[18px] font-semibold text-slate-900">
                      {header.title}
                    </h1>

                    {activeThread && (
                      <span
                        className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium border ${activeThread.agentId === "askops-agent"
                          ? "bg-green-50 border-green-500 text-green-700"
                          : activeThread.agentId === "dbx-ccm-agent"
                            ? "bg-blue-50 border-blue-500 text-blue-700"
                            : "bg-amber-50 border-amber-500 text-amber-700"
                          }`}
                      >
                        {activeThread.agentLabel}
                      </span>
                    )}
                  </div>

                  <p className="mt-1 text-[15px] text-slate-500">
                    {header.subtitle}
                  </p>

                  {usedTools.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-400">
                        Tools used:
                      </span>

                      {usedTools.map((tool) => (
                        <span
                          key={tool}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600"
                        >
                          {tool}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-3">
                <MessageCirclePlus
                  size={28}
                  className="cursor-pointer"
                  color="blue"
                  onClick={() =>
                    createNewThread({
                      agentId: config.agent,
                      runtimeUrl: config.runtimeUrl,
                      selectedPath,
                    })
                  }
                />

                <button
                  type="button"
                  onClick={() =>
                    setIsHistoryVisible(!isHistoryVisible)
                  }
                  className="hidden md:flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition font-medium text-sm"
                >
                  <MessageCircle size={16} />

                  {isHistoryVisible
                    ? "Hide History"
                    : "History"}
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-auto rounded-2xl border bg-white p-4">
            {isAskInventoryActive ? (
              <InventoryAccessGate
                accessPath={inventoryAccessPath}
                embedded
                redirectTo={isAskInventoryDashboard ? undefined : inventoryAccessPath}
                onNavigate={() => localStorage.setItem(SELECTED_AGENT_STORAGE_KEY, JSON.stringify({
                  agentId: "askops-agent",
                  runtimeUrl: "/api/copilotkit/askops",
                  path: ["AskInventory", "kpi-intelligence"],
                }))}
              >
                {isAskInventoryDashboard ? <KPIDashboard /> : null}
              </InventoryAccessGate>
            ) : (
              <AskDisconnectAccessGate embedded={isAskDisconnectActive}>
                <OrderEntryAccessGate
                  enabled={isOrderEntryActive}
                  onBack={returnToPreviousAskOpsAgent}
                  embedded
                >
                  <div className="relative h-full">
                    {activeThread && (
                      <ThreadChatPane
                        key={activeThread.id}
                        thread={activeThread}
                        isActive
                        onActionSuggestion={onActionSuggestion}
                        onMarkThreadUsed={updateThreadUsage}
                        onNewPrompt={() => {
                          setUsedTools([]);
                        }}
                        onToolUsed={(toolName) => {
                          setUsedTools((prev) =>
                            prev.includes(toolName)
                              ? prev
                              : [...prev, toolName]
                          );
                        }}
                      />
                    )}
                  </div>
                </OrderEntryAccessGate>
              </AskDisconnectAccessGate>
            )}
          </div>
        </div>

        {isHistoryVisible &&
          !isAskInventoryActive &&
          !isAskDisconnectActive && (
            <HistoryChatsSidebar
              threads={currentThreads}
              activeThreadId={activeThreadId}
              onSelect={openThread}
              onArchive={archiveThread}
              isCollapsed={isHistoryCollapsed}
              onToggleCollapse={() =>
                setIsHistoryCollapsed((prev) => !prev)
              }
            />
          )}
      </div>

    </div>
  );
}