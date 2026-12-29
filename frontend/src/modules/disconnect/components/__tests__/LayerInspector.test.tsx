import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

jest.mock("@disconnect/utils/httpClient", () => ({
  authFetch: jest.fn(),
}));

import LayerInspector from "../LayerInspector";
import { authFetch } from "@disconnect/utils/httpClient";

const mockHealthData = {
  timestamp: "2026-01-01T00:00:00Z",
  layers: [
    {
      id: "layer-1",
      name: "API Layer",
      status: "ok" as const,
      items: [{ id: "i1", label: "Health endpoint", status: "ok" as const, detail: "Responding", latencyMs: 50 }],
    },
    {
      id: "layer-2",
      name: "DB Layer",
      status: "error" as const,
      items: [{ id: "i2", label: "Connection", status: "error" as const, detail: "Timed out", latencyMs: 600 }],
    },
  ],
  coverage: { inScope: ["orders"], outOfScope: ["billing"] },
};

describe("LayerInspector", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("runs a health check on mount and renders layer cards", async () => {
    (authFetch as jest.Mock).mockResolvedValue({ json: async () => mockHealthData });
    render(<LayerInspector />);
    expect(await screen.findByText("API Layer")).toBeInTheDocument();
    expect(screen.getByText("DB Layer")).toBeInTheDocument();
  });

  it("auto-expands layers with issues but not healthy layers", async () => {
    (authFetch as jest.Mock).mockResolvedValue({ json: async () => mockHealthData });
    render(<LayerInspector />);
    await screen.findByText("DB Layer");
    expect(screen.getByText("Connection")).toBeInTheDocument();
    expect(screen.queryByText("Health endpoint")).not.toBeInTheDocument();
  });

  it("toggles a layer open/closed when its header is clicked", async () => {
    (authFetch as jest.Mock).mockResolvedValue({ json: async () => mockHealthData });
    render(<LayerInspector />);
    await screen.findByText("API Layer");
    fireEvent.click(screen.getByText("API Layer"));
    expect(screen.getByText("Health endpoint")).toBeInTheDocument();
    fireEvent.click(screen.getByText("API Layer"));
    expect(screen.queryByText("Health endpoint")).not.toBeInTheDocument();
  });

  it("shows the overall 'Degraded' status when a layer has an error", async () => {
    (authFetch as jest.Mock).mockResolvedValue({ json: async () => mockHealthData });
    render(<LayerInspector />);
    expect(await screen.findByText("Degraded")).toBeInTheDocument();
  });

  it("shows 'All Systems Operational' when every layer is ok", async () => {
    (authFetch as jest.Mock).mockResolvedValue({
      json: async () => ({ ...mockHealthData, layers: [mockHealthData.layers[0]] }),
    });
    render(<LayerInspector />);
    expect(await screen.findByText("All Systems Operational")).toBeInTheDocument();
  });

  it("renders coverage in-scope and out-of-scope tags", async () => {
    (authFetch as jest.Mock).mockResolvedValue({ json: async () => mockHealthData });
    render(<LayerInspector />);
    await screen.findByText("Coverage Edges");
    expect(screen.getByText("orders")).toBeInTheDocument();
    expect(screen.getByText("billing")).toBeInTheDocument();
  });

  it("re-runs the health check when the button is clicked", async () => {
    (authFetch as jest.Mock).mockResolvedValue({ json: async () => mockHealthData });
    render(<LayerInspector />);
    await screen.findByText("API Layer");
    fireEvent.click(screen.getByText("Run Health Check"));
    await waitFor(() => expect(authFetch).toHaveBeenCalledTimes(2));
  });

  it("silently leaves data unset when the fetch fails", async () => {
    (authFetch as jest.Mock).mockRejectedValue(new Error("network down"));
    render(<LayerInspector />);
    await waitFor(() => expect(authFetch).toHaveBeenCalled());
    expect(screen.queryByText("Coverage Edges")).not.toBeInTheDocument();
  });
});
