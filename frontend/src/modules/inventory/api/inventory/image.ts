import { NextRequest, NextResponse } from "next/server";
import { getApiBaseUrl, getServiceToken } from "@/modules/inventory/api/token";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const imageId = request.nextUrl.searchParams.get("image_id");
  if (!imageId) {
    return NextResponse.json({ error: "Missing image_id" }, { status: 400 });
  }

  try {
    const token = await getServiceToken("inventory");
    const response = await fetch(`${getApiBaseUrl("inventory")}/image?image_id=${encodeURIComponent(imageId)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "image/png" },
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json({ error: "Failed to fetch image" }, { status: response.status });
    }

    const buffer = await response.arrayBuffer();
    return new NextResponse(buffer, {
      headers: { "Content-Type": response.headers.get("Content-Type") ?? "image/png" },
    });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
