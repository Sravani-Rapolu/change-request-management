import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// ─── Mocks ───────────────────────────────────────────────────────────────────
// Mock next/dynamic to render lazily-loaded components in tests.
// We use React.lazy + Suspense which works with act() in testing-library.
jest.mock("next/dynamic", () => {
  return function dynamic(importFn: () => Promise<{ default: any }>) {
    const LazyComp = React.lazy(importFn);
    return function DynamicMock(props: any) {
      return (
        <React.Suspense fallback={null}>
          <LazyComp {...props} />
        </React.Suspense>
      );
    };
  };
});

jest.mock("@disconnect/components/AgentManifestExplorer", () => ({
  __esModule: true,
  default: () => <div data-testid="agent-manifest-explorer" />,
}));
jest.mock("@disconnect/components/LayerInspector", () => ({
  __esModule: true,
  default: () => <div data-testid="layer-inspector" />,
}));

import AgentExplorerPage from "../page";

// ─── Tests ───────────────────────────────────────────────────────────────────
describe("AgentExplorerPage", () => {
  it("renders the Agent Explorer heading", () => {
    render(<AgentExplorerPage />);
    expect(screen.getByText("Agent Explorer")).toBeInTheDocument();
  });

  it("renders the page description", () => {
    render(<AgentExplorerPage />);
    expect(
      screen.getByText(/Inspect agent capabilities/)
    ).toBeInTheDocument();
  });

  it("renders the Manifest tab button", () => {
    render(<AgentExplorerPage />);
    expect(screen.getByRole("button", { name: /Manifest/i })).toBeInTheDocument();
  });

  it("renders the Layer Inspector tab button", () => {
    render(<AgentExplorerPage />);
    expect(screen.getByRole("button", { name: /Layer Inspector/i })).toBeInTheDocument();
  });

  it("shows AgentManifestExplorer on the Manifest tab (default)", async () => {
    render(<AgentExplorerPage />);
    expect(await screen.findByTestId("agent-manifest-explorer")).toBeInTheDocument();
  });

  it("does not show LayerInspector on initial render (Manifest tab is default)", async () => {
    render(<AgentExplorerPage />);
    await screen.findByTestId("agent-manifest-explorer");
    expect(screen.queryByTestId("layer-inspector")).not.toBeInTheDocument();
  });

  it("shows LayerInspector when Layer Inspector tab is clicked", async () => {
    render(<AgentExplorerPage />);
    fireEvent.click(screen.getByRole("button", { name: /Layer Inspector/i }));
    expect(await screen.findByTestId("layer-inspector")).toBeInTheDocument();
  });

  it("hides AgentManifestExplorer when Layer Inspector tab is clicked", async () => {
    render(<AgentExplorerPage />);
    fireEvent.click(screen.getByRole("button", { name: /Layer Inspector/i }));
    await screen.findByTestId("layer-inspector");
    expect(screen.queryByTestId("agent-manifest-explorer")).not.toBeInTheDocument();
  });

  it("switches back to Manifest tab when clicked again", async () => {
    render(<AgentExplorerPage />);
    fireEvent.click(screen.getByRole("button", { name: /Layer Inspector/i }));
    await screen.findByTestId("layer-inspector");
    fireEvent.click(screen.getByRole("button", { name: /Manifest/i }));
    expect(await screen.findByTestId("agent-manifest-explorer")).toBeInTheDocument();
    expect(screen.queryByTestId("layer-inspector")).not.toBeInTheDocument();
  });

  it("shows the Manifest tab description", () => {
    render(<AgentExplorerPage />);
    expect(
      screen.getByText("Actions, systems, rules, and coverage")
    ).toBeInTheDocument();
  });
});
