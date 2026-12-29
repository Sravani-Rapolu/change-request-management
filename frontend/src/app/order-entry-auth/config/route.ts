import { getOrderEntryAuthSettings } from "@order-entry/utils/serverAuthConfig";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const settings = getOrderEntryAuthSettings(url.searchParams.get("origin") ?? url.origin);
    return Response.json(settings, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json(
      { error: "Order Entry authentication is not configured for this origin" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
