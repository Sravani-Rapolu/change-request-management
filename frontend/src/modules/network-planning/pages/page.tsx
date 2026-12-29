'use client';

import { useEffect, useMemo, useState, Suspense } from 'react';
import trendTableStyles from './trendTable.module.css';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const C = {
  orange: '#E05A14',
  navy: '#0B2942',
  teal: '#006B8F',
  green: '#00A651',
  red: '#C0392B',
  amber: '#E8A020',
  sky: '#00A0C6',
  bg: '#F5F6F8',
  white: '#FFFFFF',
  border: '#E8EDF2',
  muted: '#64748B',
  text: '#1A2533',
};

type TrendMetricKey =
  | 'ingressUtil'
  | 'egressUtil'
  | 'goalUtil'
  | 'util'
  | 'ingressMou'
  | 'egressMou'
  | 'overflow'
  | 'deflections'
  | 'projIngress'
  | 'projEgress'
  | 'projUtil'
  | 'neededDS0s'
  | 'savings';

type TrendMetricTab = 'default' | 'util' | 'mou' | 'overflow';

const TREND_METRICS: Array<{ key: TrendMetricKey; label: string }> = [
  { key: 'ingressUtil', label: 'Ingress Util%' },
  { key: 'egressUtil', label: 'Egress Util%' },
  { key: 'goalUtil', label: 'Goal Util%' },
  { key: 'util', label: 'Util%' },
  { key: 'ingressMou', label: 'Ingress MOU' },
  { key: 'egressMou', label: 'Egress MOU' },
  { key: 'overflow', label: 'Overflow' },
  { key: 'deflections', label: 'Deflections' },
  { key: 'projIngress', label: 'Projected Ingress%' },
  { key: 'projEgress', label: 'Projected Egress%' },
  { key: 'projUtil', label: 'Projected Util%' },
  // neededDS0s/savings are intentionally excluded here - shown only in the fixed top badges,
  // not as togglable checkboxes or table columns.
];

const DEFAULT_TREND_METRIC_VISIBILITY: Record<TrendMetricKey, boolean> = {
  ingressUtil: true,
  egressUtil: true,
  goalUtil: true,
  util: true,
  ingressMou: false,
  egressMou: false,
  overflow: false,
  deflections: false,
  projIngress: false,
  projEgress: false,
  projUtil: false,
  neededDS0s: true,
  savings: true,
};

type ViewMode = 'executive' | 'planner';

type ExecRow = {
  planner: string;
  total_tgs: number;
  at_90_count: number;
  at_75_count: number;
  risk_level: string;
  label_counts: Record<string, number>;
  snapshot_date: string;
  disco_savings: number;
  disco_count: number;
};

type PlannerKpis = {
  blocking?: {
    total_tgs: number;
    at_90_count: number;
    at_75_count: number;
    snapshot_date: string;
    label_counts: Record<string, number>;
  };
  disco?: {
    tg_count?: number;
    active_ds0s?: number;
    goal_ds0s?: number;
    needed_disco?: number;
    needed_disco_count?: number;
    savings?: number;
    ftc_savings_pct?: number;
    ftc_ds0s_pct?: number;
    eff_date?: string;
  } | null;
};

const API_BASE_URL = (process.env.NEXT_PUBLIC_NETWORK_PLANNING_API_URL || 'http://localhost:8000').replace(/\/$/, '');

const US_STATE_NAMES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
  CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri',
  MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio',
  OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina',
  SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
  VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  DC: 'District of Columbia', PR: 'Puerto Rico',
};

function stateFullName(code: unknown): string {
  const c = String(code || '').trim().toUpperCase();
  return US_STATE_NAMES[c] ?? String(code || '');
}

const LABEL_META: Record<string, { bg: string; fg: string; border: string; short: string }> = {
  AUGMENT: { bg: '#FDECEA', fg: '#C0392B', border: '#C0392B', short: 'ACTION REQUIRED' },
  AUGMENT_DRE: { bg: '#E8F5E9', fg: '#00A651', border: '#00A651', short: 'DRE ACTION REQUIRED' },
  DISCO: { bg: '#FDECEA', fg: '#C0392B', border: '#C0392B', short: 'DISCO' },
  DISCO_CAPPED: { bg: '#FEF3E2', fg: '#C07000', border: '#E8A020', short: 'DISCO CAP' },
  REVIEW_TREND: { bg: '#FEF3E2', fg: '#C07000', border: '#E8A020', short: 'REVIEW' },
  MONITOR: { bg: '#FEF9E7', fg: '#9A7D0A', border: '#F7DC6F', short: 'MONITOR' },
  IN_PROGRESS: { bg: '#EBF5FB', fg: '#006B8F', border: '#006B8F', short: 'IN FLIGHT' },
  NO_ACTION: { bg: '#E8F5E9', fg: '#00A651', border: '#00A651', short: 'OK' },
  NO_ACTION_DRE: { bg: '#E8F5E9', fg: '#00A651', border: '#00A651', short: 'DRE-OK' },
  UNKNOWN: { bg: '#EEF2F7', fg: '#64748B', border: '#C8D3E0', short: '?' },
};

const FILTER_LABELS = ['ALL', 'AUGMENT', 'MONITOR', 'IN_PROGRESS', 'NO_ACTION'];
const DISCONNECT_FILTER_LABELS = [
  'ALL',
  'SAVINGS_OPPORTUNITY',
  'NON_SAVING_OPPORTUNITY',
  'OK',
  'IN_PROGRESS',
];

const DISPLAY_LABELS: Record<string, string> = {
  AUGMENT: 'ACTION REQUIRED',
  AUGMENT_DRE: 'DRE ACTION REQUIRED',
};

function displayLabel(label: string): string {
  return DISPLAY_LABELS[label] ?? label;
}

function getSeverityFromCounts(at90: number, at75: number): 'critical' | 'high' | 'medium' | 'clear' {
  if (at90 >= 10 || at75 >= 40) return 'critical';
  if (at90 >= 5 || at75 >= 15) return 'high';
  if (at90 >= 1 || at75 >= 5) return 'medium';
  return 'clear';
}

function getSeverityBadge(s: string) {
  const map: Record<string, { cls: string; label: string }> = {
    critical: { cls: 'badge-critical', label: 'CRITICAL' },
    high: { cls: 'badge-high', label: 'HIGH' },
    medium: { cls: 'badge-medium', label: 'MEDIUM' },
    clear: { cls: 'badge-success', label: 'CLEAR' },
  };
  return map[s] ?? map.medium;
}

function asNum(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function getOosDetails(row: any) {
  const installed = Math.max(0, asNum(row?.total_installed));
  const active = Math.max(0, asNum(row?.total_active));
  const outOfService = Math.max(0, installed - active);
  const affectedPct = installed > 0 ? (outOfService / installed) * 100 : 0;
  const color = affectedPct >= 80 ? '#C0392B' : affectedPct >= 50 ? '#D97706' : '#A87900';
  const background = affectedPct >= 80 ? '#FDECEA' : affectedPct >= 50 ? '#FEF3E2' : '#FFF8D9';
  return { installed, active, outOfService, affectedPct, color, background, status: installed > 0 && active === 0 ? 'FULL OOS' : 'PARTIAL OOS' };
}

function formatUtilPercent(value: unknown): string {
  const util = asNum(value);
  return `${(util > 1 ? util : util * 100).toFixed(2)}%`;
}

function to24Block(value: unknown): number {
  const n = Math.max(asNum(value), 0);
  if (n <= 0) return 0;
  return Math.ceil(n / 24) * 24;
}

function aggregatePlannerTrend(cards: any[]) {
  const byDate: Record<string, { sum: number; count: number }> = {};
  cards.forEach((card) => {
    const strip = Array.isArray(card.daily_strip) ? card.daily_strip : [];
    strip.forEach((d: any) => {
      if (!d?.date) return;
      if (!byDate[d.date]) byDate[d.date] = { sum: 0, count: 0 };
      byDate[d.date].sum += asNum(d.util);
      byDate[d.date].count += 1;
    });
  });

  return Object.entries(byDate)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([date, v]) => ({
      date: date.slice(5),
      avgUtilPct: v.count ? Number(((v.sum / v.count) * 100).toFixed(1)) : 0,
    }));
}

function countByLabel(cards: any[]) {
  const m: Record<string, number> = {};
  cards.forEach((c) => {
    const k = c?.label || 'UNKNOWN';
    m[k] = (m[k] || 0) + 1;
  });
  return m;
}

function getDisconnectCategory(row: any): 'SAVINGS_OPPORTUNITY' | 'NON_SAVING_OPPORTUNITY' | 'OK' | 'IN_PROGRESS' {
  const status = String(row?.disconnect_label || '').toUpperCase();
  if (status === 'IN_PROGRESS') return 'IN_PROGRESS';
  if (status === 'OK') return 'OK';
  if (status === 'SAVINGS_OPPORTUNITY') return 'SAVINGS_OPPORTUNITY';
  if (status === 'NON_SAVING_OPPORTUNITY') return 'NON_SAVING_OPPORTUNITY';

  const pending = asNum(row?.pending);
  const needed = asNum(row?.needed_disco);
  const savings = asNum(row?.net_savings || row?.savings);

  if (pending < 0) return 'IN_PROGRESS';
  if (needed <= 0) return 'OK';
  if (savings > 0) return 'SAVINGS_OPPORTUNITY';
  return 'NON_SAVING_OPPORTUNITY';
}

function getDisconnectFilterLabel(key: string): string {
  if (key === 'SAVINGS_OPPORTUNITY') return 'SAVINGS OPPORTUNITY';
  if (key === 'NON_SAVING_OPPORTUNITY') return 'NON-SAVING OPPORTUNITY';
  return key.replaceAll('_', ' ');
}

function getBlockingCategory(row: any): 'AUGMENT' | 'MONITOR' | 'IN_PROGRESS' | 'NO_ACTION' | null {
  const label = String(row?.label || '').toUpperCase();
  if (label === 'AUGMENT' || label === 'AUGMENT_DRE') return 'AUGMENT';
  if (label === 'MONITOR') return 'MONITOR';
  if (label === 'IN_PROGRESS') return 'IN_PROGRESS';
  if (label === 'NO_ACTION' || label === 'NO_ACTION_DRE' || label === 'DRE_OK') return 'NO_ACTION';
  return null;
}

function matchesBlockingFilter(row: any, filter: string): boolean {
  if (filter === 'ALL') return true;
  const label = String(row?.label || '').toUpperCase();
  if (filter === 'AUGMENT') return label === 'AUGMENT' || label === 'AUGMENT_DRE';
  if (filter === 'MONITOR') return label === 'MONITOR';
  if (filter === 'IN_PROGRESS') return label === 'IN_PROGRESS';
  if (filter === 'NO_ACTION') return label === 'NO_ACTION' || label === 'NO_ACTION_DRE' || label === 'DRE_OK';
  return false;
}

function matchesDisconnectFilter(row: any, filter: string): boolean {
  if (filter === 'ALL') return true;
  const category = getDisconnectCategory(row);
  if (filter === 'SAVINGS_OPPORTUNITY') return category === 'SAVINGS_OPPORTUNITY';
  if (filter === 'NON_SAVING_OPPORTUNITY') return category === 'NON_SAVING_OPPORTUNITY';
  if (filter === 'OK') return category === 'OK';
  if (filter === 'IN_PROGRESS') return category === 'IN_PROGRESS';
  return false;
}

function matchesBlockingIdSearch(row: any, search: string): boolean {
  const q = search.trim().toUpperCase();
  if (!q) return true;

  const zclli = String(row?.zclli || '').toUpperCase();
  const tgclliCandidates = [row?.overflow_tgclli, row?.tgclli, row?.first_trunk_group]
    .filter((v) => v != null)
    .map((v) => String(v).toUpperCase());

  return zclli.includes(q) || tgclliCandidates.some((v) => v.includes(q)) || matchesTsc(row, q);
}

function matchesTsc(row: any, q: string): boolean {
  const tscList: unknown[] = Array.isArray(row?.tsc_list) ? row.tsc_list : [];
  return tscList.some((v) => String(v).toUpperCase().includes(q));
}

function matchesDisconnectIdSearch(row: any, search: string): boolean {
  const q = search.trim().toUpperCase();
  if (!q) return true;

  const zclli = String(row?.zclli || '').toUpperCase();
  const tgclli = String(row?.tgclli || '').toUpperCase();
  return zclli.includes(q) || tgclli.includes(q) || matchesTsc(row, q);
}

// Custom tooltip for trend graphs - locked height, compact layout, all fields visible
const TrendTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  
  return (
    <div style={{
      background: '#fff',
      border: '1px solid #E8EDF2',
      borderRadius: 6,
      padding: '12px 14px',
      fontSize: 13,
      boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
      maxHeight: 360,
      maxWidth: 320,
      overflow: 'hidden',
      whiteSpace: 'nowrap',
    }}>
      <div style={{ fontWeight: 700, marginBottom: 8, color: '#0B2942', fontSize: 14 }}>{label}</div>
      {payload.map((p: any, i: number) => {
        const value = typeof p.value === 'number' && p.value > 1000 
          ? p.value.toLocaleString() 
          : p.value;
        return (
          <div key={i} style={{ marginBottom: 5, lineHeight: 1.2 }}>
            <div style={{ color: p.color || '#0B2942', fontWeight: 600, fontSize: 13 }}>
              {p.name}: <strong>{value}</strong>
            </div>
          </div>
        );
      })}
    </div>
  );
};


const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div
      style={{
        padding: '8px 12px',
        fontSize: 11,
        boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 4, color: '#0B2942' }}>{label}</div>
      {payload.map((p: any, i: number) => (
        <div key={i} style={{ color: p.color, marginBottom: 2 }}>
          {p.name}:{' '}
          <strong>
            {typeof p.value === 'number' && p.value > 1000 ? p.value.toLocaleString() : p.value}
          </strong>
        </div>
      ))}
    </div>
  );
};

export default function Dashboard() {
  const [view, setView] = useState<ViewMode>('executive');
  const [plannerMode, setPlannerMode] = useState<'blocking' | 'disconnect'>('blocking');
  const [selectedPlanner, setSelectedPlanner] = useState<string>('all');
  const [plannerDropdownOpen, setPlannerDropdownOpen] = useState(false);

  const [plannerList, setPlannerList] = useState<string[]>([]);
  const [execRows, setExecRows] = useState<ExecRow[]>([]);
  const [execLoading, setExecLoading] = useState(false);
  const [execError, setExecError] = useState(false);
  const [execTrunks, setExecTrunks] = useState<any[]>([]);
  const [execTrunksLoading, setExecTrunksLoading] = useState(false);
  const [execTrunksError, setExecTrunksError] = useState(false);
  const [execTrunksLoaded, setExecTrunksLoaded] = useState(false);
  const [execIdSearch, setExecIdSearch] = useState('');
  const [execDetailsTrunk, setExecDetailsTrunk] = useState<any | null>(null);

  const [trunkCards, setTrunkCards] = useState<any[]>([]);
  const [blockingTrunks, setBlockingTrunks] = useState<any[]>([]);
  const [discoCards, setDiscoCards] = useState<any[]>([]);
  const [cardsLoading, setCardsLoading] = useState(false);
  const [loadingDotsCount, setLoadingDotsCount] = useState(0);
  const [backendDown, setBackendDown] = useState(false);
  const [plannerKpis, setPlannerKpis] = useState<PlannerKpis | null>(null);
  const [cardFilter, setCardFilter] = useState<string>('ALL');
  const [sortByBlockingPoints, setSortByBlockingPoints] = useState(false);
  const [expandedTrunk, setExpandedTrunk] = useState<string | null>(null);
  const [expandedActionCards, setExpandedActionCards] = useState<Record<number, boolean>>({});
  const [discoFilter, setDiscoFilter] = useState<string>('ALL');
  const [idSearch, setIdSearch] = useState<string>('');

  const [trendModal, setTrendModal] = useState<{
    zclli: string;
    data: any;
    context?: {
      mode: 'blocking' | 'disconnect';
      activeDs0?: number;
      installedDs0?: number;
      blockingPoints?: number;
      firstTgclli?: string;
      dre?: number;
      neededDisco?: number;
      plannedCostPerT1?: number;
    };
  } | null>(null);
  const [trendLoading, setTrendLoading] = useState(false);
  const [showAiInsights, setShowAiInsights] = useState(false);
  const [aiInsight, setAiInsight] = useState<any>(null);
  const [aiInsightZclli, setAiInsightZclli] = useState<string | null>(null); // Track which trunk the insight belongs to
  const [aiInsightsLoading, setAiInsightsLoading] = useState(false);
  const [aiInsightUnavailable, setAiInsightUnavailable] = useState(false);
  const [excludeWeekends, setExcludeWeekends] = useState(false);
  const [ds0Delta, setDs0Delta] = useState<number>(0); // positive = add DS0s, negative = remove
  const [presetSign, setPresetSign] = useState<string>('+');
  const [ds0Input, setDs0Input] = useState<string>('0');
  const [lastForecast, setLastForecast] = useState<number | null>(null);
  const [visibleTrendMetrics, setVisibleTrendMetrics] = useState<Record<TrendMetricKey, boolean>>(
    DEFAULT_TREND_METRIC_VISIBILITY,
  );
  const [trendMetricTab, setTrendMetricTab] = useState<TrendMetricTab>('default');
  const [trendChartMode, setTrendChartMode] = useState<'graph' | 'table'>('graph');
  const [expandedBlockingRows, setExpandedBlockingRows] = useState<Record<string, boolean>>({});
  const [expandedDisconnectRows, setExpandedDisconnectRows] = useState<Record<string, boolean>>({});
  const [blockingPage, setBlockingPage] = useState<number>(1);
  const [disconnectPage, setDisconnectPage] = useState<number>(1);

  const toggleTrendMetric = (key: TrendMetricKey) => {
    setVisibleTrendMetrics((previous) => ({
      ...previous,
      [key]: !(previous[key] ?? DEFAULT_TREND_METRIC_VISIBILITY[key]),
    }));
  };

  const isTrendMetricVisible = (key: TrendMetricKey) => {
    if (trendMetricTab === 'util') return key === 'ingressUtil' || key === 'egressUtil' || key === 'util';
    if (trendMetricTab === 'mou') return key === 'ingressMou' || key === 'egressMou';
    if (trendMetricTab === 'overflow') return key === 'overflow' || key === 'deflections';
    return visibleTrendMetrics[key] ?? DEFAULT_TREND_METRIC_VISIBILITY[key];
  };

  const renderTrendMetricTabs = () => (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, marginTop: 8, marginBottom: 4, borderBottom: `1px solid ${C.border}` }}>
      {([
        ['default', 'Default'],
        ['util', 'Util%'],
        ['mou', 'MOU'],
        ['overflow', 'Overflow and Deflections'],
      ] as const).map(([key, label]) => (
        <button
          key={key}
          onClick={() => setTrendMetricTab(key)}
          style={{
            padding: '7px 12px',
            border: `1px solid ${trendMetricTab === key ? C.border : 'transparent'}`,
            borderBottom: `2px solid ${trendMetricTab === key ? '#fff' : 'transparent'}`,
            borderRadius: '7px 7px 0 0',
            marginBottom: -1,
            background: trendMetricTab === key ? '#fff' : '#F1F5F8',
            color: trendMetricTab === key ? C.navy : C.muted,
            fontSize: 10,
            fontWeight: 800,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );

  const renderChartModeToggle = () => (
    <div style={{ display: 'flex', background: '#F1F5F8', border: `1px solid ${C.border}`, borderRadius: 7, padding: 2, gap: 2, flexShrink: 0 }}>
      {([
        ['graph', 'Graph'],
        ['table', 'Table View'],
      ] as const).map(([key, label]) => (
        <button
          key={key}
          onClick={() => setTrendChartMode(key)}
          style={{
            padding: '5px 10px',
            borderRadius: 5,
            border: 'none',
            cursor: 'pointer',
            fontSize: 10,
            fontWeight: 800,
            letterSpacing: '0.02em',
            whiteSpace: 'nowrap',
            background: trendChartMode === key ? '#fff' : 'transparent',
            color: trendChartMode === key ? C.navy : C.muted,
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );

  const renderTrendTable = (data: any[], projectedAvailable: boolean) => {
    const cols = TREND_METRICS.filter(
      ({ key }) => isTrendMetricVisible(key) && (!key.startsWith('proj') || projectedAvailable),
    );
    const rows = [...data].reverse(); // most recent date first
    return (
      <div
        className={trendTableStyles.trendTableScroll}
        style={{ overflowX: 'auto', overflowY: 'scroll', maxHeight: 260, border: `1px solid ${C.border}`, borderRadius: 7 }}
      >
        <table className="lumen-table" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', paddingLeft: 10, position: 'sticky', top: 0, zIndex: 1 }}>Date</th>
              {cols.map(({ key, label }) => (
                <th key={key} style={{ position: 'sticky', top: 0, zIndex: 1 }}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <td style={{ textAlign: 'left', paddingLeft: 10, fontSize: 11 }}>{row.date}</td>
                {cols.map(({ key }) => (
                  <td key={key} style={{ fontSize: 11 }}>{row[key] != null ? row[key] : '-'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderTrendMetricControls = (projectedAvailable: boolean) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', marginTop: 8, marginBottom: 10, padding: '8px 10px', background: '#F8FAFB', border: `1px solid ${C.border}`, borderRadius: 7 }}>
      {TREND_METRICS.map(({ key, label }) => {
        const isProjected = key === 'projIngress' || key === 'projEgress' || key === 'projUtil';
        if (isProjected && !projectedAvailable) return null;

        return (
          <label key={key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10, color: C.navy, fontWeight: 600, cursor: 'pointer' }}>
            <input type="checkbox" checked={visibleTrendMetrics[key] ?? DEFAULT_TREND_METRIC_VISIBILITY[key]} onChange={() => toggleTrendMetric(key)} />
            {label}
          </label>
        );
      })}
    </div>
  );

  useEffect(() => {
    let cancelled = false;
    async function loadExecutive() {
      setExecLoading(true);
      setExecError(false);
      try {
        const plannersResp = await fetch(`${API_BASE_URL}/planners`);
        if (!plannersResp.ok) throw new Error('Failed to load planners');
        const planners = (await plannersResp.json()) as string[];
        if (cancelled) return;

        setPlannerList(planners);

        const summaries = await Promise.all(
          planners.map(async (planner) => {
            const blockingR = await fetch(`${API_BASE_URL}/blocking/summary?planner=${encodeURIComponent(planner)}`);
            if (!blockingR.ok) throw new Error(`Failed blocking summary for ${planner}`);
            const b = await blockingR.json();
            
            const discoR = await fetch(`${API_BASE_URL}/disconnect/summary?planner=${encodeURIComponent(planner)}`);
            const d = discoR.ok ? await discoR.json() : null;
            
            return {
              planner,
              total_tgs: asNum(b.tg_count),
              at_90_count: asNum(b.at_90_count),
              at_75_count: asNum(b.at_75_count),
              risk_level: 'medium',
              label_counts: {},
              snapshot_date: String(b.report_date || ''),
              disco_savings: d ? asNum(d.total_savings) : 0,
              disco_count: d ? asNum(d.savings_count) : 0,
            } as ExecRow;
          }),
        );

        if (cancelled) return;
        setExecRows(summaries);
      } catch {
        if (!cancelled) {
          setExecError(true);
          setExecRows([]);
          setPlannerList([]);
        }
      } finally {
        if (!cancelled) setExecLoading(false);
      }
    }

    loadExecutive();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (view !== 'executive' || plannerList.length === 0 || execTrunksLoaded) return;
    let cancelled = false;
    setExecTrunksLoading(true);
    setExecTrunksError(false);

    Promise.all(plannerList.map(async (planner) => {
      const query = `?planner=${encodeURIComponent(planner)}`;
      const [trunksResponse, cardsResponse, discoResponse] = await Promise.all([
        fetch(`${API_BASE_URL}/blocking/trunks${query}`),
        fetch(`${API_BASE_URL}/blocking/cards${query}`),
        fetch(`${API_BASE_URL}/blocking/disconnect${query}`),
      ]);
      if (!trunksResponse.ok || !cardsResponse.ok || !discoResponse.ok) throw new Error(`Failed to load trunk details for ${planner}`);
      const [trunks, cards, discoRows] = await Promise.all([trunksResponse.json(), cardsResponse.json(), discoResponse.json()]);
      const cardsByZclli = new Map(
        (Array.isArray(cards) ? cards : []).map((card: any) => [String(card.zclli || '').toUpperCase(), card]),
      );
      const discoByZclli = new Map(
        (Array.isArray(discoRows) ? discoRows : []).map((row: any) => [String(row.zclli || '').toUpperCase(), row]),
      );

      return (Array.isArray(trunks) ? trunks : []).map((trunk: any) => {
        const card = cardsByZclli.get(String(trunk.zclli || '').toUpperCase());
        return {
          ...card,
          ...trunk,
          planner,
          blocking_points: card?.blocking_points ?? trunk.blocking_points,
          savings: discoByZclli.get(String(trunk.zclli || '').toUpperCase())?.net_savings ?? discoByZclli.get(String(trunk.zclli || '').toUpperCase())?.savings ?? 0,
        };
      });
    }))
      .then((groups) => {
        if (cancelled) return;
        setExecTrunks(groups.flat());
        setExecTrunksLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setExecTrunks([]);
        setExecTrunksError(true);
        setExecTrunksLoaded(true);
      })
      .finally(() => {
        if (!cancelled) setExecTrunksLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [view, plannerList, execTrunksLoaded]);

  // Handle URL parameters for planner and view mode
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const plannerParam = params.get('planner');
    const viewParam = params.get('view') as ViewMode | null;

    if (plannerParam && plannerParam !== 'all') {
      setSelectedPlanner(decodeURIComponent(plannerParam));
      if (viewParam !== 'executive') {
        setView('planner');
      }
    }
  }, []);

  useEffect(() => {
    if (view !== 'planner' || selectedPlanner === 'all') {
      setTrunkCards([]);
      setBlockingTrunks([]);
      setDiscoCards([]);
      setPlannerKpis(null);
      setBackendDown(false);
      return;
    }

    setCardsLoading(true);
    setBackendDown(false);

    const enc = encodeURIComponent(selectedPlanner);
    Promise.all([
      fetch(`${API_BASE_URL}/blocking/cards?planner=${enc}`).then((r) => (r.ok ? r.json() : [])),
      fetch(`${API_BASE_URL}/blocking/summary?planner=${enc}`).then((r) => (r.ok ? r.json() : null)),
      fetch(`${API_BASE_URL}/blocking/trunks?planner=${enc}`).then((r) => (r.ok ? r.json() : [])),
      fetch(`${API_BASE_URL}/blocking/disconnect?planner=${enc}`).then((r) => (r.ok ? r.json() : [])),
      fetch(`${API_BASE_URL}/disconnect/summary?planner=${enc}`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([cards, kpis, trunks, discoOpps, discoSummary]) => {
        const cardsByZclli = new Map(
          (Array.isArray(cards) ? cards : []).map((card: any) => [String(card.zclli || '').toUpperCase(), card]),
        );
        setTrunkCards(Array.isArray(cards) ? cards : []);
        setBlockingTrunks(Array.isArray(trunks) ? trunks.map((trunk: any) => ({
          ...trunk,
          blocking_points: cardsByZclli.get(String(trunk.zclli || '').toUpperCase())?.blocking_points ?? trunk.blocking_points,
        })) : []);
        // Transform disconnect opportunities with all required fields
        const discoCards = Array.isArray(discoOpps)
          ? discoOpps.map((row: any) => ({
              ...row,
              // Map net_savings to savings for display compatibility
              savings: row.net_savings || row.savings || 0,
              // Map to display category
              disco_category: getDisconnectCategory(row),
            }))
          : [];
        setDiscoCards(discoCards);
        
        // Calculate disconnect KPIs from cards - only count rows with real dollar savings
        const discoKpis = {
          needed_disco_count: discoCards.filter((r: any) => asNum(r.savings) > 0).length,
          needed_disco: discoCards.filter((r: any) => asNum(r.savings) > 0).reduce((sum: number, r: any) => sum + asNum(r.needed_disco), 0),
          goal_ds0s: discoCards.filter((r: any) => asNum(r.savings) > 0).reduce((sum: number, r: any) => sum + asNum(r.goal_ds0s), 0),
          savings: discoSummary ? asNum(discoSummary.total_savings) : discoCards.reduce((sum: number, r: any) => sum + asNum(r.net_savings), 0),
          eff_date: discoCards.length > 0 ? discoCards[0].latest_week : null,
        };
        
        // Map blocking KPIs: rename tg_count to total_tgs, report_date to snapshot_date
        const blockingKpis = kpis ? {
          total_tgs: asNum(kpis.tg_count),
          at_75_count: asNum(kpis.at_75_count),
          at_90_count: asNum(kpis.at_90_count),
          snapshot_date: String(kpis.report_date || ''),
          label_counts: {},
        } : null;
        
        setPlannerKpis(blockingKpis ? { blocking: blockingKpis, disco: discoKpis } : null);
      })
      .catch(() => {
        setTrunkCards([]);
        setBlockingTrunks([]);
        setDiscoCards([]);
        setPlannerKpis(null);
        setBackendDown(true);
      })
      .finally(() => setCardsLoading(false));
  }, [view, selectedPlanner]);

  useEffect(() => {
    setExpandedBlockingRows({});
  }, [cardFilter, selectedPlanner]);

  useEffect(() => {
    setExpandedDisconnectRows({});
  }, [discoFilter, selectedPlanner]);

  const openTrend = async (
    tgclli: string,
    zclli: string,  // Actual trunk ZCLLI for AI insights
    context?: {
      mode: 'blocking' | 'disconnect';
      activeDs0?: number;
      installedDs0?: number;
      blockingPoints?: number;
      firstTgclli?: string;
      dre?: number;
      neededDisco?: number;
      plannedCostPerT1?: number;
    },
  ) => {
    setTrendLoading(true);
    setExcludeWeekends(false);
    setShowAiInsights(false);
    setAiInsight(null);
    setAiInsightZclli(null); // Reset AI insight track when opening new trend
    setTrendMetricTab('default');
    setTrendChartMode('graph');
    try {
      // Fetch 6-month trend data using TGCLLI (first_trunk_group) for blocking,
      // or ZCLLI for disconnect (DiscoReport rolls up multi-TG rows to TGCLLI="Multiple")
      // Pass mode parameter based on context
      const mode = context?.mode || 'blocking';
      const r = await fetch(
        `${API_BASE_URL}/trend?tgclli=${encodeURIComponent(tgclli)}&mode=${mode}&zclli=${encodeURIComponent(zclli)}`
      );
      const data = r.ok ? await r.json() : null;
      // Store ZCLLI for AI insights, not TGCLLI
      setTrendModal({ zclli, data, context });
      // reset slider when opening
      setDs0Delta(0);
    } catch {
      setTrendModal({ zclli, data: null, context });
    } finally {
      setTrendLoading(false);
    }
  };

  const fetchAiInsights = async (zclli: string, mode: 'blocking' | 'disconnect' = 'blocking') => {
    setAiInsightsLoading(true);
    setAiInsight(null);
    setAiInsightUnavailable(false);
    try {
      const response = await fetch(`${API_BASE_URL}/ai/insight?zclli=${encodeURIComponent(zclli)}&mode=${mode}`);
      if (!response.ok) {
        // 404 just means this trunk has no data on the relevant side to base an insight on - not a real error
        if (response.status !== 404) {
          console.warn('AI insights fetch failed:', response.status);
        }
        setAiInsightUnavailable(true);
        setAiInsightZclli(zclli);
        return;
      }
      const data = await response.json();
      setAiInsight(data);
      setAiInsightZclli(zclli); // Track which trunk this insight is for
      setShowAiInsights(true);
    } catch (e) {
      console.warn('Error fetching AI insights:', e);
      setAiInsightUnavailable(true);
      setAiInsightZclli(zclli);
    } finally {
      setAiInsightsLoading(false);
    }
  };

  function to24Nearest(n: number) {
    if (!Number.isFinite(n)) return 0;
    return Math.round(n / 24) * 24;
  }

  function computeStepBase(activeDs0?: number) {
    const a = asNum(activeDs0 || 0);
    const mult = Math.max(1, Math.round(a / 2000));
    return 24 * mult;
  }

  function computePresets(activeDs0?: number) {
    const base = computeStepBase(activeDs0);
    return [base, base * 6, base * 30];
  }

  function scaleFactorForDelta(activeDs0: number, delta: number) {
    const a = Math.max(1, Math.floor(activeDs0));
    const denom = a + delta;
    if (denom <= 0) return 1; // avoid div by zero; fallback no change
    return a / denom;
  }

  // Custom legend renderer to show solid vs dashed line symbols clearly
  function LegendContent(props: any) {
    const { payload } = props;
    if (!payload || !payload.length) return null;
    return (
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        {payload.map((item: any) => {
          const color = item.color || item.payload?.stroke || '#000';
          const dash = item.payload?.strokeDasharray || item.strokeDasharray || '';
          const strokeWidth = item.payload?.strokeWidth || item.strokeWidth || 2;
          const label = item.value || item.payload?.name || item.payload?.dataKey || '';
          return (
            <div key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, color: C.text }}>
              <svg width={36} height={12} style={{ display: 'block' }}>
                <line x1={2} y1={6} x2={34} y2={6} stroke={color} strokeWidth={strokeWidth} strokeDasharray={dash} strokeLinecap="round" />
              </svg>
              <div style={{ whiteSpace: 'nowrap' }}>{label}</div>
            </div>
          );
        })}
      </div>
    );
  }

  const filteredCards = trunkCards.filter(
    (c) => matchesBlockingFilter(c, cardFilter) && matchesBlockingIdSearch(c, idSearch),
  );
  const execSearchResults = execIdSearch.trim()
    ? execTrunks.filter((trunk) => matchesBlockingIdSearch(trunk, execIdSearch)).slice(0, 50)
    : [];

  const blockingFilterCounts = useMemo(() => {
    const counts = {
      ALL: trunkCards.length,
      AUGMENT: 0,
      MONITOR: 0,
      IN_PROGRESS: 0,
      NO_ACTION: 0,
    };

    trunkCards.forEach((row: any) => {
      if (matchesBlockingFilter(row, 'AUGMENT')) counts.AUGMENT += 1;
      if (matchesBlockingFilter(row, 'MONITOR')) counts.MONITOR += 1;
      if (matchesBlockingFilter(row, 'IN_PROGRESS')) counts.IN_PROGRESS += 1;
      if (matchesBlockingFilter(row, 'NO_ACTION')) counts.NO_ACTION += 1;
    });

    return counts;
  }, [trunkCards]);

  const filteredDiscoCards = discoCards.filter(
    (row: any) => matchesDisconnectFilter(row, discoFilter) && matchesDisconnectIdSearch(row, idSearch),
  ).sort((a: any, b: any) => {
    // Sort by disconnect category priority: SAVINGS_OPPORTUNITY > NON_SAVING_OPPORTUNITY > OK > IN_PROGRESS
    const priorityMap: { [key: string]: number } = {
      'SAVINGS_OPPORTUNITY': 0,
      'NON_SAVING_OPPORTUNITY': 1,
      'OK': 2,
      'IN_PROGRESS': 3,
    };
    const aPriority = priorityMap[getDisconnectCategory(a)] ?? 999;
    const bPriority = priorityMap[getDisconnectCategory(b)] ?? 999;
    if (aPriority !== bPriority) return aPriority - bPriority;
    // Within the same category, highest dollar savings first
    return asNum(b.savings ?? b.net_savings) - asNum(a.savings ?? a.net_savings);
  });

  const discoFilterCounts = useMemo(() => {
    const counts = {
      ALL: discoCards.length,
      SAVINGS_OPPORTUNITY: 0,
      NON_SAVING_OPPORTUNITY: 0,
      OK: 0,
      IN_PROGRESS: 0,
    };

    discoCards.forEach((row: any) => {
      const category = getDisconnectCategory(row);
      if (category === 'SAVINGS_OPPORTUNITY') counts.SAVINGS_OPPORTUNITY += 1;
      else if (category === 'NON_SAVING_OPPORTUNITY') counts.NON_SAVING_OPPORTUNITY += 1;
      else if (category === 'OK') counts.OK += 1;
      else if (category === 'IN_PROGRESS') counts.IN_PROGRESS += 1;
    });

    return counts;
  }, [discoCards]);

  const executiveTotals = useMemo(() => {
    const planners = execRows.length || 1;
    const total_tgs = execRows.reduce((s, r) => s + r.total_tgs, 0);
    const at_90_count = execRows.reduce((s, r) => s + r.at_90_count, 0);
    const at_75_count = execRows.reduce((s, r) => s + r.at_75_count, 0);
    const avg_at90 = at_90_count / planners;
    const avg_at75 = at_75_count / planners;
    return { total_tgs, at_90_count, at_75_count, avg_at90, avg_at75 };
  }, [execRows]);

  const executiveDiscoTotals = useMemo(() => {
    const savings = execRows.reduce((s, r) => s + asNum(r.disco_savings), 0);
    const rows = execRows.reduce((s, r) => s + asNum(r.disco_count), 0);
    return { savings, rows };
  }, [execRows]);

  const plannerTrend = useMemo(() => aggregatePlannerTrend(trunkCards), [trunkCards]);
  const plannerLabelCounts = useMemo(() => countByLabel(trunkCards), [trunkCards]);

  const selectPlanner = (name: string) => {
    setSelectedPlanner(name);
    setView(name === 'all' ? 'executive' : 'planner');
    setPlannerMode('blocking');
    setPlannerDropdownOpen(false);
  };

  const selectPlannerDisconnect = (name: string) => {
    setSelectedPlanner(name);
    setView(name === 'all' ? 'executive' : 'planner');
    setPlannerMode('disconnect');
    setPlannerDropdownOpen(false);
  };

  const actionCards = useMemo(() => {
    if (!blockingTrunks.length) return [] as Array<{ priority: string; action: string; metric: string; due: string; allZclli: string[] }>;

    const augment = blockingTrunks.filter((c) => c.blocking_label === 'AUGMENT');
    const inProgress = blockingTrunks.filter((c) => c.blocking_label === 'IN_PROGRESS');
    const at90 = blockingTrunks.filter((c) => asNum(c.max_2week_util) >= 0.9);

    const list: Array<{ priority: string; action: string; metric: string; due: string; allZclli: string[] }> = [];

    if (augment.length) {
      list.push({
        priority: 'critical',
        action: `File augment orders for ${augment.length} TG${augment.length > 1 ? 's' : ''}.`,
        metric: augment.slice(0, 3).map((c) => c.zclli).join(', '),
        due: 'TODAY',
        allZclli: augment.map((c) => c.zclli),
      });
    }

    if (inProgress.length) {
      list.push({
        priority: 'high',
        action: `Review and validate ${inProgress.length} in-progress order${inProgress.length > 1 ? 's' : ''}.`,
        metric: inProgress.slice(0, 3).map((c) => c.zclli).join(', '),
        due: 'Today',
        allZclli: inProgress.map((c) => c.zclli),
      });
    }

    if (at90.length) {
      list.push({
        priority: 'high',
        action: `${at90.length} TG${at90.length > 1 ? 's' : ''} peaked at or above 90% utilization over the last 2 weeks.`,
        metric: `${at90.length} of ${blockingTrunks.length} total TGs (2-week peak)`,
        due: 'Today',
        allZclli: at90.map((c) => c.zclli),
      });
    }

    return list;
  }, [blockingTrunks]);

  // Animate loading dots
  useEffect(() => {
    if (!cardsLoading && !execLoading) return;
    const interval = setInterval(() => {
      setLoadingDotsCount((prev) => (prev % 3) + 1);
    }, 300);
    return () => clearInterval(interval);
  }, [cardsLoading, execLoading]);

  // Reset blocking pagination when filter or search changes
  useEffect(() => {
    setBlockingPage(1);
  }, [cardFilter, idSearch]);

  // Reset disconnect pagination when filter or search changes
  useEffect(() => {
    setDisconnectPage(1);
  }, [discoFilter, idSearch]);

  // Lock body scroll when trend modal is open
  useEffect(() => {
    if (trendModal) {
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = 'unset';
      };
    }
  }, [trendModal]);

  return (
    <div
      style={{ minHeight: '100vh', background: C.bg, fontFamily: 'var(--font-sans), system-ui, sans-serif', lineHeight: 1.5 }}
      onClick={() => setPlannerDropdownOpen(false)}
    >
      <header
        style={{
          background: 'linear-gradient(135deg, #0B2942 0%, #006B8F 100%)',
          position: 'sticky',
          top: 0,
          zIndex: 100,
          boxShadow: '0 3px 16px rgba(11,41,66,0.24)',
        }}
      >
        <div
          style={{
            borderTop: `1px solid ${C.border}`,
            padding: '2px 22px',
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            background: '#F5F6F8',
            position: 'relative',
          }}
        >
          <span style={{ color: C.navy, fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', whiteSpace: 'nowrap' }}>
            SELECT PLANNER:
          </span>

          <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setPlannerDropdownOpen((o) => !o)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                background: '#fff',
                border: 'none',
                borderRadius: 9,
                padding: '5px 12px',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 700,
                color: C.navy,
                boxShadow: '0 2px 10px rgba(0,0,0,0.25)',
                minWidth: 240,
              }}
            >
              <span style={{ flex: 1, textAlign: 'left' }}>
                {selectedPlanner === 'all' ? 'All Planners (Team View)' : selectedPlanner}
              </span>
              <span style={{ fontSize: 10, color: C.muted, marginLeft: 4 }}>{plannerDropdownOpen ? '▲' : '▼'}</span>
            </button>

            {plannerDropdownOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  left: 0,
                  background: '#fff',
                  borderRadius: 10,
                  minWidth: 280,
                  boxShadow: '0 8px 32px rgba(0,0,0,0.22)',
                  zIndex: 200,
                  overflow: 'hidden',
                  border: `1px solid ${C.border}`,
                }}
              >
                <div
                  onClick={() => selectPlanner('all')}
                  style={{
                    padding: '10px 14px',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 700,
                    background: selectedPlanner === 'all' ? C.orange : '#fff',
                    color: selectedPlanner === 'all' ? '#fff' : C.navy,
                    borderBottom: `1px solid ${C.border}`,
                  }}
                >
                  All Planners (Executive Team View)
                </div>

                {plannerList.map((name) => {
                  const row = execRows.find((r) => r.planner === name);
                  const sev = row ? getSeverityFromCounts(row.at_90_count, row.at_75_count) : 'clear';
                  const badge = getSeverityBadge(sev);
                  const dotColor = sev === 'critical' ? '#C0392B' : sev === 'high' ? '#C07000' : sev === 'medium' ? '#006B8F' : '#00A651';
                  return (
                    <div
                      key={name}
                      onClick={() => selectPlanner(name)}
                      style={{
                        padding: '9px 14px',
                        cursor: 'pointer',
                        fontSize: 12,
                        background: selectedPlanner === name ? '#FFF3EE' : '#fff',
                        borderBottom: '1px solid #F5F5F5',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: dotColor, flexShrink: 0 }} />
                      <span style={{ flex: 1, fontWeight: selectedPlanner === name ? 700 : 500, color: C.navy }}>{name}</span>
                      <span className={`badge ${badge.cls}`} style={{ fontSize: 9 }}>
                        {badge.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginLeft: 'auto' }}>
            <div style={{ display: 'flex', background: '#E6F3F8', border: `1px solid ${C.border}`, borderRadius: 9, padding: 3, gap: 2 }}>
              <button
                onClick={() => {
                  setView('executive');
                  setSelectedPlanner('all');
                  setPlannerDropdownOpen(false);
                }}
                style={{
                  padding: '7px 20px',
                  borderRadius: 7,
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                  border: 'none',
                  letterSpacing: '0.06em',
                  background: view === 'executive' ? '#fff' : 'transparent',
                  color: view === 'executive' ? C.orange : C.muted,
                }}
              >
                EXEC VIEW
              </button>
              <button
                onClick={() => {
                  if (selectedPlanner === 'all' && plannerList.length) setSelectedPlanner(plannerList[0]);
                  setView('planner');
                  setPlannerDropdownOpen(false);
                }}
                style={{
                  padding: '7px 20px',
                  borderRadius: 7,
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                  border: 'none',
                  letterSpacing: '0.06em',
                  background: view === 'planner' ? '#fff' : 'transparent',
                  color: view === 'planner' ? C.orange : C.muted,
                }}
              >
                PLANNER VIEW
              </button>
            </div>
          </div>

          {view === 'planner' && selectedPlanner !== 'all' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 4 }}>
              <span style={{ color: 'rgba(255,255,255,0.8)', fontSize: 10, fontWeight: 700, letterSpacing: '0.08em' }}>MODE:</span>
              <div style={{ display: 'flex', background: 'rgba(0,0,0,0.2)', borderRadius: 8, padding: 2 }}>
                <button
                  onClick={() => setPlannerMode('blocking')}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 6,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                    background: plannerMode === 'blocking' ? '#fff' : 'transparent',
                    color: plannerMode === 'blocking' ? C.orange : 'rgba(255,255,255,0.75)',
                  }}
                >
                  BLOCKING
                </button>
                <button
                  onClick={() => setPlannerMode('disconnect')}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 6,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                    background: plannerMode === 'disconnect' ? '#fff' : 'transparent',
                    color: plannerMode === 'disconnect' ? C.green : 'rgba(255,255,255,0.75)',
                  }}
                >
                  DISCONNECT
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      <main style={{ padding: '14px 18px', maxWidth: 1820, margin: '0 auto' }}>
        {view === 'executive' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 10, marginBottom: 12 }}>
              {[
                { label: 'Planners', value: plannerList.length, sub: 'Live from /planners', color: 'navy' },
                { label: 'Total Blocking TGs', value: executiveTotals.total_tgs, sub: 'Sum of /summary totals', color: 'orange' },
                { label: 'At >=90% Util', value: executiveTotals.at_90_count, sub: 'Critical load count', color: 'red' },
                { label: 'At >=75% Util', value: executiveTotals.at_75_count, sub: 'Elevated load count', color: 'amber' },
                {
                  label: 'Disconnect Savings',
                  value: `$${Math.round(executiveDiscoTotals.savings).toLocaleString()}`,
                  sub: `${executiveDiscoTotals.rows} rows with savings`,
                  color: 'green',
                },
              ].map((k, i) => (
                <div key={i} className={`kpi-card ${k.color}`}>
                  <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: '0.1em', color: C.muted, marginBottom: 8, textTransform: 'uppercase' }}>
                    {k.label}
                  </div>
                  <div style={{ fontSize: 26, fontWeight: 900, color: C.text, lineHeight: 1, marginBottom: 4 }}>{k.value}</div>
                  <div style={{ fontSize: 10, color: C.muted }}>{k.sub}</div>
                </div>
              ))}
            </div>

            {execLoading && (
              <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, padding: 36, textAlign: 'center', color: C.muted }}>
                Loading executive live data...
              </div>
            )}

            {!execLoading && execError && (
              <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, padding: 36, textAlign: 'center', color: C.muted }}>
                Unable to reach backend. Start API on {API_BASE_URL}.
              </div>
            )}

            {!execLoading && !execError && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
                <section style={{ background: '#fff', borderRadius: 10, border: `1px solid ${C.border}`, padding: 14 }}>
                  <label htmlFor="exec-trunk-search" style={{ display: 'block', color: C.navy, fontSize: 13, fontWeight: 800, marginBottom: 7 }}>
                    Search trunk groups by TGCLLI, ZCLLI or TSC
                  </label>
                  <input
                    id="exec-trunk-search"
                    type="search"
                    value={execIdSearch}
                    onChange={(event) => setExecIdSearch(event.target.value)}
                    placeholder="Enter a TGCLLI, ZCLLI or TSC"
                    style={{ width: 'min(100%, 520px)', boxSizing: 'border-box', border: `2px solid ${C.teal}`, borderRadius: 6, padding: '10px 12px', fontSize: 14, fontWeight: 600, color: C.navy, outlineColor: C.orange }}
                  />
                  {execIdSearch.trim() && (
                    <div style={{ marginTop: 10, borderTop: `1px solid ${C.border}`, maxHeight: 300, overflowY: 'auto' }}>
                      {execTrunksLoading && <div style={{ padding: 14, color: C.muted, fontSize: 12 }}>Loading trunk groups...</div>}
                      {!execTrunksLoading && execTrunksError && <div style={{ padding: 14, color: C.red, fontSize: 12 }}>Unable to load trunk-group search data.</div>}
                      {!execTrunksLoading && !execTrunksError && execSearchResults.length === 0 && (
                        <div style={{ padding: 14, color: C.muted, fontSize: 12 }}>No TGCLLI, ZCLLI or TSC matches this search.</div>
                      )}
                      {!execTrunksLoading && execSearchResults.map((trunk: any, index: number) => (
                        (() => {
                          const label = String(trunk.blocking_label || 'N/A').toUpperCase();
                          const isAlert = ['OOS', 'AUGMENT'].includes(label);
                          const resultColor = isAlert ? C.red : asNum(trunk.savings) > 0 ? C.green : C.orange;
                          const resultBackground = isAlert ? '#FDECEA' : asNum(trunk.savings) > 0 ? '#E8F5E9' : '#FFF8E8';
                          const oos = label === 'OOS' ? getOosDetails(trunk) : null;
                          const badgeBackground = label === 'OOS' ? oos?.background : label === 'AUGMENT' ? C.red : label === 'MONITOR' ? '#D97A1B' : label === 'IN_PROGRESS' ? '#0B7F7F' : label === 'OK' ? '#0a7f3f' : resultColor;
                          const badgeColor = label === 'OOS' ? oos?.color : '#fff';
                          const latestUtil = asNum(trunk.latest_util);
                          const latestUtilDate = trunk.latest_util_date ? new Date(trunk.latest_util_date).toLocaleDateString('en-US', { year: 'numeric', month: 'numeric', day: 'numeric' }) : null;
                          return (
                        <button
                          key={`${trunk.planner}-${trunk.zclli}-${index}`}
                          type="button"
                          onClick={() => setExecDetailsTrunk(trunk)}
                          style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', padding: '10px 12px', border: `1px solid ${C.border}`, borderLeft: `4px solid ${resultColor}`, borderRadius: 7, background: resultBackground, textAlign: 'left', cursor: 'pointer', color: C.navy, fontSize: 11 }}
                        >
                          <span style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 180 }}>
                            <span style={{ background: badgeBackground, color: badgeColor, padding: '3px 8px', borderRadius: 3, fontSize: 9, fontWeight: 800, whiteSpace: 'nowrap', marginTop: 1 }}>{displayLabel(label)}</span>
                            <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <strong style={{ fontSize: 11 }}>{trunk.zclli || '-'}</strong>
                              <small style={{ color: C.muted, fontSize: 10 }}>{trunk.oc_name || trunk.planner || '-'}</small>
                              <small style={{ color: C.muted, fontSize: 10 }}>Planner: {trunk.planner || '-'} · TGCLLI: {trunk.first_trunk_group || trunk.tgclli || '-'}{Array.isArray(trunk.tsc_list) && trunk.tsc_list.length > 0 ? ` · TSC: ${trunk.tsc_list.join(', ')}` : ''}</small>
                            </span>
                          </span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                            {trunk.blocking_points != null && <span style={{ color: C.muted, fontSize: 10, whiteSpace: 'nowrap' }}>Blocking points: <strong style={{ color: C.navy }}>{asNum(trunk.blocking_points).toLocaleString()}</strong></span>}
                            <span style={{ color: C.muted, fontSize: 10, whiteSpace: 'nowrap' }}>Util: <strong style={{ color: latestUtil >= 0.95 ? '#C72C48' : latestUtil >= 0.85 ? '#D97A1B' : latestUtil >= 0.75 ? '#F19C1C' : C.navy }}>{latestUtil > 0 ? `${(latestUtil * 100).toFixed(0)}%${latestUtilDate ? ` (on ${latestUtilDate})` : ''}` : '-'}</strong></span>
                            <span style={{ color: C.teal, fontSize: 10, fontWeight: 700, border: `1px solid ${C.teal}`, borderRadius: 4, padding: '4px 8px', whiteSpace: 'nowrap' }}>View Detailed Information</span>
                          </span>
                        </button>
                          );
                        })()
                      ))}
                      {!execTrunksLoading && execSearchResults.length === 50 && (
                        <div style={{ padding: 8, color: C.muted, fontSize: 11 }}>Showing the first 50 matches. Refine the search to narrow results.</div>
                      )}
                    </div>
                  )}
                </section>

                <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, overflow: 'hidden' }}>
                  <div style={{ background: C.navy, padding: '11px 16px' }}>
                    <div style={{ color: '#fff', fontWeight: 800, fontSize: 13 }}>Planner Risk Matrix (Live)</div>
                    <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: 10, marginTop: 1 }}>
                      Source: /summary per planner
                    </div>
                  </div>

                  <div style={{ overflowX: 'auto' }}>
                    <table className="lumen-table">
                      <thead>
                        <tr>
                          <th style={{ textAlign: 'left', paddingLeft: 14 }}>Planner</th>
                          <th>Severity</th>
                          <th>Total Blocking TG's</th>
                          <th>At 75%</th>
                          <th>At 90%</th>
                          <th>Snapshot</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {execRows.map((row, i) => {
                          const sev = getSeverityFromCounts(row.at_90_count, row.at_75_count);
                          const badge = getSeverityBadge(sev);
                          return (
                            <tr key={i} style={{ cursor: 'pointer' }} onClick={() => selectPlanner(row.planner)}>
                              <td style={{ textAlign: 'left', paddingLeft: 14, fontWeight: 600, color: C.navy, fontSize: 12 }}>{row.planner}</td>
                              <td style={{ textAlign: 'center' }}>
                                <span className={`badge ${badge.cls}`}>{badge.label}</span>
                              </td>
                              <td>{row.total_tgs}</td>
                              <td>{row.at_75_count}</td>
                              <td>{row.at_90_count}</td>
                              <td style={{ fontSize: 10, color: C.muted }}>{row.snapshot_date || '-'}</td>
                              <td style={{ textAlign: 'center' }}>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    selectPlanner(row.planner);
                                  }}
                                  style={{
                                    background: C.orange,
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: 5,
                                    padding: '2px 8px',
                                    fontSize: 9,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    letterSpacing: '0.06em',
                                  }}
                                >
                                  OPEN
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, padding: 14 }}>
                  <div style={{ fontSize: 8, fontWeight: 900, letterSpacing: '0.15em', color: C.muted, marginBottom: 2 }}>LIVE RISK DISTRIBUTION</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: C.navy, marginBottom: 10 }}>At-75 and At-90 counts by planner</div>
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={execRows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F0F4F8" />
                      <XAxis dataKey="planner" tick={{ fontSize: 9 }} interval={0} angle={-20} textAnchor="end" height={62} />
                      <YAxis tick={{ fontSize: 9 }} width={34} />
                      <Tooltip content={<CustomTooltip />} />
                      <Bar dataKey="at_75_count" name="At 75%" fill={C.amber} radius={[3, 3, 0, 0]} />
                      <Bar dataKey="at_90_count" name="At 90%" fill={C.red} radius={[3, 3, 0, 0]} />
                      <Legend />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {!execLoading && !execError && (
              <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: '1fr 360px', gap: 12 }}>
                <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, padding: 14 }}>
                  <div style={{ fontSize: 8, fontWeight: 900, letterSpacing: '0.15em', color: C.muted, marginBottom: 2 }}>EXEC DISCONNECT VIEW</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: C.navy, marginBottom: 10 }}>Potential savings by planner (from disconnect report logic)</div>
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={execRows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F0F4F8" />
                      <XAxis dataKey="planner" tick={{ fontSize: 9 }} interval={0} angle={-20} textAnchor="end" height={60} />
                      <YAxis tick={{ fontSize: 9 }} width={48} tickFormatter={(v: number) => `$${Math.round(v / 1000)}K`} />
                      <Tooltip formatter={(v, n) => (n === 'Savings' ? [`$${Math.round(v as number).toLocaleString()}`, n] : [v, n])} />
                      <Bar dataKey="disco_savings" name="Savings" fill={C.green} radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, overflow: 'hidden' }}>
                  <div style={{ background: `linear-gradient(90deg, ${C.green} 0%, #0a7f3f 100%)`, padding: '11px 14px' }}>
                    <div style={{ color: '#fff', fontWeight: 800, fontSize: 12 }}>Top Disconnect Planners</div>
                    <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 9 }}>Sorted by estimated monthly savings</div>
                  </div>
                  <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {execRows
                      .filter((r) => asNum(r.disco_savings) > 0)
                      .sort((a, b) => asNum(b.disco_savings) - asNum(a.disco_savings))
                      .slice(0, 8)
                      .map((r) => (
                        <div
                          key={r.planner}
                          onClick={() => selectPlannerDisconnect(r.planner)}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '6px 8px',
                            borderRadius: 7,
                            background: '#F8FAFB',
                            cursor: 'pointer',
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: C.navy }}>{r.planner}</div>
                            <div style={{ fontSize: 9, color: C.muted }}>{Math.round(asNum(r.disco_count))} disconnect rows</div>
                          </div>
                          <div style={{ fontSize: 11, fontWeight: 800, color: C.green }}>${Math.round(asNum(r.disco_savings)).toLocaleString()}</div>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {view === 'planner' && (
          <>
            {selectedPlanner === 'all' ? (
              <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, padding: 48, textAlign: 'center' }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: C.navy, marginBottom: 8 }}>Select a planner from the header</div>
                <div style={{ fontSize: 13, color: C.muted }}>Planner view requires a specific planner selection.</div>
              </div>
            ) : (
              <>
                <div
                  style={{
                    background: `linear-gradient(135deg, ${C.orange} 0%, #b84510 100%)`,
                    borderRadius: 12,
                    padding: '16px 22px',
                    marginBottom: 12,
                    color: '#fff',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 9, fontWeight: 900, letterSpacing: '0.15em', color: 'rgba(255,255,255,0.5)', marginBottom: 4 }}>PLANNER DASHBOARD</div>
                      <div style={{ fontSize: 26, fontWeight: 900 }}>{selectedPlanner}</div>
                      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)', marginTop: 3 }}>
                        {plannerMode === 'blocking'
                          ? `Blocking snapshot: ${plannerKpis?.blocking?.snapshot_date || '...'}`
                          : `Disconnect snapshot: ${plannerKpis?.disco?.eff_date || plannerKpis?.blocking?.snapshot_date || '...'}`}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      {(
                        plannerMode === 'blocking'
                          ? [
                              {
                                label: 'At >=90% Util',
                                value: plannerKpis?.blocking ? plannerKpis.blocking.at_90_count : cardsLoading ? '...' : '-',
                              },
                              {
                                label: 'At >=75% Util',
                                value: plannerKpis?.blocking ? plannerKpis.blocking.at_75_count : cardsLoading ? '...' : '-',
                              },
                              {
                                label: 'Total TGs',
                                value: plannerKpis?.blocking ? plannerKpis.blocking.total_tgs : cardsLoading ? '...' : '-',
                              },
                              {
                                label: 'Disco Savings',
                                value:
                                  plannerKpis?.disco?.savings != null
                                    ? `$${Math.round(plannerKpis.disco.savings).toLocaleString()}`
                                    : cardsLoading
                                      ? '...'
                                      : '-',
                              },
                            ]
                          : [
                              {
                                label: 'Disco Rows',
                                value: plannerKpis?.disco?.needed_disco_count ?? (cardsLoading ? '...' : '-'),
                              },
                              {
                                label: 'Needed Disco DS0s',
                                value: plannerKpis?.disco?.needed_disco ?? (cardsLoading ? '...' : '-'),
                              },
                              {
                                label: 'Goal DS0s',
                                value: plannerKpis?.disco?.goal_ds0s ?? (cardsLoading ? '...' : '-'),
                              },
                              {
                                label: 'Savings',
                                value:
                                  plannerKpis?.disco?.savings != null
                                    ? `$${Math.round(plannerKpis.disco.savings).toLocaleString()}`
                                    : cardsLoading
                                      ? '...'
                                      : '-',
                              },
                            ]
                      ).map((stat, i) => (
                        <div key={i} style={{ background: 'rgba(0,0,0,0.15)', borderRadius: 9, padding: '8px 16px', textAlign: 'center', minWidth: 95 }}>
                          <div style={{ fontSize: 20, fontWeight: 900 }}>{stat.value}</div>
                          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.65)', fontWeight: 600, letterSpacing: '0.06em', marginTop: 2 }}>
                            {stat.label}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {plannerMode === 'blocking' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                  <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, overflow: 'hidden' }}>
                    <div style={{ background: C.navy, padding: '11px 16px' }}>
                      <div style={{ color: '#fff', fontWeight: 800, fontSize: 13 }}>My Actions Today</div>
                      <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: 9 }}>Derived from live cards and KPI snapshots</div>
                    </div>
                    <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {cardsLoading ? (
                        <div style={{ padding: 20, textAlign: 'center', color: C.muted, fontSize: 12 }}>Loading...</div>
                      ) : backendDown ? (
                        <div style={{ padding: 20, textAlign: 'center', color: C.muted, fontSize: 12 }}>Backend offline.</div>
                      ) : actionCards.length ? (
                        actionCards.map((act, i) => {
                          const isExpanded = !!expandedActionCards[i];
                          return (
                          <div key={i} className={`action-card ${act.priority}`}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 5, gap: 6 }}>
                              <span className={`badge badge-${act.priority === 'critical' ? 'critical' : act.priority === 'high' ? 'high' : 'medium'}`}>
                                {act.priority.toUpperCase()}
                              </span>
                              <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.06em', color: act.due === 'TODAY' ? C.red : C.muted }}>{act.due}</span>
                            </div>
                            <div style={{ fontSize: 12, color: C.text, lineHeight: 1.55, marginBottom: 5 }}>{act.action}</div>
                            <div style={{ fontSize: 10, color: C.muted, fontWeight: 600 }}>
                              {isExpanded ? act.allZclli.join(', ') : act.metric}
                            </div>
                            {act.allZclli.length > 3 && (
                              <button
                                onClick={() => setExpandedActionCards((prev) => ({ ...prev, [i]: !prev[i] }))}
                                style={{ marginTop: 5, padding: '2px 8px', fontSize: 9, fontWeight: 700, cursor: 'pointer', background: 'transparent', color: C.teal, border: `1px solid ${C.teal}`, borderRadius: 5 }}
                              >
                                {isExpanded ? 'Show Less' : `View All (${act.allZclli.length})`}
                              </button>
                            )}
                          </div>
                          );
                        })
                      ) : (
                        <div style={{ padding: 20, textAlign: 'center', color: C.muted, fontSize: 12 }}>No actions required at this time.</div>
                      )}
                    </div>
                  </div>

                  <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, overflow: 'hidden' }}>
                    <div style={{ background: `linear-gradient(90deg, ${C.teal} 0%, #005070 100%)`, padding: '11px 16px' }}>
                      <div style={{ color: '#fff', fontWeight: 800, fontSize: 13 }}>Data Insights</div>
                      <div style={{ color: 'rgba(255,255,255,0.55)', fontSize: 9 }}>Live interpretation from current planner cards</div>
                    </div>
                    <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {!blockingTrunks.length ? (
                        <div style={{ padding: 20, textAlign: 'center', color: C.muted, fontSize: 12 }}>No insight data available.</div>
                      ) : (() => {
                        const augmentCount = blockingTrunks.filter((c) => c.blocking_label === 'AUGMENT').length;
                        const inProgressCount = blockingTrunks.filter((c) => c.blocking_label === 'IN_PROGRESS').length;
                        const okCount = blockingTrunks.filter((c) => c.blocking_label === 'OK').length;
                        const chartData = [
                          { name: displayLabel('AUGMENT'), value: augmentCount, fill: C.red },
                          { name: 'IN_PROGRESS', value: inProgressCount, fill: C.amber },
                          { name: 'OK', value: okCount, fill: C.green },
                        ].filter(d => d.value > 0);
                        
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {chartData.length > 0 ? (
                              <ResponsiveContainer width="100%" height={150}>
                                <BarChart data={chartData}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#F0F4F8" />
                                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                                  <YAxis tick={{ fontSize: 9 }} />
                                  <Tooltip formatter={(v) => [v, 'Count']} />
                                  <Bar dataKey="value" fill={C.navy} radius={[8, 8, 0, 0]} />
                                </BarChart>
                              </ResponsiveContainer>
                            ) : (
                              <div style={{ textAlign: 'center', padding: 20, color: C.muted, fontSize: 12 }}>No trunk groups to display</div>
                            )}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              {augmentCount > 0 && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <div style={{ width: 12, height: 12, background: C.red, borderRadius: 2 }}></div>
                                  <div style={{ fontSize: 12, color: C.text }}><strong>{augmentCount}</strong> TGs flagged as {displayLabel('AUGMENT')} (require orders)</div>
                                </div>
                              )}
                              {inProgressCount > 0 && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <div style={{ width: 12, height: 12, background: C.amber, borderRadius: 2 }}></div>
                                  <div style={{ fontSize: 12, color: C.text }}><strong>{inProgressCount}</strong> TGs IN_PROGRESS (pending changes)</div>
                                </div>
                              )}
                              {okCount > 0 && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <div style={{ width: 12, height: 12, background: C.green, borderRadius: 2 }}></div>
                                  <div style={{ fontSize: 12, color: C.text }}><strong>{okCount}</strong> TGs OK (no action needed)</div>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
                )}

                {plannerMode === 'blocking' && (() => {
                  // Get top 10 trunk groups by latest daily utilization (from /blocking/trunks)
                  const top5Trunks = [...blockingTrunks]
                    .sort((a: any, b: any) => asNum(b.latest_util) - asNum(a.latest_util))
                    .slice(0, 10);

                  const colors = ['#EF4444', '#F97316', '#22C55E', '#1E3A8A', '#9333EA', '#0D9488', '#DB2777', '#65A30D', '#CA8A04', '#0284C7'];

                  // Real data only: each trunk's actual latest_util (decimal 0-1 from backend, convert to %)
                  const chartData = top5Trunks.map((trunk: any, idx: number) => ({
                    zclli: trunk.zclli,
                    util: Number((asNum(trunk.latest_util) * 100).toFixed(1)),
                    fill: colors[idx],
                  }));

                  // Dynamic snapshot date: latest date present across all trunks
                  const latestDateMs = blockingTrunks.reduce((max: number, t: any) => {
                    const ms = t.latest_util_date ? new Date(t.latest_util_date).getTime() : 0;
                    return ms > max ? ms : max;
                  }, 0);
                  const latestDateLabel = latestDateMs
                    ? new Date(latestDateMs).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' })
                    : '-';

                  return (
                    <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, padding: 16, marginBottom: 12 }}>
                      <div style={{ fontSize: 8, fontWeight: 900, letterSpacing: '0.15em', color: C.muted, marginBottom: 2 }}>TOP 10 UTILIZATION TRUNK GROUPS ON {latestDateLabel}</div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: C.navy, marginBottom: 12 }}>Highest utilization trunk groups (latest day snapshot)</div>
                      {top5Trunks.length ? (
                        <>
                          <ResponsiveContainer width="100%" height={320}>
                            <BarChart data={chartData} margin={{ top: 10, right: 30, left: 24, bottom: 10 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#F0F4F8" />
                              <XAxis dataKey="zclli" tick={{ fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={50} />
                              <YAxis
                                tick={{ fontSize: 11 }}
                                width={60}
                                tickFormatter={(v: number) => `${v}%`}
                                label={{ value: `UTIL% on ${latestDateLabel}`, angle: -90, position: 'insideLeft', style: { fontSize: 11, textAnchor: 'middle' }, dy: 40 }}
                              />
                              <Tooltip formatter={(v) => [`${v}%`, `UTIL% on ${latestDateLabel}`]} />
                              <Bar dataKey="util" name={`UTIL% on ${latestDateLabel}`} radius={[4, 4, 0, 0]}>
                                {chartData.map((d, idx) => (
                                  <Cell key={idx} fill={d.fill} />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                          <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
                            {top5Trunks.map((trunk: any, idx: number) => (
                              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                                <div style={{ width: 14, height: 14, background: colors[idx], borderRadius: 2 }}></div>
                                <span style={{ fontWeight: 600, color: C.navy }}>{trunk.zclli}</span>
                                <span style={{ color: C.muted }}>({(asNum(trunk.latest_util) * 100).toFixed(1)}%)</span>
                              </div>
                            ))}
                          </div>
                        </>
                      ) : (
                        <div style={{ textAlign: 'center', padding: 40, color: C.muted, fontSize: 12 }}>No trunk groups available.</div>
                      )}
                    </div>
                  );
                })()}

                {plannerMode === 'disconnect' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 12, marginBottom: 12 }}>
                    <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, overflow: 'hidden' }}>
                      <div style={{ padding: '11px 14px', borderBottom: `1px solid ${C.border}` }}>
                        <div style={{ fontWeight: 800, fontSize: 12, color: C.navy }}>Disconnect Breakdown</div>
                        <div style={{ fontSize: 9, color: C.muted, marginTop: 2 }}>
                          {plannerKpis?.disco?.eff_date ? `Snapshot ${plannerKpis.disco.eff_date}` : 'Loading...'}
                        </div>
                      </div>
                      <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 9 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#E8F5E9', borderRadius: 8 }}>
                          <div style={{ fontSize: 10, fontWeight: 700, color: C.green }}>Needed Disco DS0s</div>
                          <div style={{ fontSize: 22, fontWeight: 900, color: C.green }}>{plannerKpis?.disco?.needed_disco ?? '-'}</div>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#F0F4F8', borderRadius: 8 }}>
                          <div style={{ fontSize: 10, fontWeight: 700, color: C.navy }}>Goal DS0s</div>
                          <div style={{ fontSize: 22, fontWeight: 900, color: C.navy }}>{plannerKpis?.disco?.goal_ds0s ?? '-'}</div>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#FEF3E2', borderRadius: 8 }}>
                          <div style={{ fontSize: 10, fontWeight: 700, color: '#C07000' }}>Rows with Savings</div>
                          <div style={{ fontSize: 22, fontWeight: 900, color: '#C07000' }}>{plannerKpis?.disco?.needed_disco_count ?? '-'}</div>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#FDECEA', borderRadius: 8 }}>
                          <div style={{ fontSize: 10, fontWeight: 700, color: C.red }}>Est. Savings</div>
                          <div style={{ fontSize: 22, fontWeight: 900, color: C.red }}>${Math.round(asNum(plannerKpis?.disco?.savings)).toLocaleString()}</div>
                        </div>
                      </div>
                    </div>

                    <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, padding: 16 }}>
                      <div style={{ fontSize: 8, fontWeight: 900, letterSpacing: '0.15em', color: C.muted, marginBottom: 2 }}>DISCONNECT SAVINGS VIEW</div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: C.navy, marginBottom: 12 }}>Top savings opportunities for current planner</div>
                      {(() => {
                        const savingsCards = [...discoCards]
                          .filter((r) => asNum(r.savings) > 0)
                          .sort((a, b) => asNum(b.savings) - asNum(a.savings))
                          .slice(0, 12);
                        if (!savingsCards.length) {
                          return (
                            <div style={{ textAlign: 'center', padding: 40, color: C.muted, fontSize: 12 }}>
                              No disconnect rows with positive savings for this planner.
                            </div>
                          );
                        }
                        return (
                          <ResponsiveContainer width="100%" height={220}>
                            <BarChart data={savingsCards}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#F0F4F8" />
                              <XAxis dataKey="zclli" tick={{ fontSize: 8 }} interval={0} angle={-20} textAnchor="end" height={56} />
                              <YAxis tick={{ fontSize: 9 }} width={44} tickFormatter={(v: number) => `$${Math.round(v / 1000)}K`} />
                              <Tooltip formatter={(v) => [`$${Math.round(v as number).toLocaleString()}`, 'Savings']} />
                              <Bar dataKey="savings" name="Savings" fill={C.green} radius={[3, 3, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {plannerMode === 'blocking' && (
                  <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, overflow: 'hidden', marginBottom: 12 }}>
                    <div style={{ background: C.navy, padding: '11px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <div style={{ color: '#fff', fontWeight: 800, fontSize: 13 }}>Trunk Group Recommendations</div>
                        <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: 9 }}>Live from /cards and rules engine output</div>
                      </div>
                      {!cardsLoading && !backendDown && trunkCards.length > 0 && (
                        <div style={{ display: 'flex', gap: 6 }}>
                          {(['AUGMENT', 'DISCO', 'MONITOR', 'IN_PROGRESS'] as const).map((lbl) => {
                            const cnt = trunkCards.filter((c) => c.label === lbl).length;
                            if (!cnt) return null;
                            const m = LABEL_META[lbl] || LABEL_META.UNKNOWN;
                            return (
                              <div key={lbl} style={{ background: m.bg, color: m.fg, borderRadius: 6, padding: '3px 8px', fontSize: 10, fontWeight: 800 }}>
                                {cnt} {m.short}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {!backendDown && blockingTrunks.length > 0 && (
                      <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {/* Filter section */}
                        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 10 }}>
                          <span style={{ fontWeight: 700, color: C.navy }}>FILTER:</span>
                          {['ALL', 'AUGMENT', 'MONITOR', 'IN_PROGRESS', 'OOS', 'OK'].map((filter) => {
                            const filteredCount = blockingTrunks.filter((t: any) =>
                              (filter === 'ALL' || t.blocking_label === filter) && matchesBlockingIdSearch(t, idSearch)
                            ).length;
                            
                            return (
                              <button
                                key={filter}
                                onClick={() => setCardFilter(filter)}
                                disabled={sortByBlockingPoints}
                                style={{
                                  padding: '4px 10px',
                                  fontSize: 10,
                                  fontWeight: 600,
                                  cursor: sortByBlockingPoints ? 'not-allowed' : 'pointer',
                                  opacity: sortByBlockingPoints ? 0.65 : 1,
                                  background: cardFilter === filter ? C.navy : 'transparent',
                                  color: cardFilter === filter ? '#fff' : C.navy,
                                  border: `1px solid ${cardFilter === filter ? C.navy : C.border}`,
                                  borderRadius: 4,
                                }}
                              >
                                {displayLabel(filter)} ({filteredCount})
                              </button>
                            );
                          })}
                          <label htmlFor="sort-blocking-points" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 4, fontSize: 11, fontWeight: 700, color: C.navy, whiteSpace: 'nowrap' }}>
                            <input
                              id="sort-blocking-points"
                              type="checkbox"
                              checked={sortByBlockingPoints}
                              onChange={(event) => {
                                setSortByBlockingPoints(event.target.checked);
                                setCardFilter('ALL');
                                setBlockingPage(1);
                              }}
                            />
                            Sort by blocking points
                          </label>
                          <label htmlFor="planner-trunk-search" style={{ display: 'flex', gap: 8, alignItems: 'center', marginLeft: 'auto', fontSize: 12, fontWeight: 800, color: C.navy }}>
                            SEARCH
                          <input
                            id="planner-trunk-search"
                            type="text"
                            placeholder="TGCLLI, ZCLLI or TSC"
                            value={idSearch}
                            onChange={(e) => setIdSearch(e.target.value)}
                            style={{
                              padding: '8px 11px',
                              fontSize: 13,
                              fontWeight: 600,
                              border: `2px solid ${C.teal}`,
                              borderRadius: 5,
                              width: 220,
                              maxWidth: '100%',
                              color: C.navy,
                              outlineColor: C.orange,
                            }}
                          />
                          </label>
                        </div>

                        {/* Trunk groups list with pagination */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {(() => {
                            const filtered = blockingTrunks
                              .filter((trunk: any) => {
                                if (!sortByBlockingPoints && cardFilter !== 'ALL' && trunk.blocking_label !== cardFilter) return false;
                                if (!matchesBlockingIdSearch(trunk, idSearch)) return false;
                                return true;
                              })
                              .sort((a: any, b: any) => {
                                if (sortByBlockingPoints) {
                                  const blockingPointsDifference = asNum(b.blocking_points) - asNum(a.blocking_points);
                                  if (blockingPointsDifference !== 0) return blockingPointsDifference;
                                }
                                const priorityMap: { [key: string]: number } = {
                                  'OOS': -1,
                                  'AUGMENT': 0,
                                  'MONITOR': 1,
                                  'IN_PROGRESS': 2,
                                  'OK': 3,
                                };
                                const aPriority = priorityMap[a.blocking_label] ?? 999;
                                const bPriority = priorityMap[b.blocking_label] ?? 999;
                                if (aPriority !== bPriority) return aPriority - bPriority;
                                const dateA = new Date(a.latest_util_date || 0).getTime();
                                const dateB = new Date(b.latest_util_date || 0).getTime();
                                return dateB - dateA;
                              });

                            const itemsPerPage = 10;
                            const totalPages = Math.ceil(filtered.length / itemsPerPage);
                            const currentPage = Math.max(1, Math.min(blockingPage, totalPages || 1));
                            const startIdx = (currentPage - 1) * itemsPerPage;
                            const paginatedTrunks = filtered.slice(startIdx, startIdx + itemsPerPage);

                            return (
                              <>
                                {paginatedTrunks.map((trunk: any) => {
                              // Scale goal_util from decimal (0-1) to percentage (0-100)
                              const goalUtil = (asNum(trunk.goal_util) || 0.85) * 100;
                              const latestUtil = asNum(trunk.latest_util) || 0;
                              const max2WeekUtil = asNum(trunk.max_2week_util) || 0;
                              const pctOrigPercent = (asNum(trunk.pct_orig) * 100).toFixed(2);
                              const oos = trunk.blocking_label === 'OOS' ? getOosDetails(trunk) : null;
                              // Format latest_util_date for display
                              const latestUtilDate = trunk.latest_util_date ? new Date(trunk.latest_util_date).toLocaleDateString('en-US', { year: 'numeric', month: 'numeric', day: 'numeric' }) : null;

                            let utilColor = C.navy;
                            if (latestUtil >= 0.95) utilColor = '#C72C48';
                            else if (latestUtil >= 0.85) utilColor = '#D97A1B';
                            else if (latestUtil >= 0.75) utilColor = '#F19C1C';
                            
                            // Badge color for blocking_label
                            let badgeColor = '#666';
                            let badgeBg = '#E0E0E0';
                            if (trunk.blocking_label === 'AUGMENT') { badgeColor = '#fff'; badgeBg = '#C72C48'; }
                            else if (trunk.blocking_label === 'MONITOR') { badgeColor = '#fff'; badgeBg = '#D97A1B'; }
                            else if (trunk.blocking_label === 'IN_PROGRESS') { badgeColor = '#fff'; badgeBg = '#0B7F7F'; }
                            else if (trunk.blocking_label === 'OK') { badgeColor = '#fff'; badgeBg = '#0a7f3f'; }
                            else if (trunk.blocking_label === 'OOS') { badgeColor = oos?.color || '#555555'; badgeBg = oos?.background || '#E0E0E0'; }

                            const isExpanded = expandedTrunk === trunk.zclli;

                            return (
                              <div
                                key={trunk.zclli}
                                style={{
                                  borderRadius: 8,
                                  border: `1px solid ${C.border}`,
                                  background: '#fff',
                                  overflow: 'hidden',
                                }}
                              >
                                {/* Compact view */}
                                <div style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'space-between' }}>
                                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1 }}>
                                    <div style={{ background: badgeBg, color: badgeColor, padding: '3px 8px', borderRadius: 3, fontSize: 9, fontWeight: 800, whiteSpace: 'nowrap', marginTop: 1 }}>
                                      {displayLabel(trunk.blocking_label || 'N/A')}
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                      <div style={{ fontWeight: 700, fontSize: 11, color: C.navy }}>{trunk.zclli}</div>
                                      <div style={{ fontSize: 10, color: C.muted }}>{trunk.oc_name}</div>
                                    </div>
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                                    {trunk.blocking_points != null && (
                                      <div style={{ fontSize: 10, color: C.muted, whiteSpace: 'nowrap' }}>
                                        Blocking points: <span style={{ fontWeight: 800, color: C.navy }}>{asNum(trunk.blocking_points).toLocaleString()}</span>
                                      </div>
                                    )}
                                    <div style={{ fontSize: 10, color: C.muted }}>
                                      Util: <span style={{ fontWeight: 700, color: utilColor }}>{latestUtil > 0 ? `${(latestUtil * 100).toFixed(0)}%${latestUtilDate ? ` (on ${latestUtilDate})` : ''}` : '-'}</span>
                                    </div>
                                    <button
                                      onClick={() => setExpandedTrunk(isExpanded ? null : trunk.zclli)}
                                      style={{
                                        padding: '4px 10px',
                                        fontSize: 10,
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                        background: 'transparent',
                                        color: C.teal,
                                        border: `1px solid ${C.teal}`,
                                        borderRadius: 4,
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      {isExpanded ? 'Hide' : 'View'} Detailed Information
                                    </button>
                                  </div>
                                </div>

                                {/* Expanded detailed view */}
                                {isExpanded && (
                                  <div style={{ padding: '12px 12px', background: '#F8FAFB', borderTop: `1px solid ${C.border}`, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 16px', fontSize: 10 }}>
                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Util %</div>
                                      <div style={{ fontWeight: 700, color: utilColor }}>{(latestUtil * 100).toFixed(2)}%{latestUtilDate ? ` (on ${latestUtilDate})` : ''}</div>
                                    </div>

                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Blocking Points</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{trunk.blocking_points == null ? '-' : asNum(trunk.blocking_points).toLocaleString()}</div>
                                    </div>

                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Pending DS0 Orders</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{asNum(trunk.total_pending).toLocaleString()}</div>
                                    </div>

                                    {trunk.blocking_label === 'OOS' && (
                                      <>
                                        <div style={{ gridColumn: '1 / -1', background: oos?.background, border: `1px solid ${oos?.color}`, borderRadius: 5, padding: '7px 9px', color: oos?.color, fontWeight: 800 }}>
                                          {oos?.status}: {oos?.outOfService.toLocaleString()} DS0s unavailable ({oos?.affectedPct.toFixed(1)}% of installed capacity)
                                        </div>
                                        <div>
                                          <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Total Installed DS0</div>
                                          <div style={{ fontWeight: 700, color: C.navy }}>{asNum(trunk.total_installed).toLocaleString()}</div>
                                        </div>

                                        <div>
                                          <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Total Active DS0</div>
                                          <div style={{ fontWeight: 700, color: C.navy }}>{asNum(trunk.total_active).toLocaleString()}</div>
                                        </div>
                                        <div>
                                          <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>OOS DS0s</div>
                                          <div style={{ fontWeight: 800, color: oos?.color }}>{oos?.outOfService.toLocaleString()}</div>
                                        </div>
                                      </>
                                    )}

                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Max 2 Weeks Util%</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{formatUtilPercent(max2WeekUtil)}</div>
                                    </div>

                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Days High (≥{goalUtil.toFixed(0)}%)</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{asNum(trunk.days_high)}/14</div>
                                    </div>

                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Pct Orig</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{pctOrigPercent}%</div>
                                    </div>

                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Two Week Ovfl</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{asNum(trunk.two_week_ovfl).toLocaleString()}</div>
                                    </div>

                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Two Week Defl</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{asNum(trunk.two_week_defl).toLocaleString()}</div>
                                    </div>

                                    <div style={{ gridColumn: '1 / -1' }}>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Goal Util</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{goalUtil.toFixed(0)}%</div>
                                    </div>

                                    <div style={{ gridColumn: '1 / -1', minWidth: 0 }}>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Latest Notes</div>
                                      <div style={{ color: C.navy, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{trunk.notes?.trim() || 'No notes available'}</div>
                                    </div>
                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Note Date</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{trunk.note_date || '-'}</div>
                                    </div>

                                    {/* Action buttons */}
                                    <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, marginTop: 8 }}>
                                      <button
                                        onClick={() => openTrend(trunk.first_trunk_group, trunk.zclli, { mode: 'blocking', activeDs0: asNum(trunk.total_active), installedDs0: asNum(trunk.total_installed), blockingPoints: asNum(trunk.blocking_points), firstTgclli: trunk.first_trunk_group, dre: asNum(trunk.dre), plannedCostPerT1: asNum(trunk.planned_cost_per_t1) })}
                                        style={{ padding: '4px 12px', fontSize: 10, fontWeight: 700, cursor: 'pointer', background: 'transparent', color: C.teal, border: `1px solid ${C.teal}`, borderRadius: 6, letterSpacing: '0.04em' }}
                                      >
                                        View Trend
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                                {totalPages > 1 && (
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 12, padding: '12px 0', borderTop: `1px solid ${C.border}` }}>
                                    <button
                                      onClick={() => setBlockingPage(Math.max(1, blockingPage - 1))}
                                      disabled={blockingPage === 1}
                                      style={{
                                        padding: '6px 12px',
                                        fontSize: 11,
                                        fontWeight: 700,
                                        cursor: blockingPage === 1 ? 'not-allowed' : 'pointer',
                                        background: blockingPage === 1 ? '#E0E0E0' : C.teal,
                                        color: blockingPage === 1 ? '#999' : '#fff',
                                        border: 'none',
                                        borderRadius: 6,
                                      }}
                                    >
                                      ← Previous
                                    </button>
                                    <div style={{ fontSize: 11, fontWeight: 700, color: C.navy, minWidth: 120, textAlign: 'center' }}>
                                      Page {currentPage} of {totalPages}
                                    </div>
                                    <button
                                      onClick={() => setBlockingPage(Math.min(totalPages, blockingPage + 1))}
                                      disabled={blockingPage === totalPages}
                                      style={{
                                        padding: '6px 12px',
                                        fontSize: 11,
                                        fontWeight: 700,
                                        cursor: blockingPage === totalPages ? 'not-allowed' : 'pointer',
                                        background: blockingPage === totalPages ? '#E0E0E0' : C.teal,
                                        color: blockingPage === totalPages ? '#999' : '#fff',
                                        border: 'none',
                                        borderRadius: 6,
                                      }}
                                    >
                                      Next →
                                    </button>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    )}

                  </div>
                )}

                {plannerMode === 'disconnect' && (
                  <div style={{ background: '#fff', borderRadius: 12, border: `1px solid ${C.border}`, overflow: 'hidden', marginBottom: 12 }}>
                    <div style={{ background: `linear-gradient(90deg, ${C.green} 0%, #0a7f3f 100%)`, padding: '11px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div>
                        <div style={{ color: '#fff', fontWeight: 800, fontSize: 13 }}>Disconnect Opportunities</div>
                        <div style={{ color: 'rgba(255,255,255,0.55)', fontSize: 9 }}>Savings-focused rows with non-zero disco benefit</div>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <div style={{ background: 'rgba(255,255,255,0.15)', color: '#fff', borderRadius: 6, padding: '3px 8px', fontSize: 10, fontWeight: 800 }}>
                          {discoCards.filter((r) => r.disco_category === 'SAVINGS_OPPORTUNITY').length} SAVINGS OPP
                        </div>
                        <div style={{ background: 'rgba(255,255,255,0.15)', color: '#fff', borderRadius: 6, padding: '3px 8px', fontSize: 10, fontWeight: 800 }}>
                          {discoCards.filter((r) => r.disco_category === 'NON_SAVING_OPPORTUNITY').length} NON-SAVING
                        </div>
                      </div>
                    </div>

                    {!backendDown && discoCards.length > 0 && (
                      <div style={{ padding: '8px 16px', background: '#F8FAFB', borderBottom: `1px solid ${C.border}`, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span style={{ fontSize: 10, fontWeight: 700, color: C.muted, marginRight: 4 }}>FILTER:</span>
                        {DISCONNECT_FILTER_LABELS.map((f) => {
                          const cnt = discoFilterCounts[f as keyof typeof discoFilterCounts] ?? 0;

                          const label = getDisconnectFilterLabel(f);

                          return (
                            <button
                              key={f}
                              onClick={() => setDiscoFilter(f)}
                              style={{
                                padding: '3px 10px',
                                borderRadius: 12,
                                fontSize: 10,
                                fontWeight: 700,
                                cursor: 'pointer',
                                border: `1px solid ${discoFilter === f ? C.green : C.border}`,
                                background: discoFilter === f ? C.green : '#fff',
                                color: discoFilter === f ? '#fff' : C.muted,
                              }}
                            >
                              {label} ({cnt})
                            </button>
                          );
                        })}
                        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 10, fontWeight: 700, color: C.muted }}>SEARCH:</span>
                          <input
                            value={idSearch}
                            onChange={(e) => setIdSearch(e.target.value)}
                            placeholder="TGCLLI, ZCLLI or TSC"
                            style={{
                              border: `1px solid ${C.border}`,
                              borderRadius: 8,
                              padding: '4px 8px',
                              fontSize: 11,
                              color: C.navy,
                              minWidth: 180,
                              background: '#fff',
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div style={{ padding: 14 }}>
                      {cardsLoading && <div style={{ textAlign: 'center', padding: 30, color: C.muted }}>Loading disconnect data...</div>}
                      {!cardsLoading && backendDown && <div style={{ textAlign: 'center', padding: 30, color: C.muted }}>Backend offline.</div>}
                      {!cardsLoading && !backendDown && filteredDiscoCards.length === 0 && (
                        <div style={{ textAlign: 'center', padding: 30, color: C.muted }}>
                          {idSearch.trim()
                            ? 'No disconnect rows match the selected filter and search.'
                            : 'No disconnect opportunities with positive savings for this planner.'}
                        </div>
                      )}

                      {!cardsLoading && !backendDown && filteredDiscoCards.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {(() => {
                            const itemsPerPage = 10;
                            const totalPages = Math.ceil(filteredDiscoCards.length / itemsPerPage);
                            const currentPage = Math.max(1, Math.min(disconnectPage, totalPages || 1));
                            const startIdx = (currentPage - 1) * itemsPerPage;
                            const paginatedDiscos = filteredDiscoCards.slice(startIdx, startIdx + itemsPerPage);

                            return (
                              <>
                                {paginatedDiscos.map((row: any) => {
                            const rowKey = `${row.switch}-${row.tgclli}-${row.zclli}`;
                            const isOpen = !!expandedDisconnectRows[rowKey];
                            // Only count Needed Disco DS0s when it actually produces real dollar savings
                            const dollarGatedNeededDisco = asNum(row.savings) > 0 ? asNum(row.needed_disco) : 0;
                            const utilPct = asNum(row.utilization_pct);
                            let utilColor = C.navy;
                            if (utilPct >= 95) utilColor = '#0a7f3f';
                            else if (utilPct >= 85) utilColor = C.green;
                            else if (utilPct >= 75) utilColor = '#3FA65A';
                            const badgeBg = row.disco_category === 'SAVINGS_OPPORTUNITY' ? '#0a7f3f' : row.disco_category === 'NON_SAVING_OPPORTUNITY' ? '#D97A1B' : '#0a7f3f';
                            return (
                              <div key={rowKey} style={{ borderRadius: 8, border: `1px solid ${C.border}`, background: '#fff', overflow: 'hidden' }}>
                                {/* Compact view */}
                                <div style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'space-between' }}>
                                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1 }}>
                                    <div style={{ background: badgeBg, color: '#fff', padding: '3px 8px', borderRadius: 3, fontSize: 9, fontWeight: 700, whiteSpace: 'nowrap', marginTop: 1 }}>
                                      {row.disco_category === 'SAVINGS_OPPORTUNITY' ? 'SAVINGS OPP' : row.disco_category === 'NON_SAVING_OPPORTUNITY' ? 'NON-SAVING' : 'OK'}
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                      <div style={{ fontWeight: 700, fontSize: 11, color: C.navy }}>{row.zclli}</div>
                                      <div style={{ fontSize: 10, color: C.muted }}>{row.oc_name || stateFullName(row.state)}</div>
                                      <div style={{ fontSize: 10, color: dollarGatedNeededDisco > 0 ? C.green : C.muted, fontWeight: dollarGatedNeededDisco > 0 ? 700 : 400 }}>
                                        Savings ${Math.round(asNum(row.savings)).toLocaleString()} | Needed Disco {dollarGatedNeededDisco.toLocaleString()} DS0s
                                      </div>
                                    </div>
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                                    <div style={{ fontSize: 10, color: C.muted }}>
                                      Util: <span style={{ fontWeight: 700, color: utilColor }}>{utilPct > 0 ? `${utilPct.toFixed(0)}%${row.latest_week ? ` (on ${row.latest_week})` : ''}` : '-'}</span>
                                    </div>
                                    <button
                                      onClick={() => setExpandedDisconnectRows((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }))}
                                      style={{ padding: '4px 10px', fontSize: 10, fontWeight: 600, cursor: 'pointer', background: 'transparent', color: C.teal, border: `1px solid ${C.teal}`, borderRadius: 4, whiteSpace: 'nowrap' }}
                                    >
                                      {isOpen ? 'Hide' : 'View'} Detailed Information
                                    </button>
                                  </div>
                                </div>

                                {/* Expanded detailed view */}
                                {isOpen && (
                                  <div style={{ padding: '12px 12px', background: '#F8FAFB', borderTop: `1px solid ${C.border}`, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 16px', fontSize: 10 }}>
                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Util %</div>
                                      <div style={{ fontWeight: 700, color: utilColor }}>{utilPct.toFixed(2)}%{row.latest_week ? ` (on ${row.latest_week})` : ''}</div>
                                    </div>

                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Goal DS0s</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{Math.round(asNum(row.goal_ds0s)).toLocaleString()}</div>
                                    </div>

                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Active/Pending</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{Math.round(asNum(row.active)).toLocaleString()}/{Math.round(asNum(row.pending)).toLocaleString()}</div>
                                    </div>

                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Node Type</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{String(row.node_type || '-')}</div>
                                    </div>

                                    <div style={{ gridColumn: '1 / -1', minWidth: 0 }}>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Latest Notes</div>
                                      <div style={{ color: C.navy, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{row.notes?.trim() || 'No notes available'}</div>
                                    </div>
                                    <div>
                                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, marginBottom: 3 }}>Note Date</div>
                                      <div style={{ fontWeight: 700, color: C.navy }}>{row.note_date || '-'}</div>
                                    </div>

                                    {/* Action buttons */}
                                    <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, marginTop: 8 }}>
                                      <button
                                        onClick={() =>
                                          openTrend(row.tgclli, row.zclli, {
                                            mode: 'disconnect',
                                            activeDs0: asNum(row.active_after_pending ?? row.active),
                                            firstTgclli: row.tgclli,
                                            dre: asNum(row.dre),
                                            neededDisco: asNum(row.needed_disco),
                                          })
                                        }
                                        style={{ padding: '4px 12px', fontSize: 10, fontWeight: 700, cursor: 'pointer', background: 'transparent', color: C.teal, border: `1px solid ${C.teal}`, borderRadius: 6, letterSpacing: '0.04em' }}
                                      >
                                        View Trend
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                                {totalPages > 1 && (
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 12, padding: '12px 0', borderTop: `1px solid ${C.border}` }}>
                                    <button
                                      onClick={() => setDisconnectPage(Math.max(1, disconnectPage - 1))}
                                      disabled={disconnectPage === 1}
                                      style={{
                                        padding: '6px 12px',
                                        fontSize: 11,
                                        fontWeight: 700,
                                        cursor: disconnectPage === 1 ? 'not-allowed' : 'pointer',
                                        background: disconnectPage === 1 ? '#E0E0E0' : C.green,
                                        color: disconnectPage === 1 ? '#999' : '#fff',
                                        border: 'none',
                                        borderRadius: 6,
                                      }}
                                    >
                                      ← Previous
                                    </button>
                                    <div style={{ fontSize: 11, fontWeight: 700, color: C.navy, minWidth: 120, textAlign: 'center' }}>
                                      Page {currentPage} of {totalPages}
                                    </div>
                                    <button
                                      onClick={() => setDisconnectPage(Math.min(totalPages, disconnectPage + 1))}
                                      disabled={disconnectPage === totalPages}
                                      style={{
                                        padding: '6px 12px',
                                        fontSize: 11,
                                        fontWeight: 700,
                                        cursor: disconnectPage === totalPages ? 'not-allowed' : 'pointer',
                                        background: disconnectPage === totalPages ? '#E0E0E0' : C.green,
                                        color: disconnectPage === totalPages ? '#999' : '#fff',
                                        border: 'none',
                                        borderRadius: 6,
                                      }}
                                    >
                                      Next →
                                    </button>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {execDetailsTrunk && (
          <div
            role="presentation"
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 450, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
            onClick={() => setExecDetailsTrunk(null)}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="exec-trunk-details-title"
              style={{ background: '#fff', borderRadius: 8, width: '100%', maxWidth: 900, maxHeight: '85vh', overflow: 'auto', boxShadow: '0 16px 64px rgba(0,0,0,0.3)' }}
              onClick={(event) => event.stopPropagation()}
            >
              <header style={{ background: C.navy, padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <h2 id="exec-trunk-details-title" style={{ margin: 0, color: '#fff', fontSize: 13 }}>{execDetailsTrunk.zclli || 'Trunk group details'}</h2>
                  <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: 10, marginTop: 2 }}>{execDetailsTrunk.planner || 'Planner unavailable'}</div>
                </div>
                <button type="button" aria-label="Close trunk details" onClick={() => setExecDetailsTrunk(null)} style={{ background: 'rgba(255,255,255,0.15)', border: 0, borderRadius: 5, color: '#fff', padding: '6px 10px', cursor: 'pointer', fontWeight: 700 }}>X</button>
              </header>
              <div style={{ padding: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '8px 12px', fontSize: 10 }}>
                  {[
                    ['Planner', execDetailsTrunk.planner],
                    ['ZCLLI', execDetailsTrunk.zclli],
                    ['TGCLLI', execDetailsTrunk.first_trunk_group || execDetailsTrunk.tgclli],
                    ['Blocking status', displayLabel(execDetailsTrunk.blocking_label || 'N/A')],
                    ['Blocking points', asNum(execDetailsTrunk.blocking_points).toLocaleString()],
                    ['Latest utilization', formatUtilPercent(execDetailsTrunk.latest_util)],
                    ['Latest utilization date', execDetailsTrunk.latest_util_date || '-'],
                    ['Report date', execDetailsTrunk.report_date || '-'],
                    ['Installed DS0s', asNum(execDetailsTrunk.total_installed).toLocaleString()],
                    ['Active DS0s', asNum(execDetailsTrunk.total_active).toLocaleString()],
                    ['OOS DS0s', Math.max(0, asNum(execDetailsTrunk.total_installed) - asNum(execDetailsTrunk.total_active)).toLocaleString()],
                    ['Pending DS0s', asNum(execDetailsTrunk.total_pending).toLocaleString()],
                    ['Max 2-week utilization', formatUtilPercent(execDetailsTrunk.max_2week_util)],
                    ['Days at/above goal', `${asNum(execDetailsTrunk.days_high)}/14`],
                    ['Pct Orig', `${(asNum(execDetailsTrunk.pct_orig) * 100).toFixed(2)}%`],
                    ['Two-week overflow', asNum(execDetailsTrunk.two_week_ovfl).toLocaleString()],
                    ['Two-week deflections', asNum(execDetailsTrunk.two_week_defl).toLocaleString()],
                    ['Goal utilization', `${asNum(execDetailsTrunk.goal_util || 0.85) * (asNum(execDetailsTrunk.goal_util) > 1 ? 1 : 100)}%`],
                    ['Network', execDetailsTrunk.network || '-'],
                    ['TG type', execDetailsTrunk.tg_type || '-'],
                    ['Trunk group count', asNum(execDetailsTrunk.trunk_group_count).toLocaleString()],
                    ['First switch', execDetailsTrunk.first_switch || '-'],
                    ['Affiliate network', execDetailsTrunk.affiliate_network || '-'],
                    ['Office', execDetailsTrunk.oc_name || '-'],
                    ['State', stateFullName(execDetailsTrunk.state) || '-'],
                    ['LATA', execDetailsTrunk.lata || '-'],
                    ['Notes', execDetailsTrunk.notes || '-'],
                    ['Note date', execDetailsTrunk.note_date || '-'],
                  ].map(([label, value]) => (
                    <div key={label} style={{ borderBottom: `1px solid ${C.border}`, paddingBottom: 6 }}>
                      <div style={{ color: C.muted, fontSize: 9, fontWeight: 700, marginBottom: 3 }}>{label}</div>
                      <div style={{ color: C.navy, fontSize: 11, fontWeight: 700, overflowWrap: 'anywhere', lineHeight: 1.45 }}>{value || '-'}</div>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                  <button type="button" onClick={() => { const planner = execDetailsTrunk.planner; setExecDetailsTrunk(null); if (planner) selectPlanner(planner); }} style={{ border: `1px solid ${C.border}`, borderRadius: 5, padding: '6px 10px', background: '#fff', color: C.navy, cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>Open planner</button>
                  <button type="button" onClick={() => { const trunk = execDetailsTrunk; setExecDetailsTrunk(null); openTrend(trunk.first_trunk_group || trunk.tgclli || trunk.zclli, trunk.zclli, { mode: 'blocking', activeDs0: asNum(trunk.total_active), installedDs0: asNum(trunk.total_installed), blockingPoints: asNum(trunk.blocking_points), firstTgclli: trunk.first_trunk_group || trunk.tgclli, dre: asNum(trunk.dre), plannedCostPerT1: asNum(trunk.planned_cost_per_t1) }); }} style={{ border: 0, borderRadius: 5, padding: '6px 12px', background: C.teal, color: '#fff', cursor: 'pointer', fontSize: 11, fontWeight: 800 }}>View Trend</button>
                </div>
              </div>
            </section>
          </div>
        )}

        {trendModal && (
          <div
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
            onClick={() => {
              setTrendModal(null);
              setShowAiInsights(false);
            }}
          >
            <div
              style={{ background: '#fff', borderRadius: 14, width: '100%', maxWidth: 800, maxHeight: '90vh', overflow: 'hidden', boxShadow: '0 16px 64px rgba(0,0,0,0.35)', display: 'flex', flexDirection: 'column' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ background: C.navy, padding: '14px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderRadius: '14px 14px 0 0' }}>
                <div>
                  <div style={{ color: '#fff', fontWeight: 800, fontSize: 15 }}>Historical Trend -ZCLLI- {trendModal.zclli}</div>
                  <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 10, marginTop: 2 }}>
                    {trendModal.data?.series?.dates?.length || 0} days of history
                  </div>
                </div>
                <button onClick={() => setTrendModal(null)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', borderRadius: 8, padding: '5px 12px', cursor: 'pointer', fontSize: 14, fontWeight: 700 }}>
                  X
                </button>
              </div>

              <div style={{ padding: 20, flex: 1, overflow: 'auto', scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                {/* Hide scrollbar for Chrome/Safari */}
                <style>{`
                  div::-webkit-scrollbar { display: none; }
                `}</style>
                {trendLoading && <div style={{ textAlign: 'center', padding: 40, color: C.muted }}>Loading trend data...</div>}

                {!trendLoading && trendModal.data && (
                  <>
                    {trendModal.context?.mode !== 'disconnect' && (trendModal.data.verdict || trendModal.data.text) && (
                      <div style={{ background: '#EEF2F7', color: C.navy, borderRadius: 10, padding: '12px 16px', marginBottom: 16 }}>
                        <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 3 }}>{String(trendModal.data.verdict || 'NO_DATA').replace('_', ' ')}</div>
                        <div style={{ fontSize: 12, lineHeight: 1.6 }}>{trendModal.data.text}</div>
                      </div>
                    )}

                    {!showAiInsights && (
                      <div style={{ marginBottom: 16 }}>
                        <button
                          onClick={() => fetchAiInsights(trendModal.zclli, trendModal.context?.mode === 'disconnect' ? 'disconnect' : 'blocking')}
                          disabled={aiInsightsLoading}
                          style={{ padding: '8px 16px', borderRadius: 8, background: C.teal, color: '#fff', border: 'none', cursor: aiInsightsLoading ? 'not-allowed' : 'pointer', fontWeight: 800, fontSize: 13, opacity: aiInsightsLoading ? 0.7 : 1 }}
                        >
                          {aiInsightsLoading ? 'Computing AI Insights...' : 'Show AI Insights'}
                        </button>
                        {aiInsightUnavailable && aiInsightZclli === trendModal.zclli && (
                          <div style={{ marginTop: 8, fontSize: 11, color: C.muted, fontStyle: 'italic' }}>
                            AI insights aren&apos;t available for this trunk group (no {trendModal.context?.mode === 'disconnect' ? 'disconnect' : 'blocking'} traffic data on file).
                          </div>
                        )}
                      </div>
                    )}

                    {showAiInsights && aiInsight && aiInsightZclli === trendModal.zclli && (
                      <div
                        style={{
                          background: 'linear-gradient(90deg, #F5FBFF 0%, #ECF8FF 100%)',
                          border: `1px solid ${C.border}`,
                          borderLeft: `4px solid ${C.teal}`,
                          color: C.navy,
                          borderRadius: 10,
                          padding: '12px 14px',
                          marginBottom: 16,
                        }}
                      >
                        {(() => {
                          const raw = aiInsight.llm_summary ?? aiInsight.summary ?? '';
                          const cleaned = String(raw).replace(/\*\*/g, '').replace(/^Recommendation:\s*/i, '').trim();
                          return (
                            <div style={{ fontSize: 12, lineHeight: 1.6, marginBottom: 8 }}>
                              <div style={{ fontWeight: 900, marginBottom: 6 }}>AI INSIGHTS</div>
                              <div><span style={{ fontWeight: 900 }}>Recommendation:</span> {cleaned}</div>
                            </div>
                          );
                        })()}

                            <div style={{ fontSize: 11, color: C.muted, fontStyle: 'italic', marginBottom: 10, padding: '8px 12px', background: '#fafafa', borderRadius: 6, border: `1px solid ${C.border}` }}>
                              <span style={{ fontWeight: 600 }}>Disclaimer:</span> These predictions are AI‑generated and may not always be accurate. Verify key information before making decisions.
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <div style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 800, color: C.red }}>
                                  {aiInsight.dre_recommended ? 'Add DRE' : 'Add Active'}: +{aiInsight.dre_recommended ? asNum(aiInsight.augment_ds0_t1 ?? aiInsight.augment_ds0) : to24Block(aiInsight.augment_ds0_t1 ?? aiInsight.augment_ds0)} DS0
                                </div>
                                <div style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 800, color: C.green }}>
                                  Disconnect Active: {to24Block(aiInsight.disconnect_ds0_t1 ?? aiInsight.disconnect_ds0)} DS0
                                </div>
                                <div style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 800, color: '#1B7F3A' }}>
                                  Projected Util: {asNum(aiInsight.projected_util_pct).toFixed(1)}%
                                </div>
                                {aiInsight.goal_util_pct != null && (
                                  <div style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 800, color: '#D97706' }}>
                                    Goal Util: {asNum(aiInsight.goal_util_pct).toFixed(0)}%
                                  </div>
                                )}
                              </div>
                              <div style={{ display: 'flex', gap: 8 }}>
                                <button
                                  onClick={() => setShowAiInsights(false)}
                                  style={{ padding: '6px 12px', borderRadius: 8, background: 'transparent', color: C.muted, border: `1px solid ${C.border}`, cursor: 'pointer', fontWeight: 700, fontSize: 12 }}
                                >
                                  Hide
                                </button>
                                <button
                                  onClick={() => {
                                    // Use the same activeDs0 source as the chart projection calculation
                                    const activeDs0 = trendModal.context?.activeDs0 ?? trendModal.data?.active_ds0;
                                    const activeNum = asNum(activeDs0 || 0);
                                    const maxAdd = Math.max(24, Math.ceil(activeNum / 24) * 24);
                                    const maxRemove = Math.max(0, Math.floor((activeNum - 24) / 24) * 24);
                                    
                                    // Extract recommendation values from AI insight
                                    if (!aiInsight) {
                                      console.error('AI Insight not available for forecast suggestion');
                                      return;
                                    }
                                    
                                    // Debug: log what we're getting from aiInsight
                                    console.log('🔍 Forecast Suggestion clicked. aiInsight:', {
                                      augment_ds0_t1: aiInsight.augment_ds0_t1,
                                      augment_ds0: aiInsight.augment_ds0,
                                      disconnect_ds0_t1: aiInsight.disconnect_ds0_t1,
                                      disconnect_ds0: aiInsight.disconnect_ds0,
                                      activeDs0: activeDs0,
                                      activeNum: activeNum,
                                    });
                                    
                                    // Use the _t1 (T1 block rounded) values if available, otherwise fall back to exact
                                    let addValue = aiInsight.augment_ds0_t1 ?? aiInsight.augment_ds0 ?? 0;
                                    let remValue = aiInsight.disconnect_ds0_t1 ?? aiInsight.disconnect_ds0 ?? 0;
                                    
                                    // Ensure numeric conversion
                                    addValue = asNum(addValue);
                                    remValue = asNum(remValue);
                                    
                                    console.log('🔍 After conversion:', { addValue, remValue, maxAdd, activeNum });
                                    
                                    // Round to nearest 24
                                    const add = Math.round(addValue / 24) * 24;
                                    const rem = Math.round(remValue / 24) * 24;
                                    
                                    console.log('🔍 After rounding to 24:', { add, rem, maxAdd, maxRemove });
                                    
                                    // Choose larger magnitude between add and remove
                                    let sign = '+';
                                    let absolute = 0;
                                    if (rem > 0 && rem >= add) {
                                      sign = '-';
                                      absolute = rem;
                                    } else if (add > 0) {
                                      sign = '+';
                                      absolute = add;
                                    }
                                    
                                    console.log('🔍 Selected sign and absolute:', { sign, absolute });
                                    
                                    // Clamp to allowed ranges
                                    let signed = sign === '+' ? absolute : -absolute;
                                    if (sign === '+' && absolute > maxAdd) {
                                      console.log('🔍 Clamping add:', { absolute, maxAdd, originalSigned: signed });
                                      signed = maxAdd;
                                    }
                                    if (sign === '-' && Math.abs(signed) > maxRemove) {
                                      console.log('🔍 Clamping remove:', { signed, maxRemove });
                                      signed = -maxRemove;
                                    }

                                    console.log('🔍 Final signed value:', signed);

                                    setPresetSign(sign);
                                    setDs0Input(String(Math.abs(signed)));
                                    setDs0Delta(signed);
                                    setLastForecast(signed);
                                    setVisibleTrendMetrics((previous) => ({ ...previous, projIngress: true, projEgress: true, projUtil: true }));
                                  }}
                                  style={{ padding: '6px 12px', borderRadius: 8, background: C.teal, color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 800 }}
                                >
                                  Forecast Suggestion
                                </button>
                              </div>
                            </div>
                      </div>
                    )}

                    {trendModal.context?.mode === 'disconnect' && trendModal.data?.series?.dates?.length > 0 && (() => {
                      const series = trendModal.data.series;
                      const activeDs0 = trendModal.context?.activeDs0 ?? trendModal.data?.active_ds0;
                      // context.dre is the ZCLLI-level DRE (matches AI Insights); data.dre is per-TGCLLI and can be 0
                      const dreVal = trendModal.context?.dre ?? trendModal.data?.dre;
                      const goalUtil = trendModal.data?.goal_util ?? 0.75;
                      const totalDiscoOps = trendModal.data?.total_ds0_opportunities ?? 0;
                      
                      // Calculate max add/remove for constraints
                      const activeNum = asNum(activeDs0 || 0);
                      const maxAdd = Math.max(24, Math.ceil(activeNum / 24) * 24);
                      const maxRemove = Math.max(0, Math.floor((activeNum - 24) / 24) * 24);
                      
                      // Transform disconnect trend data - dates already ascending from the API
                      const chartData = series.dates
                        .map((d: string, i: number) => ({
                          rawDate: d,
                          date: d.slice(5),
                          util: series.util?.[i] != null ? Number(series.util[i]) : null,
                          ingressUtil: series.ingress_util_pct?.[i] != null ? Number(series.ingress_util_pct[i].toFixed(1)) : null,
                          egressUtil: series.egress_util_pct?.[i] != null ? Number(series.egress_util_pct[i].toFixed(1)) : null,
                          ingressMou: series.ingress_mou?.[i] != null ? series.ingress_mou[i] : null,
                          egressMou: series.egress_mou?.[i] != null ? series.egress_mou[i] : null,
                          overflow: series.overflow?.[i] != null ? Math.round(series.overflow[i]) : null,
                          deflections: series.deflections?.[i] != null ? Math.round(series.deflections[i]) : null,
                          neededDS0s: series.needed_ds0s?.[i] != null ? Number(series.needed_ds0s[i]) : 0,
                          savings: series.savings?.[i] != null ? Number(series.savings[i]) : 0,
                          // Goal Util is a single constant threshold (not a daily series) - repeat it per row for the table
                          goalUtil: Number((goalUtil * 100).toFixed(1)),
                        }))
                        .filter((row: any) => {
                          if (!excludeWeekends) return true;
                          const day = new Date(`${row.rawDate}T00:00:00Z`).getUTCDay();
                          return day !== 0 && day !== 6;
                        });

                      // Calculate projected utilization based on ds0Delta
                      const factor = ds0Delta !== 0 ? activeNum / (activeNum + ds0Delta) : 1;
                      const chartDataWithProj = chartData.map((r: any) => ({
                        ...r,
                        projUtil: r.util != null ? Number((r.util * factor).toFixed(1)) : null,
                        projIngress: r.ingressUtil != null ? Number((r.ingressUtil * factor).toFixed(1)) : null,
                        projEgress: r.egressUtil != null ? Number((r.egressUtil * factor).toFixed(1)) : null,
                      }));
                      
                      return (
                        <div style={{ marginBottom: 16 }}>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                            <div style={{ background: '#EBF5FB', color: C.navy, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 700 }}>
                              Active DS0: {activeDs0 != null ? Math.round(asNum(activeDs0)).toLocaleString() : '-'}
                            </div>
                            <div style={{ background: '#EBF5FB', color: C.navy, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 700 }}>
                              DRE: {dreVal != null ? Math.round(asNum(dreVal)).toLocaleString() : '-'}
                            </div>
                            <div style={{ background: '#FFE8CC', color: '#D97706', borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 700 }}>
                              Needed Disco: {totalDiscoOps > 0 ? totalDiscoOps.toLocaleString() : '0'} DS0
                            </div>
                            <div style={{ background: '#E8F5E9', color: C.green, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 700 }}>
                              Peak Savings: ${Math.round(asNum(trendModal.data?.total_potential_savings)).toLocaleString()}
                            </div>
                            {(() => {
                              // Show the actual trunk group(s) the daily traffic was pulled from - DiscoReport's
                              // own TGCLLI is often the literal "Multiple", so prefer the resolved list when we have it.
                              const resolvedTgclli: string | undefined = trendModal.data?.tgclli_list || undefined;
                              const displayTgclli = resolvedTgclli || trendModal.context?.firstTgclli;
                              if (!displayTgclli) return null;
                              const isList = displayTgclli.includes(',');
                              return (
                                <div style={{ background: '#EEF2F7', color: C.navy, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 700 }}>
                                  {isList ? 'Trunk Groups' : 'First TGCLLI'}: {displayTgclli}
                                </div>
                              );
                            })()}
                          </div>

                          {/* Forecast section for disconnect */}
                          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 0, marginBottom: 12, flexWrap: 'wrap' }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: C.navy }}>Adjust DS0s (multiples of 24)</div>
                            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                              {/* Left: sign selector */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <select
                                  value={presetSign}
                                  onChange={(e) => setPresetSign(e.target.value)}
                                  style={{ padding: '6px 8px', borderRadius: 6, border: `1px solid ${C.border}`, background: '#fff', fontSize: 13 }}
                                >
                                  <option value="+">+</option>
                                  <option value="-">-</option>
                                </select>
                              </div>

                              {/* Right: numeric input (absolute value) */}
                              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                <input
                                  type="number"
                                  step={24}
                                  min={0}
                                  value={ds0Input}
                                  onChange={(e) => setDs0Input(e.target.value)}
                                  placeholder="0"
                                  style={{ width: 100, padding: '6px 8px', borderRadius: 6, border: `1px solid ${C.border}`, fontSize: 13 }}
                                />
                              </div>

                              {/* Forecast and Reset */}
                              <div style={{ display: 'flex', gap: 8, marginLeft: 'auto', alignItems: 'center' }}>
                                <button
                                  onClick={() => {
                                    const raw = Number(ds0Input) || 0;
                                    const nearest = Math.round(raw / 24) * 24;
                                    let signed = presetSign === '+' ? nearest : -nearest;
                                    if (presetSign === '+' && nearest > maxAdd) signed = maxAdd;
                                    if (presetSign === '-' && Math.abs(signed) > maxRemove) signed = -maxRemove;
                                    setDs0Delta(signed);
                                    setLastForecast(signed);
                                    setDs0Input(String(Math.abs(signed)));
                                    setVisibleTrendMetrics((previous) => ({ ...previous, projIngress: true, projEgress: true, projUtil: true }));
                                  }}
                                  style={{ padding: '8px 12px', borderRadius: 8, background: C.teal, color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: 13 }}
                                >
                                  Forecast
                                </button>
                                <button
                                  onClick={() => { setDs0Delta(0); setLastForecast(null); setDs0Input('0'); }}
                                  style={{ padding: '6px 10px', borderRadius: 8, border: `1px solid ${C.border}`, background: '#fff', cursor: 'pointer', fontSize: 12 }}
                                >
                                  Reset
                                </button>
                                <div style={{ fontSize: 12, fontWeight: 800, minWidth: 80 }}>{ds0Delta >= 0 ? `+${ds0Delta.toLocaleString()}` : `${ds0Delta.toLocaleString()}`} DS0</div>
                              </div>
                            </div>
                          </div>

                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 11, color: C.navy, fontWeight: 600, cursor: 'pointer' }}>
                            <input type="checkbox" checked={excludeWeekends} onChange={(e) => setExcludeWeekends(e.target.checked)} />
                            Eliminate Saturdays and Sundays
                          </label>
                          {renderTrendMetricTabs()}
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: C.navy }}>
                              Daily Utilization ({chartData.length} day{chartData.length === 1 ? '' : 's'})
                            </div>
                            {renderChartModeToggle()}
                          </div>
                          {trendChartMode === 'table' ? (
                            renderTrendTable(chartDataWithProj, ds0Delta !== 0)
                          ) : (
                          <ResponsiveContainer width="100%" height={220}>
                            <LineChart data={chartDataWithProj} margin={{ left: 0, right: 16 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#F0F4F8" />
                              <XAxis dataKey="date" tick={{ fontSize: 9 }} interval={Math.floor(chartData.length / 10)} />
                              <YAxis yAxisId="util" tick={{ fontSize: 9 }} domain={[0, 100]} width={38} tickFormatter={(v: number) => `${v}%`} />
                              <YAxis yAxisId="mou" orientation="right" tick={{ fontSize: 9 }} width={42} tickFormatter={(v: number) => Math.round(v).toLocaleString()} />
                              <Tooltip content={<TrendTooltip />} />
                              {isTrendMetricVisible('ingressUtil') && <Line yAxisId="util" type="monotone" dataKey="ingressUtil" name="Ingress Util%" stroke={C.green} strokeWidth={1.8} dot={false} connectNulls />}
                              {isTrendMetricVisible('egressUtil') && <Line yAxisId="util" type="monotone" dataKey="egressUtil" name="Egress Util%" stroke={C.sky} strokeWidth={1.8} dot={false} connectNulls />}
                              {isTrendMetricVisible('util') && <Line yAxisId="util" type="monotone" dataKey="util" name="Util%" stroke={C.red} strokeWidth={2} dot={false} connectNulls />}
                              {isTrendMetricVisible('goalUtil') && <ReferenceLine yAxisId="util" y={goalUtil * 100} stroke="#FF9500" strokeDasharray="5 3" strokeWidth={2} label={{ value: 'Goal Util', position: 'insideTopRight', fill: '#FF9500', fontSize: 10, fontWeight: 700, offset: 4 }} />}
                              {ds0Delta !== 0 && (
                                <>
                                  {isTrendMetricVisible('projIngress') && <Line yAxisId="util" type="monotone" dataKey="projIngress" name="Projected Ingress%" stroke={C.green} strokeWidth={1.5} dot={false} connectNulls strokeDasharray="5 3" opacity={0.6} />}
                                  {isTrendMetricVisible('projEgress') && <Line yAxisId="util" type="monotone" dataKey="projEgress" name="Projected Egress%" stroke={C.sky} strokeWidth={1.5} dot={false} connectNulls strokeDasharray="5 3" opacity={0.6} />}
                                  {isTrendMetricVisible('projUtil') && <Line yAxisId="util" type="monotone" dataKey="projUtil" name="Projected Util%" stroke={C.red} strokeWidth={1.5} dot={false} connectNulls strokeDasharray="5 3" opacity={0.6} />}
                                </>
                              )}
                              {isTrendMetricVisible('ingressMou') && <Line yAxisId="mou" type="monotone" dataKey="ingressMou" name="Ingress MOU" stroke={C.green} strokeWidth={1.5} dot={false} connectNulls strokeDasharray="5 3" opacity={0.8} />}
                              {isTrendMetricVisible('egressMou') && <Line yAxisId="mou" type="monotone" dataKey="egressMou" name="Egress MOU" stroke={C.sky} strokeWidth={1.5} dot={false} connectNulls strokeDasharray="5 3" opacity={0.8} />}
                              {isTrendMetricVisible('overflow') && <Line yAxisId="mou" type="monotone" dataKey="overflow" name="Overflow" stroke={C.navy} strokeWidth={1.2} dot={false} connectNulls strokeDasharray="2 2" />}
                              {isTrendMetricVisible('deflections') && <Line yAxisId="mou" type="monotone" dataKey="deflections" name="Deflections" stroke={C.amber} strokeWidth={1.2} dot={false} connectNulls strokeDasharray="6 3" />}
                              <Legend content={LegendContent} />
                            </LineChart>
                          </ResponsiveContainer>
                          )}
                          {trendMetricTab === 'default' && renderTrendMetricControls(ds0Delta !== 0)}
                        </div>
                      );
                    })()}

                    {trendModal.context?.mode !== 'disconnect' && trendModal.data?.series?.dates?.length > 0 && (() => {
                      const series = trendModal.data.series;
                      const activeDs0 = trendModal.context?.activeDs0 ?? trendModal.data?.active_ds0;
                      const installedDs0 = trendModal.context?.installedDs0;
                      // context.dre is the ZCLLI-level DRE (matches AI Insights); data.dre is per-TGCLLI and can be 0
                      const dreVal = trendModal.context?.dre ?? trendModal.data?.dre;
                      const chartData = series.dates
                        .map((d: string, i: number) => ({
                          rawDate: d,
                          date: d.slice(5),
                          util: series.util?.[i] != null ? Number(series.util[i].toFixed(1)) : null,
                          ingressUtil: series.ingress_util_pct?.[i] != null ? Number(series.ingress_util_pct[i].toFixed(1)) : null,
                          egressUtil: series.egress_util_pct?.[i] != null ? Number(series.egress_util_pct[i].toFixed(1)) : null,
                          goalUtil: series.goal_util_pct?.[i] != null ? Number(series.goal_util_pct[i].toFixed(1)) : null,
                          mou: series.mou?.[i] != null ? Math.round(series.mou[i] / 1000) : null,
                          ingressMou: series.ingress_mou?.[i] != null ? series.ingress_mou[i] : null,
                          egressMou: series.egress_mou?.[i] != null ? series.egress_mou[i] : null,
                          overflow: series.overflow?.[i] != null ? Math.round(series.overflow[i]) : null,
                          deflections: series.deflections?.[i] != null ? Math.round(series.deflections[i]) : null,
                        }))
                        .filter((row: any) => {
                          if (!excludeWeekends) return true;
                          const day = new Date(`${row.rawDate}T00:00:00`).getDay();
                          return day !== 0 && day !== 6;
                        })
                        .reverse();
                      const latestPoint = [...chartData].reverse().find((p: any) =>
                        p.util != null || p.ingressUtil != null || p.egressUtil != null || p.goalUtil != null || p.mou != null || p.overflow != null,
                      );
                      // compute projection series based on ds0Delta and activeDs0
                      const active = asNum(activeDs0 || 0);
                      const stepBase = computeStepBase(active);
                      const presets = computePresets(active);
                      const maxRemove = Math.max(0, Math.floor((active - 24) / 24) * 24);
                      const maxAdd = Math.max(24, Math.ceil(active / 24) * 24);
                      const factor = active > 0 ? scaleFactorForDelta(active, ds0Delta) : 1;
                      
                      // DEBUG LOGGING
                      console.log('🔍 PROJ CALC:', {
                        activeDs0: active,
                        ds0Delta: ds0Delta,
                        factor: factor,
                        denominator: active + ds0Delta,
                        sampleUtil: chartData[0]?.util,
                        willProject: ds0Delta !== 0
                      });
                      
                      const chartDataWithProj = chartData.map((r: any) => {
                        const pUtil = r.util != null ? Number((r.util * factor).toFixed(1)) : null;
                        if (r.util && Math.random() < 0.1) { // log 10% of entries
                          console.log('  Sample row:', { util: r.util, projUtil: pUtil, factor: factor });
                        }
                        return {
                          ...r,
                          projUtil: pUtil,
                          projIngress: r.ingressUtil != null ? Number((r.ingressUtil * factor).toFixed(1)) : null,
                          projEgress: r.egressUtil != null ? Number((r.egressUtil * factor).toFixed(1)) : null,
                        };
                      });

                      return (
                        <div style={{ marginBottom: 16 }}>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                            {(trendModal.context?.mode as string) !== 'disconnect' && (
                              <div style={{ background: '#EBF5FB', color: C.navy, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 700 }}>
                                Installed DS0s: {installedDs0 != null ? Math.round(asNum(installedDs0)).toLocaleString() : '-'}
                              </div>
                            )}
                            <div style={{ background: '#EBF5FB', color: C.navy, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 700 }}>
                              Active DS0s: {activeDs0 != null ? Math.round(asNum(activeDs0)).toLocaleString() : '-'}
                            </div>
                            {(trendModal.context?.mode as string) !== 'disconnect' && (
                              <div style={{ background: '#FFF8D9', color: '#8A6500', borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 700 }}>
                                OOS: {Math.max(0, asNum(installedDs0) - asNum(activeDs0)).toLocaleString()}
                              </div>
                            )}
                            {(trendModal.context?.mode as string) !== 'disconnect' && (
                              <div style={{ background: '#C72C48', color: '#FFFFFF', borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 800 }}>
                                Blocking points: {trendModal.context?.blockingPoints != null ? Math.round(asNum(trendModal.context.blockingPoints)).toLocaleString() : '-'}
                              </div>
                            )}
                            <div style={{ background: '#EBF5FB', color: C.navy, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 700 }}>
                              DRE: {dreVal != null ? Math.round(asNum(dreVal)).toLocaleString() : '-'}
                            </div>
                            {(trendModal.context?.mode as string) !== 'disconnect' && (
                              <div style={{ background: '#E8F5E9', color: '#00A651', borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 700 }}>
                                Planned Cost per T1: ${trendModal.context?.plannedCostPerT1 != null ? Math.round(asNum(trendModal.context.plannedCostPerT1)).toLocaleString() : '0'}
                              </div>
                            )}
                            {(trendModal.context?.mode as string) === 'disconnect' && (
                              <div style={{ background: '#E8F5E9', color: C.green, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 700 }}>
                                Needed Dis.: {Math.round(asNum(trendModal.context?.neededDisco)).toLocaleString()} DS0
                              </div>
                            )}
                            {trendModal.context?.firstTgclli && (
                              <div style={{ background: '#EEF2F7', color: C.navy, borderRadius: 7, padding: '5px 10px', fontSize: 11, fontWeight: 700 }}>
                                First TGCLLI: {trendModal.context.firstTgclli}
                              </div>
                            )}
                          </div>

                          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: C.navy }}>Adjust DS0s (multiples of 24)</div>
                            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                              {/* Left: sign selector */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <select
                                  value={presetSign}
                                  onChange={(e) => setPresetSign(e.target.value)}
                                  style={{ padding: '6px 8px', borderRadius: 6, border: `1px solid ${C.border}`, background: '#fff', fontSize: 13 }}
                                >
                                  <option value="+">+</option>
                                  <option value="-">-</option>
                                </select>
                                <div style={{ fontSize: 12, color: C.muted }}>Choose sign</div>
                              </div>

                              {/* Right: numeric input (absolute value) */}
                              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                <input
                                  type="number"
                                  step={24}
                                  min={0}
                                  value={ds0Input}
                                  onChange={(e) => setDs0Input(e.target.value)}
                                  placeholder="0"
                                  style={{ width: 120, padding: '6px 8px', borderRadius: 6, border: `1px solid ${C.border}`, fontSize: 13 }}
                                />
                                <div style={{ fontSize: 12, color: C.muted }}>DS0 (multiples of 24)</div>
                              </div>

                              {/* Forecast and Reset */}
                              <div style={{ display: 'flex', gap: 8, marginLeft: 'auto', alignItems: 'center' }}>
                                <button
                                  onClick={() => {
                                    // read user input, round to nearest 24, apply sign, clamp to available range
                                    const raw = Number(ds0Input) || 0;
                                    const nearest = Math.round(raw / 24) * 24;
                                    let signed = presetSign === '+' ? nearest : -nearest;
                                    if (presetSign === '+' && nearest > maxAdd) signed = maxAdd;
                                    if (presetSign === '-' && Math.abs(signed) > maxRemove) signed = -maxRemove;
                                    setDs0Delta(signed);
                                    setLastForecast(signed);
                                    // reflect canonical absolute value
                                    setDs0Input(String(Math.abs(signed)));
                                    setVisibleTrendMetrics((previous) => ({ ...previous, projIngress: true, projEgress: true, projUtil: true }));
                                  }}
                                  style={{ padding: '8px 12px', borderRadius: 8, background: C.teal, color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 800 }}
                                >
                                  Forecast
                                </button>
                                <button
                                  onClick={() => { setDs0Delta(0); setLastForecast(null); setDs0Input('0'); }}
                                  style={{ padding: '6px 10px', borderRadius: 8, border: `1px solid ${C.border}`, background: '#fff', cursor: 'pointer', fontSize: 12 }}
                                >
                                  Reset
                                </button>
                                <div style={{ fontSize: 12, fontWeight: 800 }}>{ds0Delta >= 0 ? `+${ds0Delta.toLocaleString()}` : `${ds0Delta.toLocaleString()}`} DS0</div>
                              </div>
                            </div>

                            {/* Forecast button moved to AI insight chip area; removed duplicate here */}
                          </div>

                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 11, color: C.navy, fontWeight: 600, cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={excludeWeekends}
                              onChange={(e) => setExcludeWeekends(e.target.checked)}
                            />
                            Eliminate saturdays and sundays
                          </label>
                          {renderTrendMetricTabs()}
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: C.navy }}>
                              Utilization Percent and Volume Metrics (last {chartData.length} days)
                            </div>
                            {renderChartModeToggle()}
                          </div>
                          {trendChartMode === 'table' ? (
                            renderTrendTable(chartDataWithProj, ds0Delta !== 0)
                          ) : (
                          <ResponsiveContainer width="100%" height={220}>
                            <LineChart data={chartDataWithProj} margin={{ left: 0, right: 16 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#F0F4F8" />
                              <XAxis dataKey="date" tick={{ fontSize: 9 }} interval={Math.floor(chartData.length / 10)} />
                              <YAxis yAxisId="util" tick={{ fontSize: 9 }} domain={[0, 100]} width={38} tickFormatter={(v: number) => `${v}%`} />
                              <YAxis yAxisId="mou" orientation="right" tick={{ fontSize: 9 }} width={42} tickFormatter={(v: number) => Math.round(v).toLocaleString()} />
                              <Tooltip content={<TrendTooltip />} />
                              {isTrendMetricVisible('ingressUtil') && <Line yAxisId="util" type="monotone" dataKey="ingressUtil" name="Ingress Util%" stroke={C.green} strokeWidth={1.8} dot={false} connectNulls />}
                              {isTrendMetricVisible('egressUtil') && <Line yAxisId="util" type="monotone" dataKey="egressUtil" name="Egress Util%" stroke={C.sky} strokeWidth={1.8} dot={false} connectNulls />}
                              {isTrendMetricVisible('goalUtil') && <Line yAxisId="util" type="monotone" dataKey="goalUtil" name="Goal Util%" stroke={C.amber} strokeWidth={1.8} dot={false} connectNulls strokeDasharray="4 2" />}
                              {isTrendMetricVisible('util') && <Line yAxisId="util" type="monotone" dataKey="util" name="Util%" stroke={C.red} strokeWidth={2} dot={false} connectNulls />}
                              {isTrendMetricVisible('ingressMou') && <Line yAxisId="mou" type="monotone" dataKey="ingressMou" name="Ingress MOU" stroke={C.green} strokeWidth={1.5} dot={false} connectNulls strokeDasharray="5 3" opacity={0.8} />}
                              {isTrendMetricVisible('egressMou') && <Line yAxisId="mou" type="monotone" dataKey="egressMou" name="Egress MOU" stroke={C.sky} strokeWidth={1.5} dot={false} connectNulls strokeDasharray="5 3" opacity={0.8} />}
                              {isTrendMetricVisible('overflow') && <Line yAxisId="mou" type="monotone" dataKey="overflow" name="Overflow" stroke={C.navy} strokeWidth={1.2} dot={false} connectNulls strokeDasharray="2 2" />}
                              {isTrendMetricVisible('deflections') && <Line yAxisId="mou" type="monotone" dataKey="deflections" name="Deflections" stroke={C.amber} strokeWidth={1.2} dot={false} connectNulls strokeDasharray="6 3" />}
                              {/* projected dotted lines */}
                              {ds0Delta !== 0 && isTrendMetricVisible('projIngress') && <Line yAxisId="util" type="monotone" dataKey="projIngress" name="Projected Ingress%" stroke={C.green} strokeWidth={1.2} dot={false} strokeDasharray="6 4" opacity={0.85} />}
                              {ds0Delta !== 0 && isTrendMetricVisible('projEgress') && <Line yAxisId="util" type="monotone" dataKey="projEgress" name="Projected Egress%" stroke={C.sky} strokeWidth={1.2} dot={false} strokeDasharray="6 4" opacity={0.85} />}
                              {ds0Delta !== 0 && isTrendMetricVisible('projUtil') && <Line yAxisId="util" type="monotone" dataKey="projUtil" name="Projected Util%" stroke="#C41E3A" strokeWidth={2.2} dot={false} strokeDasharray="4 3" opacity={1} />}
                              <Legend content={LegendContent} />
                            </LineChart>
                          </ResponsiveContainer>
                          )}
                          {trendMetricTab === 'default' && renderTrendMetricControls(ds0Delta !== 0)}
                        </div>
                      );
                    })()}
                  </>
                )}

                {!trendLoading && !trendModal.data && (
                  <div style={{ textAlign: 'center', padding: 40, color: C.muted }}>No trend data available for {trendModal.context?.mode === 'disconnect' ? 'disconnect' : 'blocking'} trends on this trunk group.</div>
                )}
              </div>
            </div>
          </div>
        )}

        <footer
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: `1px solid ${C.border}`,
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 10,
            color: C.muted,
          }}
        >
          <span>Lumen Voice Planning and Implementation Dashboard - Internal Use Only</span>
          <span>Live backend data via FastAPI</span>
        </footer>

        {cardsLoading && view === 'planner' && trendModal === null && showAiInsights === false && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(255, 255, 255, 0.6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <style>{`
                .cls-1, .cls-2, .cls-3 {
                  stroke-width: 0px;
                }
                
                .cls-1 {
                  fill: #f15a24;
                  animation: cls1 4s ease infinite both;
                }
                
                @keyframes cls1 {
                  0% { fill: #f15a24; }
                  34% { fill: #ed1c24; }
                  66% { fill: #f7931e; }
                  100% { fill: #f15a24; }
                }
                
                .cls-2 {
                  fill: #f7931e;
                  animation: cls2 4s ease infinite both;
                }
                
                @keyframes cls2 {
                  0% { fill: #f7931e; }
                  34% { fill: #f15a24; }
                  66% { fill: #ed1c24; }
                  100% { fill: #f7931e; }
                }
                
                .cls-3 {
                  fill: #ed1c24;
                  animation: cls3 4s ease infinite both;
                }
                
                @keyframes cls3 {
                  0% { fill: #ed1c24; }
                  34% { fill: #f7931e; }
                  66% { fill: #f15a24; }
                  100% { fill: #ed1c24; }
                }
                
                #triangle {
                  height: 160px;
                  width: 160px;
                }
              `}</style>
              
              <div id="triangle">
                <svg id="Layer_1" data-name="Layer 1" version="1.1" viewBox="0 0 2000 2000">
                  <polygon
                    className="cls-1"
                    points="928 781 1021 951 784.5 1371.97 1618 1371.97 1530.32 1544 509 1539 928 781"
                  ></polygon>
                  <polygon
                    className="cls-3"
                    points="1618 1371.97 784.5 1371.97 874.93 1211 1346 1211 923.1 456 1110.06 456 1618 1371.97"
                  ></polygon>
                  <g id="Layer_2" data-name="Layer 2">
                    <polygon
                      className="cls-2"
                      points="418 1372.74 509 1539 928 781 1162.32 1211 1346 1211 923.1 456 418 1372.74"
                    ></polygon>
                  </g>
                </svg>
              </div>
              
              <div style={{ marginTop: -8, marginLeft: 40, color: '#333', fontWeight: 800, fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0 }}>
                <span style={{ width: 80, textAlign: 'right' }}>Loading</span>
                <span style={{ width: 60, textAlign: 'left', fontFamily: 'monospace' }}>
                  {(() => {
                    const cycleCount = (loadingDotsCount % 3) + 1;
                    return '.'.repeat(cycleCount);
                  })()}
                </span>
              </div>
            </div>
          </div>
        )}

        {execLoading && view === 'executive' && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(255, 255, 255, 0.6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <style>{`
                .cls-1, .cls-2, .cls-3 {
                  stroke-width: 0px;
                }
                
                .cls-1 {
                  fill: #f15a24;
                  animation: cls1 4s ease infinite both;
                }
                
                @keyframes cls1 {
                  0% { fill: #f15a24; }
                  34% { fill: #ed1c24; }
                  66% { fill: #f7931e; }
                  100% { fill: #f15a24; }
                }
                
                .cls-2 {
                  fill: #f7931e;
                  animation: cls2 4s ease infinite both;
                }
                
                @keyframes cls2 {
                  0% { fill: #f7931e; }
                  34% { fill: #f15a24; }
                  66% { fill: #ed1c24; }
                  100% { fill: #f7931e; }
                }
                
                .cls-3 {
                  fill: #ed1c24;
                  animation: cls3 4s ease infinite both;
                }
                
                @keyframes cls3 {
                  0% { fill: #ed1c24; }
                  34% { fill: #f7931e; }
                  66% { fill: #f15a24; }
                  100% { fill: #ed1c24; }
                }
                
                #triangle-exec {
                  height: 160px;
                  width: 160px;
                }
              `}</style>
              
              <div id="triangle-exec">
                <svg id="Layer_1" data-name="Layer 1" version="1.1" viewBox="0 0 2000 2000">
                  <polygon
                    className="cls-1"
                    points="928 781 1021 951 784.5 1371.97 1618 1371.97 1530.32 1544 509 1539 928 781"
                  ></polygon>
                  <polygon
                    className="cls-3"
                    points="1618 1371.97 784.5 1371.97 874.93 1211 1346 1211 923.1 456 1110.06 456 1618 1371.97"
                  ></polygon>
                  <g id="Layer_2" data-name="Layer 2">
                    <polygon
                      className="cls-2"
                      points="418 1372.74 509 1539 928 781 1162.32 1211 1346 1211 923.1 456 418 1372.74"
                    ></polygon>
                  </g>
                </svg>
              </div>
              
              <div style={{ marginTop: -8, marginLeft: 40, color: '#333', fontWeight: 800, fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0 }}>
                <span style={{ width: 80, textAlign: 'right' }}>Loading</span>
                <span style={{ width: 60, textAlign: 'left', fontFamily: 'monospace' }}>
                  {(() => {
                    const cycleCount = (loadingDotsCount % 3) + 1;
                    return '.'.repeat(cycleCount);
                  })()}
                </span>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
