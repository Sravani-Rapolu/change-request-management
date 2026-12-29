import InventoryCatalog from "@/modules/inventory/components/InventoryCatalog";
import InventoryTabs from "@/modules/inventory/components/InventoryTabs";

export default function InventoryCatalogPage() {
  return (
    <div className="h-full min-h-0 flex flex-col">
      <InventoryTabs />
      <div className="min-h-0 flex-1 overflow-auto">
        <InventoryCatalog />
      </div>
    </div>
  );
}
