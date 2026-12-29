import { NextRequest, NextResponse } from "next/server";
import { getApiBaseUrl, getServiceToken } from "@/modules/inventory/api/token";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Proxies the annotated (bounding-box) image for the AI Detection view — ported from
// the Angular app's InventoryService.getVisualize().
export async function GET(request: NextRequest) {
  const imageId = request.nextUrl.searchParams.get("image_id");
  if (!imageId) {
    return NextResponse.json({ error: "Missing image_id" }, { status: 400 });
  }

  try {
    const token = await getServiceToken("inventory");
    const response = await fetch(
      `${getApiBaseUrl("inventory")}/visualize?image_id=${encodeURIComponent(imageId)}&save_image=false`,
      {
        headers: { Authorization: `Bearer ${token}`, Accept: "image/png" },
        cache: "no-store",
      }
    );

    if (!response.ok) {
      return NextResponse.json({ error: "Failed to fetch visualized image" }, { status: response.status });
    }

    const buffer = await response.arrayBuffer();
    return new NextResponse(buffer, {
      headers: { "Content-Type": response.headers.get("Content-Type") ?? "image/png" },
    });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
