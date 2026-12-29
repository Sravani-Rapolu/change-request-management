// src/modules/inventory/components/AIImageAnalyzer/KPIDashboard.tsx

"use client";

import {
  useMemo,
  useState,
  useEffect,
} from "react";

import {
  BarChart3,
  Database,
  GitCompareArrows,
  LineChart,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
} from "lucide-react";

import { useDashboardData } from "../../hooks/useDashboardData";

import {
  ErrorState,
} from "./DashboardComponents";
import { dashboardApi } from "../../services/dashboardApi";

import OverviewTab from "./tabs/Overview";
import DeviceAnalysisTab from "./tabs/DeviceAnalysis";
import ClassAnalysisTab from "./tabs/ClassAnalysis";
import DatasetQualityTab from "./tabs/DatasetQuality";
import ModelComparisonTab from "./tabs/ModelComparison";
import KpiChatTab from "./tabs/KpiChat";

import {
  modelComparisonMock,
} from "./tabs/modelComparison.mock";

/* =========================================================
   Types
   ========================================================= */

type DashboardTab =
  | "overview"
  | "device"
  | "class"
  | "dataset"
  | "comparison"
  | "chat";

interface DashboardTabDefinition {
  id: DashboardTab;
  label: string;
  icon: typeof BarChart3;
}

/* =========================================================
   Tab configuration
   ========================================================= */

const TABS: DashboardTabDefinition[] = [
  {
    id: "overview",
    label: "Overview",
    icon: BarChart3,
  },
  {
    id: "device",
    label: "Device Analysis",
    icon: Search,
  },
  {
    id: "class",
    label: "Class Analysis",
    icon: LineChart,
  },
  {
    id: "dataset",
    label: "Dataset Quality",
    icon: Database,
  },
  {
    id: "comparison",
    label: "Model Comparison",
    icon: GitCompareArrows,
  },
  {
    id: "chat",
    label: "KPI Q&A",
    icon: MessageSquare,
  },
];

/* =========================================================
   Dashboard
   ========================================================= */

export default function KPIDashboard() {
  const [
    activeTab,
    setActiveTab,
  ] =
    useState<DashboardTab>(
      "overview",
    );

  const {
    data,
    error,
    isLoading,
    isRefreshing,
    reload,
    refresh,
  } = useDashboardData();

  const [modelType, setModelType] = useState<"master1" | "master2" | "downstream">("master1");
  const [device, setDevice] = useState<string | undefined>(undefined);
  const [modelTypesList, setModelTypesList] = useState<string[]>(["master1", "master2", "downstream"]);
  const [downstreamDevices, setDownstreamDevices] = useState<string[]>([]);

  useEffect(() => {
    // When switching to downstream: if no device selected but downstreamDevices
    // are available, auto-select the first device and skip the immediate reload.
    // The subsequent device state change will trigger reload with device.
    if (modelType === "downstream" && (!device || device === "") && downstreamDevices.length > 0) {
      setDevice(downstreamDevices[0]);
      return;
    }

    // When switching away from downstream, ensure device is cleared so it's
    // not passed to the API for master models.
    if (modelType !== "downstream" && device) {
      setDevice(undefined);
      // Let the clearing of device trigger reload below on next tick
    }

    // Reload with device only when modelType is downstream and device is set.
    void reload({ modelType, ...(modelType === "downstream" && device ? { device } : {}) });
  }, [modelType, device, downstreamDevices]);

  useEffect(() => {
    void (async () => {
      try {
        const types = await dashboardApi.getModelTypes();
        if (Array.isArray(types) && types.length) setModelTypesList(types as string[]);
      } catch {
        // ignore - fall back to defaults
      }

      try {
        const devices = await dashboardApi.getDownstreamDevices();
        if (Array.isArray(devices)) setDownstreamDevices(devices as string[]);
      } catch {
        // ignore
      }
    })();
  }, []);

  /*
   * The comparison tab currently uses isolated mock data.
   * The remaining tabs continue using useDashboardData().
   */
  const content =
    useMemo(() => {
      switch (activeTab) {
        case "comparison":
          return (
            <ModelComparisonTab
              modelTypeProp={modelType}
              device={modelType === "downstream" ? device : undefined}
            />
          );

        case "device":
          return data ? (
            <DeviceAnalysisTab
              data={data}
              modelTypeProp={modelType}
              device={modelType === "downstream" ? device : undefined}
            />
          ) : null;

        case "class":
          return data ? (
            <ClassAnalysisTab
              data={data}
            />
          ) : null;

        case "dataset":
          return data ? (
            <DatasetQualityTab
              data={data}
              modelTypeProp={modelType}
              device={modelType === "downstream" ? device : undefined}
            />
          ) : null;

        case "chat":
          return data ? (
            <KpiChatTab
              data={data}
              modelType={modelType}
              device={modelType === "downstream" ? device : undefined}
            />
          ) : null;

        case "overview":
        default:
          return data ? (
            <OverviewTab
              data={data}
            />
          ) : null;
      }
    }, [
      activeTab,
      data,
      modelType,
      device,
    ]);

  const requiresDashboardData =
    activeTab !==
    "comparison";

  const showInitialLoading =
    requiresDashboardData &&
    isLoading &&
    !data;

  const showContent =
    activeTab ===
      "comparison" ||
    (!isLoading &&
      Boolean(data));

  const handleRefresh =
    async () => {
      await refresh();
    };

  const handleRetry =
    async () => {
      await reload();
    };

  return (
    <section
      className="
        flex
        h-[calc(100vh-180px)]
        min-h-[520px]
        w-full
        flex-col
        overflow-hidden
      "
    >
      {/* Fixed dashboard header */}

      <header
        className="
          shrink-0
          border-b
          border-slate-200
          bg-white
          pb-3
        "
      >
        <div
          className="
            flex
            flex-col
            gap-3
            sm:flex-row
            sm:items-center
            sm:justify-between
          "
        >
          <div className="min-w-0">
            <h1
              className="
                truncate
                text-xl
                font-bold
                text-slate-900
              "
            >
              KPI Intelligence
              Dashboard
            </h1>

            <p
              className="
                mt-0.5
                text-xs
                leading-5
                text-slate-500
              "
            >
              Model performance,
              dataset quality,
              model comparison,
              root-cause analysis,
              and KPI Q&amp;A.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label className="sr-only">Model type</label>
            <select
              value={modelType}
              onChange={(e) => setModelType(e.target.value as any)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
            >
              {modelTypesList.map((mt) => (
                <option key={mt} value={mt}>{mt}</option>
              ))}
            </select>

            {modelType === "downstream" && (
              (downstreamDevices.length > 0) ? (
                <select
                  value={device ?? ""}
                  onChange={(e) => setDevice(e.target.value || undefined)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  <option value="">(any)</option>
                  {downstreamDevices.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              ) : (
                <input
                  aria-label="device"
                  placeholder="Device name"
                  value={device ?? ""}
                  onChange={(e) => setDevice(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                />
              )
            )}

            <button
            type="button"
            onClick={() => {
              void handleRefresh();
            }}
            disabled={
              isLoading ||
              isRefreshing
            }
            className="
              inline-flex
              h-8
              w-fit
              shrink-0
              items-center
              justify-center
              gap-1.5
              rounded-md
              border
              border-slate-300
              bg-white
              px-3
              text-xs
              font-semibold
              text-slate-700
              transition-colors
              hover:border-slate-400
              hover:bg-slate-50
              disabled:cursor-not-allowed
              disabled:opacity-50
            "
          >
            <RefreshCw
              size={13}
              className={
                isLoading ||
                isRefreshing
                  ? "animate-spin"
                  : ""
              }
            />

            {isRefreshing
              ? "Refreshing..."
              : "Refresh data"}
          </button>
            </div>
          </div>
        </header>

      {/* Fixed tab navigation */}

      <div
        className="
          shrink-0
          bg-white
          pt-3
        "
      >
        <nav
          className="
            flex
            gap-1
            overflow-x-auto
            rounded-lg
            border
            border-slate-200
            bg-white
            p-1
          "
          aria-label="KPI dashboard tabs"
        >
          {TABS.map(
            ({
              id,
              label,
              icon: Icon,
            }) => {
              const isActive =
                activeTab === id;

              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    setActiveTab(
                      id,
                    )
                  }
                  aria-current={
                    isActive
                      ? "page"
                      : undefined
                  }
                  className={[
                    "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors",

                    isActive
                      ? "bg-slate-900 text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                  ].join(
                    " ",
                  )}
                >
                  <Icon
                    size={13}
                  />

                  {label}
                </button>
              );
            },
          )}
        </nav>
      </div>

      {/* Only this section scrolls */}

      <div
        className="
          mt-3
          min-h-0
          flex-1
          overflow-y-auto
          overflow-x-hidden
          overscroll-contain
          pr-1
        "
      >
        <div
          className="
            min-h-full
            space-y-3
            pb-4
          "
        >
          {/* Error state */}

          {error &&
            requiresDashboardData && (
              <ErrorState
                message={error}
                onRetry={() => {
                  void handleRetry();
                }}
              />
            )}

          {/* Initial loading */}

          {showInitialLoading && (
            <LoadingState />
          )}

          {/* Refresh notification */}

          {isRefreshing &&
            data &&
            requiresDashboardData && (
              <RefreshState />
            )}

          {/* Active tab content */}

          {!error &&
            showContent &&
            content}
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   Local UI states
   ========================================================= */

function LoadingState() {
  return (
    <div
      className="
        flex
        min-h-72
        items-center
        justify-center
        gap-2
        rounded-xl
        border
        border-slate-200
        bg-white
        text-sm
        text-slate-500
      "
      role="status"
      aria-live="polite"
    >
      <Loader2
        size={18}
        className="animate-spin"
      />

      <span>
        Loading KPI dashboard...
      </span>
    </div>
  );
}

function RefreshState() {
  return (
    <div
      className="
        flex
        items-center
        gap-2
        rounded-lg
        border
        border-blue-200
        bg-blue-50
        px-3
        py-2
        text-xs
        font-medium
        text-blue-700
      "
      role="status"
      aria-live="polite"
    >
      <Loader2
        size={14}
        className="animate-spin"
      />

      <span>
        Refreshing dashboard
        data...
      </span>
    </div>
  );
}
