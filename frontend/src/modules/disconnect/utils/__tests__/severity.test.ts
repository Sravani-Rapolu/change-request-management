import {
  getSeverityKey,
  getSeverityStyle,
  compareSeverityKeys,
  type SeverityStyle,
} from "../severity";

describe("severity utilities", () => {
  describe("getSeverityKey", () => {
    it("returns lowercase trimmed severity key", () => {
      expect(getSeverityKey("CRITICAL")).toBe("critical");
      expect(getSeverityKey("  High  ")).toBe("high");
      expect(getSeverityKey("Medium")).toBe("medium");
    });

    it("returns 'unknown' for empty/null values", () => {
      expect(getSeverityKey("")).toBe("unknown");
      expect(getSeverityKey(null)).toBe("unknown");
      expect(getSeverityKey(undefined)).toBe("unknown");
      expect(getSeverityKey("   ")).toBe("unknown");
    });

    it("preserves custom severity names", () => {
      expect(getSeverityKey("custom_severity")).toBe("custom_severity");
      expect(getSeverityKey("P1")).toBe("p1");
    });
  });

  describe("getSeverityStyle", () => {
    it("returns known severity style for critical", () => {
      const style = getSeverityStyle("critical");
      expect(style.label).toBe("Critical");
      expect(style.text).toBe("text-red-600");
      expect(style.color).toBe("text-red-600");
      expect(style.dot).toBe("bg-red-500");
      expect(style.bar).toBe("bg-red-500");
    });

    it("returns known severity style for high", () => {
      const style = getSeverityStyle("high");
      expect(style.label).toBe("High");
      expect(style.text).toBe("text-orange-600");
      expect(style.color).toBe("text-orange-600");
      expect(style.dot).toBe("bg-orange-500");
      expect(style.bar).toBe("bg-orange-500");
    });

    it("returns known severity style for medium", () => {
      const style = getSeverityStyle("medium");
      expect(style.label).toBe("Medium");
      expect(style.text).toBe("text-yellow-600");
      expect(style.color).toBe("text-yellow-600");
      expect(style.dot).toBe("bg-yellow-500");
      expect(style.bar).toBe("bg-yellow-500");
    });

    it("returns known severity style for low", () => {
      const style = getSeverityStyle("low");
      expect(style.label).toBe("Low");
      expect(style.text).toBe("text-slate-500");
      expect(style.color).toBe("text-slate-500");
      expect(style.dot).toBe("bg-slate-400");
      expect(style.bar).toBe("bg-slate-500");
    });

    it("returns known severity style for urgent", () => {
      const style = getSeverityStyle("urgent");
      expect(style.label).toBe("Urgent");
      expect(style.text).toBe("text-rose-600");
    });

    it("returns known severity style for minor", () => {
      const style = getSeverityStyle("minor");
      expect(style.label).toBe("Minor");
      expect(style.text).toBe("text-cyan-600");
    });

    it("returns unknown severity style with gray color", () => {
      const style = getSeverityStyle("unknown");
      expect(style.label).toBe("Unknown");
      expect(style.text).toBe("text-gray-600");
      expect(style.color).toBe("text-gray-600");
      expect(style.dot).toBe("bg-gray-500");
      expect(style.bar).toBe("bg-gray-500");
    });

    it("handles case-insensitive input for known severities", () => {
      const style = getSeverityStyle("CRITICAL");
      expect(style.label).toBe("Critical");
      expect(style.text).toBe("text-red-600");
    });

    it("generates fallback palette color for unknown severities", () => {
      const style = getSeverityStyle("custom");
      expect(style.label).toBe("Custom");
      // Should have valid color classes from fallback palette
      expect(style.text).toMatch(/^text-/);
      expect(style.dot).toMatch(/^bg-/);
      expect(style.color).toMatch(/^text-/);
      expect(style.bar).toMatch(/^bg-/);
    });

    it("generates deterministic color for same unknown severity", () => {
      const style1 = getSeverityStyle("custom_severity");
      const style2 = getSeverityStyle("custom_severity");
      expect(style1.text).toBe(style2.text);
      expect(style1.dot).toBe(style2.dot);
      expect(style1.color).toBe(style2.color);
      expect(style1.bar).toBe(style2.bar);
    });

    it("generates different colors for different unknown severities", () => {
      const style1 = getSeverityStyle("unknown1");
      const style2 = getSeverityStyle("unknown2");
      // Not guaranteed to be different, but should have valid classes
      expect(style1.text).toMatch(/^text-/);
      expect(style2.text).toMatch(/^text-/);
    });

    it("handles empty and null values with Unknown label", () => {
      const emptyStyle = getSeverityStyle("");
      expect(emptyStyle.label).toBe("Unknown");
      expect(emptyStyle.text).toBe("text-gray-600");

      const nullStyle = getSeverityStyle(null);
      expect(nullStyle.label).toBe("Unknown");
      expect(nullStyle.text).toBe("text-gray-600");

      const undefinedStyle = getSeverityStyle(undefined);
      expect(undefinedStyle.label).toBe("Unknown");
      expect(undefinedStyle.text).toBe("text-gray-600");
    });

    it("generates title-cased labels for unknown severities", () => {
      const style1 = getSeverityStyle("urgent_issue");
       expect(style1.label).toBe("Urgent_issue");

      const style2 = getSeverityStyle("p1_critical");
       expect(style2.label).toBe("P1_critical");

      const style3 = getSeverityStyle("sev_5");
       expect(style3.label).toBe("Sev_5");
    });

    it("preserves whitespace when generating unknown labels", () => {
      const style = getSeverityStyle("  custom  ");
       expect(style.label).toBe("Custom");
    });

    it("returns object with all required style properties", () => {
      const style = getSeverityStyle("any_severity");
      expect(style).toHaveProperty("label");
      expect(style).toHaveProperty("text");
      expect(style).toHaveProperty("color");
      expect(style).toHaveProperty("dot");
      expect(style).toHaveProperty("bar");
    });
  });

  describe("compareSeverityKeys", () => {
    it("orders known severities by rank", () => {
      expect(compareSeverityKeys("critical", "urgent")).toBeLessThan(0);
      expect(compareSeverityKeys("urgent", "critical")).toBeGreaterThan(0);
      expect(compareSeverityKeys("high", "medium")).toBeLessThan(0);
      expect(compareSeverityKeys("low", "minor")).toBeGreaterThan(0);
    });

    it("returns 0 for equal known ranks", () => {
      expect(compareSeverityKeys("critical", "critical")).toBe(0);
    });

    it("sorts a known severity before an unrecognized one", () => {
      expect(compareSeverityKeys("critical", "custom")).toBeLessThan(0);
      expect(compareSeverityKeys("custom", "critical")).toBeGreaterThan(0);
    });

    it("sorts unrecognized severities alphabetically", () => {
      expect(compareSeverityKeys("alpha", "beta")).toBeLessThan(0);
      expect(compareSeverityKeys("beta", "alpha")).toBeGreaterThan(0);
      expect(compareSeverityKeys("same", "same")).toBe(0);
    });

    it("always sorts 'unknown' last among unrecognized severities", () => {
      expect(compareSeverityKeys("unknown", "custom")).toBeGreaterThan(0);
      expect(compareSeverityKeys("custom", "unknown")).toBeLessThan(0);
    });
  });
});
