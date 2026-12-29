import InventoryUpload from "@/modules/inventory/components/InventoryUpload";
import InventoryTabs from "@/modules/inventory/components/InventoryTabs";

export default function InventoryUploadPage() {
  return (
    <div>
      <InventoryTabs />
      <InventoryUpload />
    </div>
  );
}
