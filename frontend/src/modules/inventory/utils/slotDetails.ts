import type { InventorySlot } from "@/modules/inventory/types";

// Ported from the Angular app's preview-modal.component.ts buildCombinedSlots()/getSlotNameHeader().

export type CombinedSlot = {
  slotNumber: string;
  slotName: string;
  status: "Used" | "Unused";
  portCount: string;
  ports: string;
};

function getFlexibleFieldValue(record: unknown, aliases: string[]): unknown {
  if (!record || typeof record !== "object") return null;
  const rec = record as Record<string, unknown>;
  for (const alias of aliases) {
    if (rec[alias] !== undefined && rec[alias] !== null) return rec[alias];
  }
  const normalize = (key: string) => key.toLowerCase().replace(/[\s_]+/g, "");
  const aliasLookup = new Set(aliases.map(normalize));
  for (const key of Object.keys(rec)) {
    if (aliasLookup.has(normalize(key)) && rec[key] !== undefined && rec[key] !== null) {
      return rec[key];
    }
  }
  return null;
}

function toSlotRecords(source: unknown): InventorySlot[] {
  if (!source) return [];
  if (Array.isArray(source)) return source as InventorySlot[];
  if (typeof source === "object") return Object.values(source as Record<string, InventorySlot>);
  return [];
}

function sortCombinedSlots(a: CombinedSlot, b: CombinedSlot): number {
  const aNum = Number(a.slotNumber);
  const bNum = Number(b.slotNumber);
  if (!Number.isNaN(aNum) && !Number.isNaN(bNum)) return aNum - bNum;
  return a.slotNumber.localeCompare(b.slotNumber, undefined, { numeric: true, sensitivity: "base" });
}

export function buildCombinedSlots(
  usedSlots: Record<string, InventorySlot> | InventorySlot[] | undefined,
  unUsedSlots: InventorySlot[] | undefined
): CombinedSlot[] {
  const combined: CombinedSlot[] = [];

  for (const slot of toSlotRecords(usedSlots)) {
    const slotNumber = getFlexibleFieldValue(slot, ["slot_number", "slot number"]);
    const slotName = getFlexibleFieldValue(slot, ["slot_name", "slot name", "card_name", "card name"]);
    const portsArray = Array.isArray(slot?.ports) ? slot.ports : [];
    const portCount = getFlexibleFieldValue(slot, ["port_count", "ports_count"]);
    combined.push({
      slotNumber: slotNumber !== null && String(slotNumber).trim() !== "" ? String(slotNumber) : "-",
      slotName: slotName !== null && String(slotName).trim() !== "" ? String(slotName) : "-",
      status: "Used",
      portCount: portCount !== null && String(portCount).trim() !== "" ? String(portCount) : "-",
      ports: portsArray.length > 0 ? portsArray.join(", ") : "-",
    });
  }

  for (const slot of toSlotRecords(unUsedSlots)) {
    const slotNumber = getFlexibleFieldValue(slot, ["slot_number", "slot number"]);
    const slotName = getFlexibleFieldValue(slot, ["slot_name", "slot name", "card_name", "card name"]);
    combined.push({
      slotNumber: slotNumber !== null && String(slotNumber).trim() !== "" ? String(slotNumber) : "-",
      slotName: slotName !== null && String(slotName).trim() !== "" ? String(slotName) : "-",
      status: "Unused",
      portCount: "-",
      ports: "-",
    });
  }

  return combined.sort(sortCombinedSlots);
}

export function getSlotNameHeader(
  usedSlots: Record<string, InventorySlot> | InventorySlot[] | undefined,
  unUsedSlots: InventorySlot[] | undefined
): string {
  const records = toSlotRecords(usedSlots).length ? toSlotRecords(usedSlots) : toSlotRecords(unUsedSlots);
  const first = records[0];
  if (!first || typeof first !== "object") return "Slot Name";
  const keys = Object.keys(first).map((k) => k.toLowerCase().replace(/[\s_]+/g, ""));
  return keys.includes("cardname") ? "Card Name" : "Slot Name";
}
