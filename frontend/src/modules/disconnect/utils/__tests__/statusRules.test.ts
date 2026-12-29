import {
  asOrderStatus,
  getStatusLabel,
  getStatusRule,
  isFailureStatus,
  isSuccessStatus,
  isTerminalStatus,
  normalizeStatus,
} from "@disconnect/utils/statusRules";

describe("statusRules", () => {
  it("normalizes status aliases and spacing", () => {
    expect(normalizeStatus(" pending validation ")).toBe("pending_validation");
    expect(normalizeStatus("Running")).toBe("in_progress");
    expect(normalizeStatus("on hold")).toBe("hold");
    expect(normalizeStatus("FAILURE")).toBe("failed");
    expect(normalizeStatus("")).toBe("unknown");
    expect(normalizeStatus(null)).toBe("unknown");
    expect(normalizeStatus("manual-review")).toBe("manual_review");
  });

  it("resolves labels with fallback for empty values", () => {
    expect(getStatusLabel("awaiting_approval")).toBe("Awaiting Approval");
    expect(getStatusLabel("hold")).toBe("Hold");
    expect(getStatusLabel("", "-")).toBe("-");
  });

  it("returns known status metadata and derived unknown metadata", () => {
    const known = getStatusRule("completed");
    expect(known.label).toBe("Completed");
    expect(known.terminal).toBe(true);

    const unknown = getStatusRule("manually_reviewed");
    expect(unknown.label).toBe("Manually Reviewed");
    expect(unknown.terminal).toBe(false);
  });

  it("identifies terminal, failure, and success statuses", () => {
    expect(isTerminalStatus("completed")).toBe(true);
    expect(isTerminalStatus("processing")).toBe(false);
    expect(isTerminalStatus("hold")).toBe(false);

    expect(isFailureStatus("exception")).toBe(true);
    expect(isFailureStatus("FAILED")).toBe(true);
    expect(isFailureStatus("completed")).toBe(false);

    expect(isSuccessStatus("passed")).toBe(true);
    expect(isSuccessStatus("approved")).toBe(true);
    expect(isSuccessStatus("error")).toBe(false);
  });

  it("maps only recognized order statuses", () => {
    expect(asOrderStatus("awaiting_approval")).toBe("awaiting_approval");
    expect(asOrderStatus("disconnect_exception")).toBe("disconnect_exception");
    expect(asOrderStatus("hold")).toBe("hold");
    expect(asOrderStatus("success")).toBeUndefined();
  });
});
