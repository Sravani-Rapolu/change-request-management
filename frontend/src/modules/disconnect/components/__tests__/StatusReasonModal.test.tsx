import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import StatusReasonModal from "../StatusReasonModal";
import dashboardAPI, { type TransitionDestination } from "@disconnect/utils/dashboardAPI";

jest.mock("@disconnect/utils/dashboardAPI", () => ({
  __esModule: true,
  default: { getTransitionReasons: jest.fn() },
}));

const getTransitionReasons = jest.mocked(dashboardAPI.getTransitionReasons);

function renderModal(mode: TransitionDestination = "completed") {
  const onConfirm = jest.fn();
  const onCancel = jest.fn();
  const result = render(
    <StatusReasonModal
      mode={mode}
      message="Move ticket?"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  return { ...result, onConfirm, onCancel };
}

describe("StatusReasonModal", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getTransitionReasons.mockResolvedValue(["Configured reason"]);
  });

  it.each<TransitionDestination>(["hold", "rejected", "completed"])(
    "loads %s reasons and defaults to Custom with optional free text", async (mode) => {
    const { onConfirm } = renderModal(mode);

    expect(await screen.findByRole("textbox", { name: "Custom reason" })).toBeInTheDocument();
    expect(getTransitionReasons).toHaveBeenCalledWith(mode);
    expect(screen.getByRole("combobox")).toHaveDisplayValue("Custom");
    expect(screen.getByRole("option", { name: "Configured reason" })).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Confirm" });
    expect(screen.getByText("Custom (optional)")).toBeInTheDocument();
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenLastCalledWith("Custom");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "   " } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenLastCalledWith("Custom");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Work finished  " } });
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenLastCalledWith("Work finished");
  });

  it.each<TransitionDestination>(["hold", "rejected", "completed"])(
    "submits a backend reason for %s without custom text",
    async (mode) => {
      const { onConfirm } = renderModal(mode);
      await screen.findByRole("option", { name: "Configured reason" });
      fireEvent.change(screen.getByRole("combobox"), {
        target: { value: "Configured reason" },
      });
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      expect(onConfirm).toHaveBeenCalledWith("Configured reason");
      expect(getTransitionReasons).toHaveBeenCalledWith(mode);
    },
  );

  it.each<TransitionDestination>(["hold", "rejected"])(
    "replaces legacy Others with Custom for %s and preserves optional text",
    async (mode) => {
      getTransitionReasons.mockResolvedValue(["Configured reason", "Others", "Other", "Custom"]);
      const { onConfirm } = renderModal(mode);
      await screen.findByRole("option", { name: "Configured reason" });
      expect(screen.queryByRole("option", { name: /^Others?$/ })).not.toBeInTheDocument();
      expect(screen.getAllByRole("option", { name: "Custom" })).toHaveLength(1);
      expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled();
      fireEvent.change(screen.getByRole("combobox"), {
        target: { value: screen.getByRole<HTMLOptionElement>("option", { name: "Custom" }).value },
      });
      expect(screen.getByRole("textbox", { name: "Custom reason" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      expect(onConfirm).toHaveBeenCalledWith("Custom");
      fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Manual reason  " } });
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      expect(onConfirm).toHaveBeenLastCalledWith("Manual reason");
    },
  );

  it.each<TransitionDestination>(["hold", "rejected", "completed"])(
    "keeps Custom available when %s has no configured reasons",
    async (mode) => {
      getTransitionReasons.mockResolvedValue([]);
      const { onConfirm } = renderModal(mode);
      await screen.findByRole("textbox");
      expect(screen.getByRole("combobox")).toHaveDisplayValue("Custom");
      expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      expect(onConfirm).toHaveBeenLastCalledWith("Custom");
      fireEvent.change(screen.getByRole("textbox"), { target: { value: "Manual reason" } });
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      expect(onConfirm).toHaveBeenCalledWith("Manual reason");
    },
  );

  it("shows loading state, then an explicit error and usable Custom fallback", async () => {
    let rejectReasons!: (reason: Error) => void;
    getTransitionReasons.mockReturnValue(new Promise((_resolve, reject) => {
      rejectReasons = reject;
    }));
    const { onConfirm } = renderModal();
    expect(screen.getByRole("combobox")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    rejectReasons(new Error("Unavailable"));
    expect(await screen.findByText("Failed to load reasons. You can still use Custom.")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveDisplayValue("Custom");
    expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onConfirm).toHaveBeenLastCalledWith("Custom");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Manual reason" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onConfirm).toHaveBeenCalledWith("Manual reason");
  });

  it("clears previous selections and text when the destination changes", async () => {
    const { rerender, onConfirm, onCancel } = renderModal();
    await screen.findByRole("textbox");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Old text" } });
    rerender(
      <StatusReasonModal mode="hold" message="Move ticket?" onConfirm={onConfirm} onCancel={onCancel} />,
    );
    await waitFor(() => expect(screen.getByRole("combobox")).toBeEnabled());
    expect(screen.getByRole("combobox")).toHaveDisplayValue("Custom");
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: screen.getByRole<HTMLOptionElement>("option", { name: "Custom" }).value },
    });
    expect(screen.getByRole("textbox")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
