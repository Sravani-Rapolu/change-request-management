import { NextResponse } from "next/server";
import { getApiBaseUrl, getServiceToken } from "@/modules/inventory/api/token";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const token = await getServiceToken("inventory");
    const response = await fetch(`${getApiBaseUrl("inventory")}/list-input-data`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });

    const data = await response.json().catch(() => []);
    if (!response.ok) {
      return NextResponse.json({ error: data ?? "Failed to list inventory items" }, { status: response.status });
    }
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
