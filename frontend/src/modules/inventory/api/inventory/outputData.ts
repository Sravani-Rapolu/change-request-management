import { NextRequest, NextResponse } from "next/server";
import { getApiBaseUrl, getServiceToken } from "@/modules/inventory/api/token";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Proxies the AI detection details JSON — ported from the Angular app's
// InventoryService.getVisualOutputDetails().
export async function GET(request: NextRequest) {
  const inputItemId = request.nextUrl.searchParams.get("input_item_id");
  if (!inputItemId) {
    return NextResponse.json({ error: "Missing input_item_id" }, { status: 400 });
  }

  try {
    const token = await getServiceToken("inventory");
    const response = await fetch(
      `${getApiBaseUrl("inventory")}/output-data?input_item_id=${encodeURIComponent(inputItemId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }
    );

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      return NextResponse.json({ error: data ?? "Failed to fetch output data" }, { status: response.status });
    }
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
