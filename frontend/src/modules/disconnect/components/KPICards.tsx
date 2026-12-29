"use client";

import { useAppStore } from "@disconnect/store";
import { KPIData, AnalyticKpiResponse } from "@disconnect/types";
import {
  ClipboardList,
  CheckCircle2,
  AlertTriangle,
  Clock,
  TrendingUp,
  TrendingDown,
  Zap,
} from "lucide-react";

// Configuration for known fields - customize display properties
const fieldConfig: Record<string, {
  label: string;
  icon: React.ElementType;
  color: string;
  bgColor: string;
  borderColor: string;
  suffix?: string;
  formatValue?: (value: number) => string;
  category?: 'primary' | 'metric';
}> = {
  // Primary KPI Cards
  total_tickets: {
    label: "Total Orders",
    icon: ClipboardList,
    color: "text-blue-600",
    bgColor: "bg-blue-50",
    borderColor: "border-blue-200",
    category: 'primary',
  },
  awaiting_approval: {
    label: "Awaiting Approval",
    icon: Clock,
    color: "text-amber-600",
    bgColor: "bg-amber-50",
    borderColor: "border-amber-200",
    category: 'primary',
  },
  exception: {
    label: "Exceptions",
    icon: AlertTriangle,
    color: "text-red-600",
    bgColor: "bg-red-50",
    borderColor: "border-red-200",
    category: 'primary',
  },
  completed: {
    label: "Completed",
    icon: CheckCircle2,
    color: "text-emerald-600",
    bgColor: "bg-emerald-50",
    borderColor: "border-emerald-200",
    category: 'primary',
  },
  in_progress: {
    label: "In Progress",
    icon: Zap,
    color: "text-purple-600",
    bgColor: "bg-purple-50",
    borderColor: "border-purple-200",
    category: 'primary',
  },
  disconnect_exception: {
    label: "Disconnect Exceptions",
    icon: AlertTriangle,
    color: "text-orange-600",
    bgColor: "bg-orange-50",
    borderColor: "border-orange-200",
    category: 'primary',
  },
  // Metric Cards
  avg_processing_time_minutes: {
    label: "Avg Processing Time",
    icon: Clock,
    color: "text-cyan-600",
    bgColor: "bg-cyan-50",
    borderColor: "border-cyan-200",
    suffix: "hrs",
    formatValue: (value: number) => (value / 60).toFixed(1),
    category: 'metric',
  },
  completion_rate: {
    label: "Completion Rate",
    icon: TrendingUp,
    color: "text-emerald-600",
    bgColor: "bg-emerald-50",
    borderColor: "border-emerald-200",
    suffix: "%",
    formatValue: (value: number) => value.toFixed(1),
    category: 'metric',
  },
  exception_rate: {
    label: "Exception Rate",
    icon: TrendingDown,
    color: "text-orange-600",
    bgColor: "bg-orange-50",
    borderColor: "border-orange-200",
    suffix: "%",
    formatValue: (value: number) => value.toFixed(1),
    category: 'metric',
  },
};

// Default config for unknown fields
const getDefaultConfig = (fieldName: string) => ({
  label: fieldName.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
  icon: Zap,
  color: "text-slate-600",
  bgColor: "bg-slate-50",
  borderColor: "border-slate-200",
  category: 'primary' as const,
});

export default function KPICards({ statusCounts, apiData, excludeKeys = [] }: { statusCounts?: any, apiData?: any, excludeKeys?: string[] }) {
  const storeData = useAppStore((s) => s.kpiData);

  // Transform API response into flat structure
  const transformApiData = (data: any): Record<string, number> => {
    const result: any = {};
    
    if (Array.isArray(data)) {
      data.forEach((item) => {
        if (typeof item === "object" && item !== null) {
          Object.entries(item).forEach(([key, value]) => {
            if (typeof value === "number") {
              result[key] = value;
            } else if (typeof value === "object" && value !== null) {
              Object.entries(value as Record<string, any>).forEach(([nestedKey, nestedValue]) => {
                if (typeof nestedValue === "number") {
                  result[nestedKey] = nestedValue;
                }
              });
            }
          });
        }
      });
    } else if (typeof data === "object" && data !== null) {
      Object.entries(data).forEach(([key, value]) => {
        if (typeof value === "number") {
          result[key] = value;
        } else if (typeof value === "object" && value !== null) {
          Object.entries(value as Record<string, any>).forEach(([nestedKey, nestedValue]) => {
            if (typeof nestedValue === "number") {
              result[nestedKey] = nestedValue;
            }
          });
        }
      });
    }
    
    return result;
  };

  // Get the data from various sources
  let kpiData: Record<string, number> = (storeData as any) || {};
  if (apiData) {
    kpiData = transformApiData(apiData);
  } else if (statusCounts) {
    kpiData = { ...kpiData, ...statusCounts };
  }

  // Extract all numeric fields from kpiData
  const allFields = Object.entries(kpiData)
    .filter(([key, value]) => typeof value === "number" && !excludeKeys.includes(key))
    .map(([key, value]) => ({
      key,
      value,
      config: fieldConfig[key] || getDefaultConfig(key),
    }));

  // Separate into primary and metric cards
  const primaryCards = allFields.filter(f => f.config.category === 'primary');
  const metricCards = allFields.filter(f => f.config.category === 'metric');

  return (
    <div className="space-y-4">
      {/* Primary KPI Row - Dynamic */}
      {primaryCards.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {primaryCards.map(({ key, value, config }) => {
            const Icon = config.icon;
            return (
              <div
                key={key}
                className={`${config.bgColor} border ${config.borderColor} rounded-xl p-4 animate-fade-in`}
              >
                <div className="flex items-center justify-between mb-3">
                  <Icon className={`w-5 h-5 ${config.color}`} />
                  <span className={`text-2xl font-bold ${config.color}`}>
                    {value || 0}
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium">{config.label}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* Secondary Metrics Row - Dynamic */}
      {metricCards.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {metricCards.map(({ key, value, config }) => {
            const Icon = config.icon;
            const displayValue = config.formatValue ? config.formatValue(value || 0) : value || 0;
            return (
              <div
                key={key}
                className={`${config.bgColor} border ${config.borderColor} rounded-xl p-4 flex items-center gap-4 animate-fade-in`}
              >
                <div className={`w-10 h-10 rounded-lg ${config.bgColor} flex items-center justify-center`}>
                  <Icon className={`w-5 h-5 ${config.color}`} />
                </div>
                <div>
                  <p className={`text-xl font-bold ${config.color}`}>
                    {displayValue}{config.suffix || ""}
                  </p>
                  <p className="text-xs text-slate-500">{config.label}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
