export type SourceType = "local" | "azure";
export type ModelType = "master1" | "master2" | "downstream";
export type PipelineStatus = "queued" | "pending" | "running" | "completed" | "failed" | "cancelled" | "unknown";

export interface ImageAnalyzerConfig {
  data_path: string;
  source_type: SourceType;
  model_type: ModelType;
  keep_labels: string[];
  per_device_keep_labels: Record<string, string[]>;
  subscription: string;
}
export interface DatasetScanRequest { path: string; sourceType: SourceType;[key: string]: unknown; }
export interface DatasetScanResponse { success?: boolean; message?: string; models?: string[]; classes?: string[]; devices?: string[]; imageCount?: number; annotationCount?: number;[key: string]: unknown; }
export interface DatasetModelRequest { path: string; sourceType: SourceType;[key: string]: unknown; }
export interface DatasetModel {
  model_type: string;
  display_name: string;
  description: string;
  default: boolean;
}

export interface DatasetModelResponse {
  models: DatasetModel[];
  default_model_type: string;
}
export interface DatasetClassesRequest { path: string; sourceType: SourceType; modelType?: string; keepLabels?: string[]; perDeviceKeepLabels?: Record<string, string[]>;[key: string]: unknown; }
export interface DatasetClassesResponse { classes?: string[]; labels?: string[]; data?: string[]; perDeviceClasses?: Record<string, string[]>;[key: string]: unknown; }
export interface StartPipelineRequest { dataPath: string; sourceType: SourceType; modelType: string; keepLabels: string[]; subscription: string; perDeviceKeepLabels?: Record<string, string[]>;[key: string]: unknown; }
export interface StartPipelineResponse { started?: boolean; success?: boolean; runId?: string; run_id?: string; message?: string;[key: string]: unknown; }
export interface PipelinePhase { id?: string; name?: string; label?: string; status?: PipelineStatus | string; progress?: number; message?: string;[key: string]: unknown; }
export interface Snapshot { runId?: string; run_id?: string; status?: PipelineStatus | string; state?: PipelineStatus | string; progress?: number; progressPercentage?: number; percentage?: number; currentPhase?: string; current_phase?: string; phase?: string; completedPhases?: number; totalPhases?: number; message?: string; error?: string; phases?: PipelinePhase[];[key: string]: unknown; }
export interface ClassMetric { class_name?: string; className?: string; precision?: number; recall?: number; f1_score?: number; f1Score?: number; false_positives?: number; falsePositives?: number; false_negatives?: number; falseNegatives?: number; true_positives?: number; truePositives?: number; }
export interface AnalysisReport { runId?: string; run_id?: string; status?: string; summary?: string; precision?: number; recall?: number; f1_score?: number; f1Score?: number; class_metrics?: ClassMetric[]; classMetrics?: ClassMetric[]; recommendations?: string[];[key: string]: unknown; }
export interface ChatMessage { role: "user" | "assistant"; content: string; }
export interface AskAnalysisRequest { question: string; runId?: string; history?: ChatMessage[];[key: string]: unknown; }
export interface AskAnalysisResponse { answer?: string; response?: string; message?: string;[key: string]: unknown; }
export interface AzureConfigResponse { subscription?: string;[key: string]: unknown; }
