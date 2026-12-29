jest.mock("@shared/navigation/moduleNavigation", () => ({
  getModuleNavigation: jest.fn(() => [
    { route: "/disconnect", adminOnly: false },
    { route: "/disconnect/orders", adminOnly: false },
    { route: "/disconnect/admin", adminOnly: true },
  ]),
}));

import { NavigationOptimizer, navigationMetrics } from "../navigationOptimizer";

describe("NavigationOptimizer", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    document.head.innerHTML = "";
    document.body.style.cursor = "";
    (NavigationOptimizer as any).prefetchedRoutes.clear();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("prefetchRoute appends prefetch link and cleans it up", () => {
    NavigationOptimizer.prefetchRoute("/disconnect/orders");

    let links = document.head.querySelectorAll("link[rel='prefetch']");
    expect(links.length).toBe(1);
    expect((links[0] as HTMLLinkElement).href).toContain("/disconnect/orders");

    jest.advanceTimersByTime(30000);

    links = document.head.querySelectorAll("link[rel='prefetch']");
    expect(links.length).toBe(0);
  });

  it("prefetchRoute does not duplicate existing prefetched route", () => {
    NavigationOptimizer.prefetchRoute("/disconnect/orders");
    NavigationOptimizer.prefetchRoute("/disconnect/orders");

    const links = document.head.querySelectorAll("link[rel='prefetch']");
    expect(links.length).toBe(1);
  });

  it("preloadModuleRoutes excludes admin routes by default", () => {
    NavigationOptimizer.preloadModuleRoutes("disconnect");
    const links = Array.from(document.head.querySelectorAll("link[rel='prefetch']")) as HTMLLinkElement[];

    expect(links.some((l) => l.href.includes("/disconnect"))).toBe(true);
    expect(links.some((l) => l.href.includes("/disconnect/orders"))).toBe(true);
    expect(links.some((l) => l.href.includes("/disconnect/admin"))).toBe(false);
  });

  it("preloadModuleRoutes includes admin routes when includeAdminRoutes is true", () => {
    NavigationOptimizer.preloadModuleRoutes("disconnect", true);
    const links = Array.from(document.head.querySelectorAll("link[rel='prefetch']")) as HTMLLinkElement[];

    expect(links.some((l) => l.href.includes("/disconnect/admin"))).toBe(true);
  });

  it("batchStorageOperations executes all operations", async () => {
    const ops = [jest.fn(), jest.fn()];
    const rafSpy = jest.spyOn(window, "requestAnimationFrame").mockImplementation((cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });

    await NavigationOptimizer.batchStorageOperations(ops);
    expect(ops[0]).toHaveBeenCalled();
    expect(ops[1]).toHaveBeenCalled();

    rafSpy.mockRestore();
  });

  it("smoothNavigate sets cursor wait and restores default", async () => {
    const router = { push: jest.fn().mockResolvedValue(undefined) };

    await NavigationOptimizer.smoothNavigate(router, "/disconnect");
    expect(document.body.style.cursor).toBe("wait");

    jest.advanceTimersByTime(100);
    expect(document.body.style.cursor).toBe("default");
  });

  it("createDebouncedNavigator debounces navigation", () => {
    const router = { push: jest.fn().mockResolvedValue(undefined) };
    const navSpy = jest.spyOn(NavigationOptimizer, "smoothNavigate").mockResolvedValue(undefined);

    const navigate = NavigationOptimizer.createDebouncedNavigator(router, 300);
    navigate("/first");
    navigate("/second");

    jest.advanceTimersByTime(299);
    expect(navSpy).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(navSpy).toHaveBeenCalledTimes(1);
    expect(navSpy).toHaveBeenCalledWith(router, "/second");
  });
});

describe("navigationMetrics", () => {
  it("measureNavigationTime logs and returns duration", () => {
    const perfSpy = jest.spyOn(performance, "now");
    perfSpy.mockReturnValueOnce(10).mockReturnValueOnce(25);

    const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    const metric = navigationMetrics.measureNavigationTime("Dashboard");
    const duration = metric.end();

    expect(duration).toBe(15);
    expect(logSpy).toHaveBeenCalledWith("Navigation to Dashboard: 15.00ms");

    logSpy.mockRestore();
    perfSpy.mockRestore();
  });
});
