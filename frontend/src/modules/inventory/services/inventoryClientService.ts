import type { DemarcPrediction, InventoryDetection, InventoryImage, InventoryOutputDetails, InventoryUploadFields } from "@/modules/inventory/types";

const inventoryClientService = {
  predictDemarc: async (file: File, userEmail?: string): Promise<DemarcPrediction> => {
    const API_URL = process.env.NEXT_PUBLIC_INVENTORY_API_URL ?? "https://app-dlheo-dev-eastus2-04.azurewebsites.net";
    const form = new FormData();
    form.set("file", file);
    if (userEmail) form.set("user_email", userEmail);
    const response = await fetch(`${API_URL}/predict-file`, { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error ? String(data.error) : "DEMARC prediction failed");
    return { id: data.id ?? crypto.randomUUID(), fileName: file.name, status: "complete", detections: data.detections, raw: data };
  },

  detectInventoryDevices: async (file: File, fields: InventoryUploadFields, userEmail?: string): Promise<InventoryDetection> => {
    const form = new FormData();
    form.set("file", file);
    // Match the Angular app: every non-empty form field is appended, unknown/empty ones are skipped.
    Object.entries(fields).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") form.append(key, String(value));
    });
    if (userEmail) form.set("user_email", userEmail);
    const API_URL = process.env.NEXT_PUBLIC_INVENTORY_API_URL ?? "https://app-dlheo-dev-eastus2-05.azurewebsites.net/api";
    const response = await fetch(`${API_URL}/detect-devices`, { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error ? String(data.error) : "Inventory detection failed");
    return { id: data.id ?? crypto.randomUUID(), fileName: file.name, status: "complete", devices: data.devices, raw: data };
  },

  listInventory: async (): Promise<InventoryImage[]> => {
    const API_URL = process.env.NEXT_PUBLIC_INVENTORY_API_URL ?? "https://app-dlheo-dev-eastus2-05.azurewebsites.net/api";
    const response = await fetch(`${API_URL}/list-input-data`, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error ? String(data.error) : "Failed to load inventory list");
    return Array.isArray(data) ? data : [];
  },

  getInventoryImageUrl: (imageId: string): string => {
    const API_URL = process.env.NEXT_PUBLIC_INVENTORY_API_URL ?? "https://app-dlheo-dev-eastus2-05.azurewebsites.net/api";
    return `${API_URL}/image?image_id=${encodeURIComponent(imageId)}`;
  },

  getVisualizeImageUrl: (imageId: string): string => {
    const API_URL = process.env.NEXT_PUBLIC_INVENTORY_API_URL ?? "https://app-dlheo-dev-eastus2-05.azurewebsites.net/api";
    return `${API_URL}/visualize?image_id=${encodeURIComponent(imageId)}`;
  },

  getOutputDetails: async (imageId: string): Promise<InventoryOutputDetails> => {
    const API_URL = process.env.NEXT_PUBLIC_INVENTORY_API_URL ?? "https://app-dlheo-dev-eastus2-05.azurewebsites.net/api";
    const response = await fetch(`${API_URL}/output-data?input_item_id=${encodeURIComponent(imageId)}`, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error ? String(data.error) : "Failed to load AI detection details");
    return data as InventoryOutputDetails;
  },
};

export default inventoryClientService;
