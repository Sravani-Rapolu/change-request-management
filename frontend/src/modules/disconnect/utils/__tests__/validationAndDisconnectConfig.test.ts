import {
  getProductLineFromNetwork,
  getSelectedOrderingSystemFromSession,
  getSelectedWorkflowTypeFromSession,
  getWorkflowTypeFromNetwork,
  isSdpOrderingSystem,
  normalizeNetworkKey,
  resolveValidationDisconnectBehavior,
} from "@disconnect/utils/validationAndDisconnectConfig";

describe("validationAndDisconnectConfig", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("normalizes known network aliases", () => {
    expect(normalizeNetworkKey(" GREEN_QCC ")).toBe("green");
    expect(normalizeNetworkKey("qcc")).toBe("green");
    expect(normalizeNetworkKey("BLUE")).toBe("blue");
    expect(normalizeNetworkKey(undefined)).toBeUndefined();
  });

  it("resolves green behavior with expected product line and workflow type", () => {
    const behavior = resolveValidationDisconnectBehavior("green");

    expect(behavior.key).toBe("green");
    expect(behavior.workflowType).toBe("green");
    expect(behavior.productLine).toBe("Green QCC");
    expect(behavior.features.retryFeedback).toBe(true);
  });

  it("returns default product line for unknown networks but preserves workflow type", () => {
    const behavior = resolveValidationDisconnectBehavior("purple");

    expect(behavior.productLine).toBe("Green QCC");
    expect(behavior.workflowType).toBe("purple");
    expect(behavior.key).toBe("green");
  });

  it("gets product line and workflow type helpers correctly", () => {
    expect(getProductLineFromNetwork("GREEN")).toBe("Green QCC");
    expect(getProductLineFromNetwork("BLUE")).toBe("Green QCC");

    expect(getWorkflowTypeFromNetwork(" GREEN_QCC ")).toBe("green");
    expect(getWorkflowTypeFromNetwork("SDP")).toBe("green");
    expect(getWorkflowTypeFromNetwork("blue")).toBe("eon");
    expect(getWorkflowTypeFromNetwork("CPO")).toBe("cpo");
    expect(getWorkflowTypeFromNetwork(undefined)).toBeUndefined();
  });

  it("enables disconnect initiation only for SDP", () => {
    expect(isSdpOrderingSystem("SDP")).toBe(true);
    expect(isSdpOrderingSystem(" sdp ")).toBe(true);
    expect(isSdpOrderingSystem("GREEN")).toBe(false);
    expect(isSdpOrderingSystem(undefined)).toBe(false);
  });

  it("reads selected network and workflow from session storage", () => {
    sessionStorage.setItem("selectedOrderingSystem", "GREEN");

    expect(getSelectedOrderingSystemFromSession()).toBe("GREEN");
    expect(getSelectedWorkflowTypeFromSession()).toBe("green");
  });

  it("returns undefined workflow when no network is selected in session", () => {
    expect(getSelectedOrderingSystemFromSession()).toBeUndefined();
    expect(getSelectedWorkflowTypeFromSession()).toBeUndefined();
  });
});
