import { existsSync } from "node:fs";
import { join } from "node:path";
import { getModuleByPathname, getModuleMeta, MODULE_NAVIGATION } from "@shared/navigation/moduleNavigation";

describe("AskOps route mapping", () => {
  it("resolves /askops to the AskOps shell module", () => {
    expect(getModuleByPathname("/askops")).toBe("home");
  });
});

describe("MODULE_NAVIGATION disconnect routes", () => {
  it("maps every disconnect nav route to an App Router page", () => {
    const disconnectItems = MODULE_NAVIGATION.disconnect;

    expect(disconnectItems.length).toBeGreaterThan(0);

    disconnectItems.forEach((item) => {
      expect(item.route.startsWith("/disconnect")).toBe(true);

      const segment = item.route.replace("/disconnect", "").replace(/^\//, "");
      const pagePath = segment
        ? join(process.cwd(), "src", "app", "disconnect", segment, "page.tsx")
        : join(process.cwd(), "src", "app", "disconnect", "page.tsx");

      expect(existsSync(pagePath)).toBe(true);
    });
  });
});

describe("Inventory module navigation", () => {
  it("opens Inventory Upload by default and keeps DEMARC available separately", () => {
    expect(getModuleMeta("inventory").defaultRoute).toBe("/inventory/upload");
    expect(MODULE_NAVIGATION.inventory).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "inventory-upload", route: "/inventory/upload" }),
      expect.objectContaining({ id: "inventory-demarc", route: "/inventory/demarc" }),
    ]));
  });
});
