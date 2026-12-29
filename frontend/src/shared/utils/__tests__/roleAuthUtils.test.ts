/**
 * Tests for role authorization utilities
 */

import {
  normalizeRole,
  hasRole,
  hasOrderEntryRole,
  isAdmin,
  ROLE_CONSTANTS,
  isAuthAccountValid,
} from "../roleAuthUtils";

describe("roleAuthUtils", () => {
  describe("normalizeRole", () => {
    it("should convert role to lowercase and trim whitespace", () => {
      expect(normalizeRole("ADMIN")).toBe("admin");
      expect(normalizeRole("  OrderEntryRag  ")).toBe("orderentryrag");
      expect(normalizeRole("User")).toBe("user");
    });

    it("should handle empty strings", () => {
      expect(normalizeRole("")).toBe("");
    });
  });

  describe("hasRole", () => {
    it("should return true for admin appRole", () => {
      const result = hasRole([], [], "admin", "SomeRole");
      expect(result).toBe(true);
    });

    it("should return true for user appRole", () => {
      const result = hasRole([], [], "user", "SomeRole");
      expect(result).toBe(true);
    });

    it("should return false when no roles and non-admin appRole", () => {
      const result = hasRole([], [], "viewer", "OrderEntryRag");
      expect(result).toBe(false);
    });

    it("should find exact role match", () => {
      const roles = ["OrderEntryRag", "SomeOtherRole"];
      const result = hasRole(roles, [], "", "OrderEntryRag");
      expect(result).toBe(true);
    });

    it("should find role with hyphen suffix", () => {
      const roles = ["app-OrderEntryRag"];
      const result = hasRole(roles, [], "", "OrderEntryRag");
      expect(result).toBe(true);
    });

    it("should find role with dot suffix", () => {
      const roles = ["app.OrderEntryRag"];
      const result = hasRole(roles, [], "", "OrderEntryRag");
      expect(result).toBe(true);
    });

    it("should check both roles and groups", () => {
      const roles = ["Role1"];
      const groups = ["app-OrderEntryRag"];
      const result = hasRole(roles, groups, "", "OrderEntryRag");
      expect(result).toBe(true);
    });

    it("should be case insensitive", () => {
      const roles = ["ORDINARYRAG"];
      const result = hasRole(roles, [], "", "ordinaryrag");
      expect(result).toBe(true);
    });

    it("should handle whitespace in roles", () => {
      const roles = ["  OrderEntryRag  "];
      const result = hasRole(roles, [], "", "OrderEntryRag");
      expect(result).toBe(true);
    });
  });

  describe("hasOrderEntryRole", () => {
    it("should return true if user has OrderEntryRag role", () => {
      const result = hasOrderEntryRole(["OrderEntryRag"], [], "");
      expect(result).toBe(true);
    });

    it("should return true if user has OrderEntryRag in groups", () => {
      const result = hasOrderEntryRole([], ["app-OrderEntryRag"], "");
      expect(result).toBe(true);
    });

    it("should return true if admin", () => {
      const result = hasOrderEntryRole([], [], "admin");
      expect(result).toBe(true);
    });

    it("should return false if user lacks role", () => {
      const result = hasOrderEntryRole(["SomeOtherRole"], [], "");
      expect(result).toBe(false);
    });

    it("should return false if groups and roles empty and not admin", () => {
      const result = hasOrderEntryRole([], [], "viewer");
      expect(result).toBe(false);
    });
  });

  describe("isAdmin", () => {
    it("should return true for admin appRole", () => {
      expect(isAdmin("admin")).toBe(true);
    });

    it("should return true for ADMIN (case insensitive)", () => {
      expect(isAdmin("ADMIN")).toBe(true);
    });

    it("should return false for non-admin appRole", () => {
      expect(isAdmin("user")).toBe(false);
      expect(isAdmin("viewer")).toBe(false);
    });

    it("should return false for empty string", () => {
      expect(isAdmin("")).toBe(false);
    });
  });

  describe("ROLE_CONSTANTS", () => {
    it("should have correct role constant values", () => {
      expect(ROLE_CONSTANTS.ORDER_ENTRY).toBe("OrderEntryRag");
      expect(ROLE_CONSTANTS.ADMIN).toBe("admin");
      expect(ROLE_CONSTANTS.USER).toBe("user");
    });
  });

  describe("isAuthAccountValid", () => {
    it("should return false for null or undefined", () => {
      expect(isAuthAccountValid(null)).toBe(false);
      expect(isAuthAccountValid(undefined)).toBe(false);
    });

    it("should return true if account has roles array", () => {
      const account = { roles: ["Role1"] };
      expect(isAuthAccountValid(account as any)).toBe(true);
    });

    it("should return true if account has groups array", () => {
      const account = { groups: ["Group1"] };
      expect(isAuthAccountValid(account as any)).toBe(true);
    });

    it("should return true if account has appRole", () => {
      const account = { appRole: "admin" };
      expect(isAuthAccountValid(account as any)).toBe(true);
    });

    it("should return false if account lacks role information", () => {
      const account = {};
      expect(isAuthAccountValid(account as any)).toBe(false);
    });
  });
});
