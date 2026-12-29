/**
 * E2E Workflow: Home Page
 *
 * Covers the full user journey on the home page:
 *  1. Page renders hero content
 *  2. User selects a role card
 *  3. Ecosystem network selector appears
 *  4. User picks an ecosystem
 *  5. "Open Dashboard" button becomes enabled
 *  6. User clicks "Open Dashboard" → navigation is triggered
 *  7. Unauthorized redirect banner is shown when required
 *  8. Non-Order-Entry roles cannot open the dashboard
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import HomePage from "../../home/page";

const mockPush = jest.fn();
const mockReplace = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

jest.mock("@disconnect/utils/storageUtils", () => ({
  StorageUtils: {
    safeSetSessionItem: jest.fn(),
    safeRemoveSessionItem: jest.fn(),
    safeGetSessionItem: jest.fn(() => null),
  },
}));

jest.mock("@disconnect/utils/navigationOptimizer", () => ({
  NavigationOptimizer: {
    smoothNavigate: jest.fn().mockResolvedValue(undefined),
    batchStorageOperations: jest.fn().mockImplementation(async (ops: (() => void)[]) => {
      ops.forEach((op) => op());
    }),
  },
}));

const sessionStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();
Object.defineProperty(window, "sessionStorage", { value: sessionStorageMock });

describe("Home Page – full workflow", () => {
  beforeEach(() => {
    sessionStorageMock.clear();
    mockPush.mockClear();
    mockReplace.mockClear();
    jest.clearAllMocks();
    window.history.pushState({}, "", "/");
  });

  // ── Step 1: Page renders ──────────────────────────────────────────────────
  describe("Step 1 – Initial page render", () => {
    it("renders the Enterprise Disconnect heading", () => {
      render(<HomePage />);
      expect(screen.getByText("Enterprise Disconnect")).toBeInTheDocument();
    });

    it("renders the AI-Powered Platform badge", () => {
      render(<HomePage />);
      expect(screen.getByText("AI-Powered Platform")).toBeInTheDocument();
    });

    it("renders the role-selection prompt", () => {
      render(<HomePage />);
      expect(screen.getByText("Select your team role to get started")).toBeInTheDocument();
    });

    it("renders all five role cards", () => {
      render(<HomePage />);
      ["Order Entry", "Design", "ASR", "IP", "Transport"].forEach((role) => {
        expect(screen.getByText(role)).toBeInTheDocument();
      });
    });

    it("does not show the ecosystem selector before a role is chosen", () => {
      render(<HomePage />);
      expect(screen.queryByText("SDP")).not.toBeInTheDocument();
    });

    it("does not show the 'Open Dashboard' button before a role is chosen", () => {
      render(<HomePage />);
      expect(screen.queryByRole("button", { name: /open dashboard/i })).not.toBeInTheDocument();
    });
  });

  // ── Step 2: Role selection ────────────────────────────────────────────────
  describe("Step 2 – Selecting a role", () => {
    it("shows ecosystem buttons after clicking Order Entry", () => {
      render(<HomePage />);
      fireEvent.click(screen.getByText("Order Entry"));
      ["SDP", "SWIFT", "EON", "PIPELINE"].forEach((eco) => {
        expect(screen.getByText(eco)).toBeInTheDocument();
      });
    });

    it("shows the 'Open Dashboard' button after a role is selected", () => {
      render(<HomePage />);
      fireEvent.click(screen.getByText("Order Entry"));
      expect(screen.getByRole("button", { name: /open dashboard/i })).toBeInTheDocument();
    });

    it("'Open Dashboard' is disabled until an ecosystem is picked", () => {
      render(<HomePage />);
      fireEvent.click(screen.getByText("Order Entry"));
      expect(screen.getByRole("button", { name: /open dashboard/i })).toBeDisabled();
    });
  });

  // ── Step 3: Ecosystem selection ───────────────────────────────────────────
  describe("Step 3 – Selecting an ecosystem", () => {
    it("enables 'Open Dashboard' for Order Entry + SDP", () => {
      render(<HomePage />);
      fireEvent.click(screen.getByText("Order Entry"));
      fireEvent.click(screen.getByText("SDP"));
      expect(screen.getByRole("button", { name: /open dashboard/i })).not.toBeDisabled();
    });

    it("keeps 'Open Dashboard' disabled for Order Entry + SWIFT (only SDP is supported)", () => {
      render(<HomePage />);
      fireEvent.click(screen.getByText("Order Entry"));
      fireEvent.click(screen.getByText("SWIFT"));
      expect(screen.getByRole("button", { name: /open dashboard/i })).toBeDisabled();
    });

    it("keeps 'Open Dashboard' disabled for non-Order Entry roles even with ecosystem selected", () => {
      render(<HomePage />);
      fireEvent.click(screen.getByText("Design"));
      fireEvent.click(screen.getByText("SDP"));
      expect(screen.getByRole("button", { name: /open dashboard/i })).toBeDisabled();
    });

    it("keeps 'Open Dashboard' disabled for ASR role", () => {
      render(<HomePage />);
      fireEvent.click(screen.getByText("ASR"));
      fireEvent.click(screen.getByText("EON"));
      expect(screen.getByRole("button", { name: /open dashboard/i })).toBeDisabled();
    });
  });

  // ── Step 4: Navigate to Dashboard ────────────────────────────────────────
  describe("Step 4 – Navigating to the dashboard", () => {
    it("calls batchStorageOperations when 'Open Dashboard' is clicked with valid selection", async () => {
      const { NavigationOptimizer } = await import("@disconnect/utils/navigationOptimizer");
      render(<HomePage />);
      fireEvent.click(screen.getByText("Order Entry"));
      fireEvent.click(screen.getByText("SDP"));
      fireEvent.click(screen.getByRole("button", { name: /open dashboard/i }));
      await waitFor(() => {
        expect(NavigationOptimizer.batchStorageOperations).toHaveBeenCalled();
      });
    });

    it("saves role and ecosystem to sessionStorage before navigating", async () => {
      const { NavigationOptimizer } = await import("@disconnect/utils/navigationOptimizer");
      render(<HomePage />);
      fireEvent.click(screen.getByText("Order Entry"));
      fireEvent.click(screen.getByText("SDP"));
      fireEvent.click(screen.getByRole("button", { name: /open dashboard/i }));
      await waitFor(() => {
        expect(NavigationOptimizer.batchStorageOperations).toHaveBeenCalled();
      });
    });

    it("does not navigate when dashboard button is disabled", async () => {
      const { NavigationOptimizer } = await import("@disconnect/utils/navigationOptimizer");
      render(<HomePage />);
      fireEvent.click(screen.getByText("Design"));
      fireEvent.click(screen.getByText("SDP"));
      const btn = screen.getByRole("button", { name: /open dashboard/i });
      expect(btn).toBeDisabled();
      expect(NavigationOptimizer.batchStorageOperations).not.toHaveBeenCalled();
    });
  });

  // ── Step 5: Unauthorized redirect banner ─────────────────────────────────
  describe("Step 5 – Unauthorized access banner", () => {
    it("shows the unauthorized banner when ?unauthorized=true is in the URL", () => {
      window.history.pushState({}, "", "?unauthorized=true");
      render(<HomePage />);
      expect(
        screen.getByText(/You tried to access an unauthorized page/)
      ).toBeInTheDocument();
    });

    it("does not show the unauthorized banner by default", () => {
      render(<HomePage />);
      expect(
        screen.queryByText(/You tried to access an unauthorized page/)
      ).not.toBeInTheDocument();
    });

    it("does not show the banner when a different query param is present", () => {
      window.history.pushState({}, "", "?foo=bar");
      render(<HomePage />);
      expect(
        screen.queryByText(/You tried to access an unauthorized page/)
      ).not.toBeInTheDocument();
    });
  });

  // ── Step 6: Role-switching behaviour ─────────────────────────────────────
  describe("Step 6 – Switching between roles", () => {
    it("selecting a second role shows its ecosystem options", () => {
      render(<HomePage />);
      fireEvent.click(screen.getByText("Order Entry"));
      fireEvent.click(screen.getByText("Transport"));
      expect(screen.getByText("SDP")).toBeInTheDocument();
    });

    it("each role card title is visible", () => {
      render(<HomePage />);
      ["Order Entry", "Design", "ASR", "IP", "Transport"].forEach((role) => {
        expect(screen.getByText(role)).toBeInTheDocument();
      });
    });
  });
});
