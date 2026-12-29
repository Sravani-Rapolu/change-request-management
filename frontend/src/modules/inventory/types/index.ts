export type DemarcPrediction = {
  id: string;
  fileName: string;
  status: "processing" | "complete" | "error";
  detections?: Array<{ label: string; confidence: number }>;
  raw?: unknown;
};

export type InventoryDetection = {
  id: string;
  fileName: string;
  status: "processing" | "complete" | "error";
  devices?: Array<{ label: string; confidence: number }>;
  raw?: unknown;
};

export type InventoryListItem = {
  id: string;
  fileName?: string;
  createdOn?: string;
  status?: string;
};

// Ported from the Angular app's master_dropdown-driven upload form.
export type MasterDropdownOption = "Lumen Site" | "TPC Location" | "Tier 5 Site";

export type InventoryUploadFields = {
  netbuild_id: string;
  work_location: string;
  frab: string;
  power_capacity: string;
  power_consumption: string;
  additional_comment?: string;
  master_dropdown: MasterDropdownOption | "";
  // Lumen Site only
  fuse_panel_type_lumen?: string;
  fuse_breaker_type_lumen?: string;
  load_on_bdcbb_bdfb?: string;
  // TPC Location / Tier 5 Site
  plant_type?: string;
  ip_enabled?: "" | "Yes" | "No";
  fuse_panel_type_tpc_tier5?: string;
  fuse_breaker_type_tpc_tier5?: string;
  // Required only for TPC Location / Tier 5 Site
  n_plus_1_redundancy?: "" | "Yes" | "No";
};

export type InventoryImage = {
  id: string;
  file_name?: string;
  upload_timestamp?: string;
  user_name?: string;
  netbuild_id?: string;
  work_location?: string;
  frab?: string;
  power_capacity?: string;
  power_consumption?: string;
  master_dropdown?: string;
  additional_comment?: string;
  // Site-specific fields echoed back by /list-input-data, same as the Angular catalog.
  fuse_panel_type_lumen?: string;
  fuse_breaker_type_lumen?: string;
  load_on_bdcbb_bdfb?: string;
  plant_type?: string;
  ip_enabled?: string;
  fuse_panel_type_tpc_tier5?: string;
  fuse_breaker_type_tpc_tier5?: string;
  n_plus_1_redundancy?: string;
  user_email?: string;
  width?: number;
  height?: number;
  filesize?: number;
  mimetype?: string;
  previewUrl?: string;
  jpegUrl?: string;
  image_url?: string;
  [key: string]: unknown;
};

// Raw response from the /output-data endpoint — ported from the Angular app's
// InventoryService.getVisualOutputDetails().
export type InventorySlot = {
  type?: string;
  count?: number;
  ports_count?: number;
  ports?: string[];
  slot_number?: string | number;
  slot_name?: string;
  card_name?: string;
  [key: string]: unknown;
};

export type InventoryPortCategories = {
  AC?: Array<string | number>;
  CP?: Array<string | number>;
  Not_AC?: Array<string | number>;
  Power?: Array<string | number>;
  AC_notes?: Record<string, string>;
  [key: string]: unknown;
};

export type InventoryProcessedDevice = {
  device_process_result_id?: string;
  device_input_id: string;
  device_name: string;
  summary?: {
    total_count_of_ports_in_device?: number;
    total_count_of_ports_in_traffic_bearing_slots?: number;
    total_count_of_ports_in_management_slots?: number;
    total_count_of_ports_in_power_slots?: number;
    traffic_bearing_ports?: string[];
    slots?: Record<string, InventorySlot>;
    used_slots?: Record<string, InventorySlot> | InventorySlot[];
    un_used_slots?: InventorySlot[];
    is_partial_device?: boolean;
    partial_device_reason?: string;
    [key: string]: unknown;
  };
  port_legend?: Record<string, string>;
  port_categories?: InventoryPortCategories;
  timing?: { master_model_2_ms?: number; secondary_model_ms?: number; [key: string]: unknown };
  [key: string]: unknown;
};

export type InventoryOutputDetails = {
  detection_method?: string;
  secondary_model_type_used?: string;
  result_timestamp?: string;
  master_model_endpoint?: string;
  master_model_latency_ms?: number;
  submodel_endpoint?: string;
  submodel_latency_ms?: number;
  detected_device_name?: string;
  total_latency_ms?: number;
  processed_devices?: InventoryProcessedDevice[];
  filtered_result?: {
    image?: { file_name?: string; width?: number; height?: number };
    annotations?: Array<Record<string, unknown>>;
    summary?: Record<string, unknown>;
  };
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
};



