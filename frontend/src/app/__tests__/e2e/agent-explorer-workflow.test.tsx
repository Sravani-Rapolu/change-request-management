/**
 * E2E Workflow: Agent Explorer Page
 *
 * Covers the full agent explorer workflow:
 *  1. Page renders heading and description
 *  2. Both tab buttons are visible
 *  3. Manifest tab is selected by default → AgentManifestExplorer shown
 *  4. Clicking Layer Inspector tab → LayerInspector shown, Manifest hidden
 *  5. Clicking back to Manifest → Manifest shown, LayerInspector hidden
 *  6. Tab descriptions are accessible
 *  7. Tab toggle is repeatable (multi-cycle)
 */
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import AgentExplorerPage from "@disconnect/pages/agent/page";

jest.mock("@disconnect/components/AgentManifestExplorer", () => () =>
  React.createElement("div", { "data-testid": "agent-manifest-explorer" })
);
jest.mock("@disconnect/components/LayerInspector", () => () =>
  React.createElement("div", { "data-testid": "layer-inspector" })
);

// ── Tests ──────────────────────────────────────────────────────────────────────
describe("Agent Explorer Page – full workflow", () => {
  // ── Step 1: Initial render ────────────────────────────────────────────────
  describe("Step 1 – Initial page render", () => {
    it("renders the Agent Explorer heading", () => {
      render(<AgentExplorerPage />);
      expect(screen.getByText("Agent Explorer")).toBeInTheDocument();
    });

    it("renders the page description", () => {
      render(<AgentExplorerPage />);
      expect(screen.getByText(/Inspect agent capabilities/i)).toBeInTheDocument();
    });

    it("renders the Manifest tab button", () => {
      render(<AgentExplorerPage />);
      expect(screen.getByRole("button", { name: /Manifest/i })).toBeInTheDocument();
    });

    it("renders the Layer Inspector tab button", () => {
      render(<AgentExplorerPage />);
      expect(screen.getByRole("button", { name: /Layer Inspector/i })).toBeInTheDocument();
    });
  });

  // ── Step 2: Default Manifest tab ─────────────────────────────────────────
  describe("Step 2 – Default Manifest tab", () => {
    it("shows AgentManifestExplorer by default", () => {
      render(<AgentExplorerPage />);
      expect(screen.getByTestId("agent-manifest-explorer")).toBeInTheDocument();
    });

    it("does NOT show LayerInspector on initial render", () => {
      render(<AgentExplorerPage />);
      expect(screen.queryByTestId("layer-inspector")).not.toBeInTheDocument();
    });

    it("shows the Manifest tab description text", () => {
      render(<AgentExplorerPage />);
      expect(screen.getByText("Actions, systems, rules, and coverage")).toBeInTheDocument();
    });
  });

  // ── Step 3: Switch to Layer Inspector tab ─────────────────────────────────
  describe("Step 3 – Switch to Layer Inspector tab", () => {
    it("shows LayerInspector when the tab is clicked", () => {
      render(<AgentExplorerPage />);
      fireEvent.click(screen.getByRole("button", { name: /Layer Inspector/i }));
      expect(screen.getByTestId("layer-inspector")).toBeInTheDocument();
    });

    it("hides AgentManifestExplorer when Layer Inspector tab is active", () => {
      render(<AgentExplorerPage />);
      fireEvent.click(screen.getByRole("button", { name: /Layer Inspector/i }));
      expect(screen.queryByTestId("agent-manifest-explorer")).not.toBeInTheDocument();
    });

    it("shows the Layer Inspector tab description text", () => {
      render(<AgentExplorerPage />);
      fireEvent.click(screen.getByRole("button", { name: /Layer Inspector/i }));
      expect(screen.getByText("Pre-flight health check for each layer")).toBeInTheDocument();
    });
  });

  // ── Step 4: Switch back to Manifest tab ───────────────────────────────────
  describe("Step 4 – Switch back to Manifest tab", () => {
    it("shows AgentManifestExplorer again when Manifest tab is re-clicked", () => {
      render(<AgentExplorerPage />);
      fireEvent.click(screen.getByRole("button", { name: /Layer Inspector/i }));
      fireEvent.click(screen.getByRole("button", { name: /Manifest/i }));
      expect(screen.getByTestId("agent-manifest-explorer")).toBeInTheDocument();
    });

    it("hides LayerInspector when switching back to Manifest", () => {
      render(<AgentExplorerPage />);
      fireEvent.click(screen.getByRole("button", { name: /Layer Inspector/i }));
      fireEvent.click(screen.getByRole("button", { name: /Manifest/i }));
      expect(screen.queryByTestId("layer-inspector")).not.toBeInTheDocument();
    });
  });

  // ── Step 5: Multi-cycle tab toggling ─────────────────────────────────────
  describe("Step 5 – Multi-cycle tab toggling", () => {
    it("toggles correctly through multiple cycles", () => {
      render(<AgentExplorerPage />);

      // Cycle 1: manifest → layer
      fireEvent.click(screen.getByRole("button", { name: /Layer Inspector/i }));
      expect(screen.getByTestId("layer-inspector")).toBeInTheDocument();

      // Cycle 1: layer → manifest
      fireEvent.click(screen.getByRole("button", { name: /Manifest/i }));
      expect(screen.getByTestId("agent-manifest-explorer")).toBeInTheDocument();

      // Cycle 2: manifest → layer
      fireEvent.click(screen.getByRole("button", { name: /Layer Inspector/i }));
      expect(screen.getByTestId("layer-inspector")).toBeInTheDocument();
    });
  });
});
