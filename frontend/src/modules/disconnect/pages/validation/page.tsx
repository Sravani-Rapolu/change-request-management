"use client";

/**
 * The OE Assistant workspace is rendered persistently by the disconnect layout
 * (see `DisconnectLayout`) so it survives tab switches without unmounting the
 * chat. This route only needs to exist so the layout can detect the active
 * path; the actual content lives in `OeAssistantWorkspace`.
 */
export default function ValidationPage() {
  return null;
}
