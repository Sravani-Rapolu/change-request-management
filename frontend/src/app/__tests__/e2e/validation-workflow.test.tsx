/**
 * E2E Workflow: Validation Page
 *
 * Covers the full validation workflow:
 *  1. All three sub-panels render (AtomicActionsPanel, ValidationPipeline, ValidationChat)
 *  2. The layout structure is correct (flex-col, flex-1 for chat)
 *  3. Each component is independently accessible
 *  4. ValidationChat is opened with the copilot API flag
 *  5. All three panels co-exist in the same render tree
 */
import React from "react";
import { render, screen } from "@testing-library/react";
import ValidationPage from "@disconnect/pages/validation/page";

jest.mock("@disconnect/components/ValidationChat", () =>
  ({ useCopilotApi, open }: any) =>
    React.createElement("div", {
      "data-testid": "validation-chat",
      "data-copilot": String(useCopilotApi),
      "data-open": String(open),
    })
);

jest.mock("@disconnect/components/ValidationPipeline", () =>
  ({ result }: any) =>
    React.createElement("div", {
      "data-testid": "validation-pipeline",
      "data-steps": result?.steps?.length ?? 0,
    })
);

jest.mock("@disconnect/components/AtomicActionsPanel", () => () =>
  React.createElement("div", { "data-testid": "atomic-actions-panel" })
);

// ── Tests ──────────────────────────────────────────────────────────────────────
describe("Validation Page – full workflow", () => {
  // ── Step 1: All panels render ─────────────────────────────────────────────
  describe("Step 1 – All panels render", () => {
    it("renders the AtomicActionsPanel", () => {
      render(<ValidationPage />);
      expect(screen.getByTestId("atomic-actions-panel")).toBeInTheDocument();
    });

    it("renders the ValidationPipeline", () => {
      render(<ValidationPage />);
      expect(screen.getByTestId("validation-pipeline")).toBeInTheDocument();
    });

    it("renders the ValidationChat", () => {
      render(<ValidationPage />);
      expect(screen.getByTestId("validation-chat")).toBeInTheDocument();
    });

    it("renders all three panels in a single render pass", () => {
      const { container } = render(<ValidationPage />);
      expect(container.querySelectorAll("[data-testid]").length).toBeGreaterThanOrEqual(3);
    });
  });

  // ── Step 2: Component configuration ──────────────────────────────────────
  describe("Step 2 – ValidationChat is configured with copilot API", () => {
    it("ValidationChat receives useCopilotApi=true", () => {
      render(<ValidationPage />);
      expect(screen.getByTestId("validation-chat")).toHaveAttribute("data-copilot", "true");
    });

    it("ValidationChat receives open=true", () => {
      render(<ValidationPage />);
      expect(screen.getByTestId("validation-chat")).toHaveAttribute("data-open", "true");
    });
  });

  // ── Step 3: ValidationPipeline receives initial empty result ─────────────
  describe("Step 3 – ValidationPipeline receives empty steps initially", () => {
    it("ValidationPipeline receives a result with zero steps", () => {
      render(<ValidationPage />);
      expect(screen.getByTestId("validation-pipeline")).toHaveAttribute("data-steps", "0");
    });
  });

  // ── Step 4: Layout structure ──────────────────────────────────────────────
  describe("Step 4 – Page layout structure", () => {
    it("wraps all panels in a flex-col container", () => {
      const { container } = render(<ValidationPage />);
      const wrapper = container.firstElementChild;
      expect(wrapper).toHaveClass("flex-col");
    });

    it("atomic panel appears before the pipeline", () => {
      const { container } = render(<ValidationPage />);
      const testIds = Array.from(container.querySelectorAll("[data-testid]")).map(
        (el) => el.getAttribute("data-testid")
      );
      const atomicIdx = testIds.indexOf("atomic-actions-panel");
      const pipelineIdx = testIds.indexOf("validation-pipeline");
      expect(atomicIdx).toBeLessThan(pipelineIdx);
    });

    it("pipeline appears before the chat", () => {
      const { container } = render(<ValidationPage />);
      const testIds = Array.from(container.querySelectorAll("[data-testid]")).map(
        (el) => el.getAttribute("data-testid")
      );
      const pipelineIdx = testIds.indexOf("validation-pipeline");
      const chatIdx = testIds.indexOf("validation-chat");
      expect(pipelineIdx).toBeLessThan(chatIdx);
    });
  });
});
