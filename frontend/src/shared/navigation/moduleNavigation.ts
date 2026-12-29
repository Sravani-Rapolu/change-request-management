export type AppModuleId = "home" | "disconnect" | "network-planning" | "im-change-ui" | "agent-catalog" | "inventory";

export type AppModuleMeta = {
  id: AppModuleId;
  basePath: string;
  title: string;
  subtitle: string;
  defaultRoute: string;
};

export type ModuleNavItem = {
  id: string;
  route: string;
  label: string;
  adminOnly?: boolean;
};

export const MODULE_META: Record<AppModuleId, AppModuleMeta> = {
  home: {
    id: "home",
    basePath: "/home",
    title: "AskOps",
    subtitle: "Unified operations platform",
    defaultRoute: "/home",
  },
  disconnect: {
    id: "disconnect",
    basePath: "/disconnect",
    title: "Disconnect Operations",
    subtitle: "Enterprise Platform",
    defaultRoute: "/disconnect",
  },
  "network-planning": {
    id: "network-planning",
    basePath: "/network-planning",
    title: "Voice Planning Operations Dashboard",
    subtitle: "",
    defaultRoute: "/network-planning",
  },
  "im-change-ui": {
    id: "im-change-ui",
    basePath: "/im-change-ui",
    title: "IM Change UI",
    subtitle: "IM Change User Interface",
    defaultRoute: "/im-change-ui",
  },
  "agent-catalog": {
    id: "agent-catalog",
    basePath: "/agent-catalog",
    title: "AgentOps",
    subtitle: "Agent Catalog and Operations",
    defaultRoute: "/agent-catalog",
  },
  inventory: {
    id: "inventory",
    basePath: "/inventory",
    title: "AskInventory",
    subtitle: "DEMARC and Inventory device recognition",
    defaultRoute: "/inventory/upload",
  },
  // add more modules here as needed
};

const DISCONNECT_ROUTE_MAP: Record<string, string> = {
  "disconnect-root": "/disconnect",
  "disconnect-approval": "/disconnect/approval",
  "disconnect-exceptions": "/disconnect/exceptions",
  "disconnect-onhold": "/disconnect/onhold",
  "disconnect-rejected": "/disconnect/rejected",
  "disconnect-completed": "/disconnect/completed",
  "disconnect-orders": "/disconnect/orders",
  "disconnect-analytics": "/disconnect/analytics",
  "disconnect-agent": "/disconnect/agent",
};

const disconnectRoute = (id: string, fallback: string) => DISCONNECT_ROUTE_MAP[id] ?? fallback;

const NETWORK_PLANNING_ROUTE_MAP: Record<string, string> = {
  "network-planning-root": "/network-planning",
};

const networkPlanningRoute = (id: string, fallback: string) =>
  NETWORK_PLANNING_ROUTE_MAP[id] ?? fallback;

const IM_CHANGE_UI_ROUTE_MAP: Record<string, string> = {
  "im-change-ui-root": "/im-change-ui",
};

const imChangeUiRoute = (id: string, fallback: string) =>
  IM_CHANGE_UI_ROUTE_MAP[id] ?? fallback;

export const MODULE_NAVIGATION: Record<AppModuleId, ModuleNavItem[]> = {
  home: [
    { id: "askops-home", route: "/home", label: "AskOps" },
  ],
  disconnect: [
    { id: "disconnect-root", route: disconnectRoute("disconnect-root", "@disconnect/pages/dashboard/page"), label: "Command Center" },
    { id: "disconnect-approval", route: disconnectRoute("disconnect-approval", "@disconnect/pages/approval/page"), label: "Approval Queue" },
    { id: "disconnect-exceptions", route: disconnectRoute("disconnect-exceptions", "@disconnect/pages/exceptions/page"), label: "Exception Queue" },
    { id: "disconnect-onhold", route: disconnectRoute("disconnect-onhold", "@disconnect/pages/onhold/page"), label: "On Hold Queue", adminOnly: true },
    { id: "disconnect-rejected", route: disconnectRoute("disconnect-rejected", "@disconnect/pages/rejected/page"), label: "Rejected Queue", adminOnly: true },
    { id: "disconnect-completed", route: disconnectRoute("disconnect-completed", "@disconnect/pages/completed/page"), label: "Completed Queue" },
    { id: "disconnect-orders", route: disconnectRoute("disconnect-orders", "@disconnect/pages/orders/page"), label: "All Orders", adminOnly: true },
    { id: "disconnect-analytics", route: disconnectRoute("disconnect-analytics", "@disconnect/pages/analytics/page"), label: "Analytics" },
    { id: "disconnect-agent", route: disconnectRoute("disconnect-agent", "@disconnect/pages/agent/page"), label: "Agent Explorer" },
    // { id: "disconnect-settings", route: disconnectRoute("disconnect-settings", "@disconnect/pages/settings/page"), label: "Settings" },
    // { id: "disconnect-validation", route: disconnectRoute("disconnect-validation", "@disconnect/pages/validation/page"), label: "Validation" },
  ],
  "network-planning": [
    {
      id: "network-planning-root",
      route: networkPlanningRoute("network-planning-root", "@network-planning/pages/page"),
      label: "Network Planning",
    },
  ],
  "im-change-ui": [
    {
      id: "im-change-ui-root",
      route: imChangeUiRoute("im-change-ui-root", "@im-change-ui/pages/page"),
      label: "IM Change UI",
    },
  ],
  "agent-catalog": [
    { id: "agent-catalog-root", route: "/agent-catalog", label: "Agent Catalog" },
  ],
  inventory: [
    { id: "inventory-demarc", route: "/inventory/demarc", label: "DEMARC" },
    { id: "inventory-upload", route: "/inventory/upload", label: "Inventory Upload" },
    { id: "inventory-catalog", route: "/inventory/catalog", label: "Inventory Catalog" },
    { id: "inventory-ai-image-analyzer", route: "/inventory/inventory-training", label: "Inventory Training" },
    // { id: "inventory-kpi-intelligence", route: "/inventory/kpi-intelligence", label: "KPI Intelligence" },
  ],
  // add more modules here as needed
};

export function getModuleNavigation(moduleId: AppModuleId): ModuleNavItem[] {
  return MODULE_NAVIGATION[moduleId] ?? [];
}

export function getModuleMeta(moduleId: AppModuleId): AppModuleMeta {
  return MODULE_META[moduleId];
}

export function getModuleByPathname(pathname: string): AppModuleId {
  if (!pathname) return "disconnect";
  if (pathname === "/askops" || pathname.startsWith("/askops/")) return "home";

  const sorted = Object.values(MODULE_META).sort((a, b) => b.basePath.length - a.basePath.length);
  const found = sorted.find((meta) => pathname === meta.basePath || pathname.startsWith(`${meta.basePath}/`));
  return found?.id ?? "disconnect";
}

export function getAllNavigationItems(): ModuleNavItem[] {
  return Object.values(MODULE_NAVIGATION).flat();
}

export function getNavigationLabel(pathname: string): string | undefined {
  const item = getAllNavigationItems().find((entry) => entry.route === pathname);
  return item?.label;
}

export function getModuleRouteById(moduleId: AppModuleId, routeId: string, fallback: string): string {
  const item = getModuleNavigation(moduleId).find((entry) => entry.id === routeId);
  return item?.route ?? fallback;
}

export function humanizePathSegment(segment: string): string {
  return segment
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}
