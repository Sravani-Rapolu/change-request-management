// src/modules/inventory/components/KPIIntelligence/types.ts

export type ChatRole =
  | "user"
  | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

/* =========================================================
   Core KPI metrics
   ========================================================= */

export interface KpiMetric {
  f1?: number;
  precision?: number;
  recall?: number;

  tp?: number;
  fp?: number;
  fn?: number;
  gt?: number;

  test_images?: number;

  per_class?: Record<
    string,
    KpiMetric
  >;
}

/* =========================================================
   Device metrics
   ========================================================= */

export interface DeviceRankingItem
  extends KpiMetric {
  device: string;
}

export interface DeviceMetric
  extends KpiMetric {
  per_class?: Record<
    string,
    KpiMetric
  >;
}

/* =========================================================
   Class metrics
   ========================================================= */

export interface ClassRankingItem
  extends KpiMetric {
  class: string;
}

export interface ClassMetric
  extends KpiMetric {}

/* =========================================================
   Dataset metrics
   ========================================================= */

export interface ImageCounts {
  Train?: number;
  Val?: number;
  Test?: number;
}

export interface DeviceDatasetStats {
  image_counts?: ImageCounts;

  num_classes?: number;
  total_annotations?: number;
  total_images?: number;

  train_annotation_counts?: Record<
    string,
    number
  >;
}

export interface ClassImbalanceReport {
  total_classes?: number;
  total_annotations?: number;
  imbalance_ratio?: number;

  min_annotations_threshold?: number;

  class_distribution?: Record<
    string,
    number
  >;

  underrepresented?: Record<
    string,
    number
  >;
}

/* =========================================================
   Root-cause analysis
   ========================================================= */

export interface RootCauseItem {
  findings?: string[];
  summary?: string;

  [key: string]: unknown;
}

/* =========================================================
   Overall analysis
   ========================================================= */

export interface OverallMetrics {
  f1?: number;
  precision?: number;
  recall?: number;
}

/* =========================================================
   Complete dashboard response
   ========================================================= */

export interface DashboardData {
  overall_f1?: number;
  overall_precision?: number;
  overall_recall?: number;

  overall_metrics?: OverallMetrics;

  threshold: number;

  model_registered?: boolean;

  kpi_per_class?: Record<
    string,
    ClassMetric
  >;

  kpi_class_ranking?: ClassRankingItem[];

  kpi_device_ranking?: DeviceRankingItem[];

  kpi_device_metrics?: Record<
    string,
    DeviceMetric
  >;

  poor_performing_classes?: string[];

  poor_performing_devices?: string[];

  dataset_stats?: Record<
    string,
    DeviceDatasetStats
  >;

  class_imbalance_report?: ClassImbalanceReport;

  root_cause_report?: Record<
    string,
    RootCauseItem
  >;

  recommendations?: string[];

  llm_kpi_insight?: string;

  root_cause_llm_insight?: string;

  dataset_llm_insight?: string;

  analysis_report_path?: string;

  /*
   * Allows additional pipeline-state fields
   * without weakening the known fields above.
   */
  [key: string]: unknown;
}

/* =========================================================
   Reusable tab props
   ========================================================= */

export interface DashboardTabProps {
  data: DashboardData;
}

/* =========================================================
   API responses
   ========================================================= */

export interface DashboardApiError {
  detail?: string;
  error?: string;
  message?: string;
}

export interface RefreshDashboardResponse {
  ok: boolean;
  message?: string;
}

export interface OverlayImagesResponse {
  images: string[];
}

export interface DashboardChatForwardedProps {
  model_type: string;
  pipeline_run_id: string | null;
  device: string | null;
}

export interface AgUiRunRequest {
  threadId: string;
  runId: string;
  state: Record<string, unknown>;
  messages: { id: string; role: ChatRole; content: string }[];
  tools: unknown[];
  context: unknown[];
  forwardedProps: DashboardChatForwardedProps;
}

export interface AgUiEvent {
  type: string;
  threadId?: string;
  runId?: string;
  messageId?: string;
  role?: string;
  delta?: string;
  message?: string;
  [key: string]: unknown;
}

/* =========================================================
   Calculated UI row types
   ========================================================= */

export interface DeviceClassPerformanceRow {
  Status: string;
  Class: string;

  F1: number;
  Precision: number;
  Recall: number;

  TP: number;
  FP: number;
  FN: number;
  GT: number;

  "Train Annotations": number;
}

export interface ClassDevicePerformanceRow {
  Device: string;

  F1: number;
  Precision: number;
  Recall: number;

  TP: number;
  FP: number;
  FN: number;
  GT: number;

  "Train Annotations": number;
}

export interface DeviceDatasetRow {
  Device: string;

  Train: number;
  Val: number;
  Test: number;

  Total: number;
  Classes: number;
  Annotations: number;
}

export interface ClassDistributionRow {
  Class: string;
  Count: number;
  Underrepresented: boolean;
}
export interface ComparisonMetric {
  name: string;
  oldValue: number;
  newValue: number;
}

export interface DeviceComparison {
  name: string;
  delta: number;
}

export interface ClassComparison {
  name: string;
  oldValue: number;
  newValue: number;
}

export interface ModelComparisonData {
  oldModel: string;
  newModel: string;

  previousImageUrl?: string;
  currentImageUrl?: string;
  previousImages?: string[];
  currentImages?: string[];

  metrics: ComparisonMetric[];

  improvedDevices: DeviceComparison[];
  regressedDevices: DeviceComparison[];

  classes: ClassComparison[];
}