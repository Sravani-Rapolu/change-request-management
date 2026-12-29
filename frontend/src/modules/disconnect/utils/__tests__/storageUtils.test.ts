import { StorageUtils } from "../storageUtils";

describe("StorageUtils safe getters/setters", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    jest.restoreAllMocks();
  });

  it("safeSetItem/safeGetItem round-trip through localStorage", () => {
    expect(StorageUtils.safeSetItem("k1", "v1")).toBe(true);
    expect(StorageUtils.safeGetItem("k1")).toBe("v1");
  });

  it("safeSetSessionItem/safeGetSessionItem round-trip through sessionStorage", () => {
    expect(StorageUtils.safeSetSessionItem("k2", "v2")).toBe(true);
    expect(StorageUtils.safeGetSessionItem("k2")).toBe("v2");
  });

  it("safeRemoveItem removes a localStorage entry", () => {
    localStorage.setItem("k3", "v3");
    expect(StorageUtils.safeRemoveItem("k3")).toBe(true);
    expect(localStorage.getItem("k3")).toBeNull();
  });

  it("safeRemoveSessionItem removes a sessionStorage entry", () => {
    sessionStorage.setItem("k4", "v4");
    expect(StorageUtils.safeRemoveSessionItem("k4")).toBe(true);
    expect(sessionStorage.getItem("k4")).toBeNull();
  });

  it("safeGetItem returns null and logs when localStorage throws", () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => {
      throw new Error("boom");
    });
    expect(StorageUtils.safeGetItem("k5")).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
  });

  it("safeGetSessionItem returns null and logs when sessionStorage throws", () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => {
      throw new Error("boom");
    });
    expect(StorageUtils.safeGetSessionItem("k6")).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
  });

  it("safeSetItem retries after cleanup on QuotaExceededError and succeeds", () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const quotaError = new DOMException("quota", "QuotaExceededError");
    Object.defineProperty(quotaError, "code", { value: 22 });
    jest
      .spyOn(Storage.prototype, "setItem")
      .mockImplementationOnce(() => {
        throw quotaError;
      })
      .mockImplementationOnce(() => undefined);
    expect(StorageUtils.safeSetItem("k7", "v7")).toBe(true);
    warnSpy.mockRestore();
  });

  it("safeSetItem returns false when retry after cleanup also fails", () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const quotaError = new DOMException("quota", "QuotaExceededError");
    Object.defineProperty(quotaError, "code", { value: 22 });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw quotaError;
    });
    expect(StorageUtils.safeSetItem("k8", "v8")).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("safeSetItem returns false for a non-quota error", () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("disk full");
    });
    expect(StorageUtils.safeSetItem("k9", "v9")).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("safeSetSessionItem returns false for a non-quota error", () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("disk full");
    });
    expect(StorageUtils.safeSetSessionItem("k10", "v10")).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("safeSetSessionItem retries after cleanup on QuotaExceededError and succeeds", () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const quotaError = new DOMException("quota", "QuotaExceededError");
    Object.defineProperty(quotaError, "code", { value: 22 });
    jest
      .spyOn(Storage.prototype, "setItem")
      .mockImplementationOnce(() => {
        throw quotaError;
      })
      .mockImplementationOnce(() => undefined);
    expect(StorageUtils.safeSetSessionItem("k11", "v11")).toBe(true);
    warnSpy.mockRestore();
  });

  it("safeSetSessionItem returns false when retry after cleanup also fails", () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const quotaError = new DOMException("quota", "QuotaExceededError");
    Object.defineProperty(quotaError, "code", { value: 22 });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw quotaError;
    });
    expect(StorageUtils.safeSetSessionItem("k12", "v12")).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("safeRemoveSessionItem returns false and logs when sessionStorage throws", () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(Storage.prototype, "removeItem").mockImplementationOnce(() => {
      throw new Error("boom");
    });
    expect(StorageUtils.safeRemoveSessionItem("k13")).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("safeRemoveItem returns false and logs when localStorage throws", () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(Storage.prototype, "removeItem").mockImplementationOnce(() => {
      throw new Error("boom");
    });
    expect(StorageUtils.safeRemoveItem("k14")).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("cleanupLocalStorage removes temp_/debug_ prefixed keys and warns on large entries", () => {
    localStorage.setItem("temp_x", "1");
    localStorage.setItem("debug_y", "2");
    localStorage.setItem("keep_me", "3");
    localStorage.setItem("userEmail", "a".repeat(10001));
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);

    StorageUtils.cleanupLocalStorage();

    expect(localStorage.getItem("temp_x")).toBeNull();
    expect(localStorage.getItem("debug_y")).toBeNull();
    expect(localStorage.getItem("keep_me")).toBe("3");
    expect(warnSpy).toHaveBeenCalled();
  });

  it("cleanupSessionStorage warns on large tracked entries", () => {
    sessionStorage.setItem("selectedRole", "a".repeat(5001));
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);

    StorageUtils.cleanupSessionStorage();

    expect(warnSpy).toHaveBeenCalled();
  });

  it("cleanupLocalStorage swallows errors", () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => {
      throw new Error("boom");
    });
    expect(() => StorageUtils.cleanupLocalStorage()).not.toThrow();
    expect(warnSpy).toHaveBeenCalled();
  });

  it("cleanupSessionStorage swallows errors", () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => {
      throw new Error("boom");
    });
    expect(() => StorageUtils.cleanupSessionStorage()).not.toThrow();
    expect(warnSpy).toHaveBeenCalled();
  });
});

describe("StorageUtils.checkStorageQuota", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("returns null when navigator.storage is unavailable", async () => {
    const result = await StorageUtils.checkStorageQuota();
    expect(result).toBeNull();
  });

  it("returns usage stats and triggers cleanup when usage is high", async () => {
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { estimate: jest.fn().mockResolvedValue({ usage: 90, quota: 100 }) },
    });
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);

    const result = await StorageUtils.checkStorageQuota();

    expect(result).toEqual({ usage: 90, quota: 100, usagePercentage: 90 });
    expect(warnSpy).toHaveBeenCalled();

    delete (navigator as unknown as { storage?: unknown }).storage;
  });

  it("returns null and logs when estimate() rejects", async () => {
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { estimate: jest.fn().mockRejectedValue(new Error("nope")) },
    });
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);

    const result = await StorageUtils.checkStorageQuota();

    expect(result).toBeNull();
    expect(warnSpy).toHaveBeenCalled();

    delete (navigator as unknown as { storage?: unknown }).storage;
  });
});
