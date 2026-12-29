import {
  mapStepNameToPipelineId,
  mapNodeKeyToPipelineId,
  mapResultFieldToPipelineId,
  findMatchingObservedStep,
  isFrameworkStep,
  generateStepLabel,
  getDefaultSteps,
  getDefaultWorkflowSteps,
  buildStepsFromNodesProgress,
  mapNodeStatusToPipelineStatus,
  getNextStepId,
} from "../pipelineStepMapping";

describe("mapStepNameToPipelineId", () => {
  it("returns null for empty input", () => {
    expect(mapStepNameToPipelineId("")).toBeNull();
  });

  it("returns null for framework steps", () => {
    expect(mapStepNameToPipelineId("model")).toBeNull();
    expect(mapStepNameToPipelineId("Tools")).toBeNull();
    expect(mapStepNameToPipelineId("CopilotKitMiddleware.something")).toBeNull();
  });

  it("returns the lowercased/trimmed step name otherwise", () => {
    expect(mapStepNameToPipelineId(" Validate_Dates ")).toBe("validate_dates");
  });
});

describe("mapNodeKeyToPipelineId", () => {
  it("returns null for empty input", () => {
    expect(mapNodeKeyToPipelineId("")).toBeNull();
  });

  it("returns the lowercased/trimmed key", () => {
    expect(mapNodeKeyToPipelineId(" Validate_Casper ")).toBe("validate_casper");
  });
});

describe("mapResultFieldToPipelineId", () => {
  it("returns null for empty field name", () => {
    expect(mapResultFieldToPipelineId("")).toBeNull();
  });

  it("matches via direct substring containment", () => {
    expect(mapResultFieldToPipelineId("casper_circuit_status", ["validate_casper"])).toBe(
      "validate_casper"
    );
  });

  it("matches via reverse containment", () => {
    expect(mapResultFieldToPipelineId("casper", ["casper_validation_step"])).toBe(
      "casper_validation_step"
    );
  });

  it("returns null when no observed steps match", () => {
    expect(mapResultFieldToPipelineId("unrelated_field", ["validate_dates"])).toBeNull();
  });

  it("matches via word-level overlap ignoring generic words", () => {
    expect(mapResultFieldToPipelineId("bsd_result", ["check_bsd_data"])).toBe("check_bsd_data");
  });
});

describe("findMatchingObservedStep", () => {
  it("returns null for empty node key", () => {
    expect(findMatchingObservedStep("", ["validate_dates"])).toBeNull();
  });

  it("returns direct match", () => {
    expect(findMatchingObservedStep("validate_dates", ["validate_dates"])).toBe("validate_dates");
  });

  it("returns substring match", () => {
    expect(findMatchingObservedStep("validate", ["validate_dates"])).toBe("validate_dates");
  });

  it("returns word-level match", () => {
    expect(findMatchingObservedStep("casper_node", ["validate_casper"])).toBe("validate_casper");
  });

  it("returns null when nothing matches", () => {
    expect(findMatchingObservedStep("xyz", ["validate_dates"])).toBeNull();
  });
});

describe("isFrameworkStep", () => {
  it.each(["model", "tools", "copilotkitmiddleware.foo"])("treats %s as a framework step", (s) => {
    expect(isFrameworkStep(s)).toBe(true);
  });

  it("treats business steps as non-framework", () => {
    expect(isFrameworkStep("validate_dates")).toBe(false);
  });
});

describe("generateStepLabel", () => {
  it("strips a node_ prefix and title-cases words", () => {
    expect(generateStepLabel("node_1_validate_dates")).toBe("Validate Dates");
  });

  it("preserves known acronyms in lowercase-upper form", () => {
    expect(generateStepLabel("check_bsd_status")).toBe("Check BSD Status");
    expect(generateStepLabel("validate_casper")).toBe("Validate CASPER");
  });

  it("returns the raw stepId when nothing remains after stripping", () => {
    expect(generateStepLabel("node_1_")).toBe("node_1_");
  });
});

describe("getDefaultSteps / getDefaultWorkflowSteps", () => {
  it("both return an empty array", () => {
    expect(getDefaultSteps()).toEqual([]);
    expect(getDefaultWorkflowSteps()).toEqual([]);
  });
});

describe("mapNodeStatusToPipelineStatus", () => {
  it("returns 'waiting' when status is undefined", () => {
    expect(mapNodeStatusToPipelineStatus(undefined)).toBe("waiting");
  });

  it.each([
    ["completed", "completed"],
    ["passed", "completed"],
    ["success", "completed"],
    ["failed", "failed"],
    ["error", "failed"],
    ["failure", "failed"],
    ["exception", "failed"],
    ["processing", "processing"],
    ["in_progress", "processing"],
    ["running", "processing"],
    ["skipped", "skipped"],
    ["skip", "skipped"],
    ["waiting", "waiting"],
    ["pending", "waiting"],
    ["queued", "waiting"],
    ["something_unknown", "waiting"],
  ])("maps %s -> %s", (input, expected) => {
    expect(mapNodeStatusToPipelineStatus(input)).toBe(expected);
  });
});

describe("buildStepsFromNodesProgress", () => {
  it("builds ordered steps from a nodes_progress object", () => {
    const result = buildStepsFromNodesProgress({
      validate_dates: { status: "completed" },
      check_bsd: { status: "processing" },
    });
    expect(result).toEqual([
      { id: "validate_dates", label: "Validate Dates", status: "completed" },
      { id: "check_bsd", label: "Check BSD", status: "processing" },
    ]);
  });

  it("skips entries whose key maps to null", () => {
    const result = buildStepsFromNodesProgress({ "": { status: "completed" } });
    expect(result).toEqual([]);
  });
});

describe("getNextStepId", () => {
  const steps = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("returns the next step id", () => {
    expect(getNextStepId("a", steps)).toBe("b");
  });

  it("returns null for the last step", () => {
    expect(getNextStepId("c", steps)).toBeNull();
  });

  it("returns null when the current step isn't found", () => {
    expect(getNextStepId("missing", steps)).toBeNull();
  });
});
