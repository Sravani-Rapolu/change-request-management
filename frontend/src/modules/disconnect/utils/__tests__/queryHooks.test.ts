import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useQueryWithError, useMutationWithError } from "../queryHooks";

jest.mock("@disconnect/utils/errorHandler", () => ({
  ErrorHandler: {
    formatError: jest.fn((err: any) => ({ message: err?.message ?? String(err) })),
    handleApiError: jest.fn(),
  },
}));

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return React.createElement(QueryClientProvider, { client }, children);
}

describe("useQueryWithError", () => {
  it("returns displayError null when there is no error", async () => {
    const { result } = renderHook(
      () => useQueryWithError({ queryKey: ["ok"], queryFn: () => Promise.resolve("data") }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.displayError).toBeNull();
  });

  it("sets displayError and calls ErrorHandler.handleApiError when showToastOnError is true", async () => {
    const { ErrorHandler } = require("@disconnect/utils/errorHandler");
    const { result } = renderHook(
      () =>
        useQueryWithError({
          queryKey: ["fails"],
          queryFn: () => Promise.reject(new Error("boom")),
          showToastOnError: true,
        }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    await waitFor(() => expect(result.current.displayError).toEqual({ message: "boom" }));
    expect(ErrorHandler.handleApiError).toHaveBeenCalled();
  });

  it("clears the displayed error via clearError", async () => {
    const { result } = renderHook(
      () => useQueryWithError({ queryKey: ["fails-2"], queryFn: () => Promise.reject(new Error("bad")) }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.displayError).not.toBeNull());
    result.current.clearError();
    await waitFor(() => expect(result.current.displayError).toBeNull());
  });
});

describe("useMutationWithError", () => {
  it("sets displayError on failure and calls onError/handleApiError", async () => {
    const { ErrorHandler } = require("@disconnect/utils/errorHandler");
    const onError = jest.fn();
    const { result } = renderHook(
      () =>
        useMutationWithError({
          mutationFn: () => Promise.reject(new Error("mutate-fail")),
          onError,
          showToastOnError: true,
        }),
      { wrapper }
    );
    result.current.mutate(undefined as never);
    await waitFor(() => expect(result.current.displayError).toEqual({ message: "mutate-fail" }));
    expect(onError).toHaveBeenCalled();
    expect(ErrorHandler.handleApiError).toHaveBeenCalledWith(expect.any(Error), "Operation");
  });

  it("clears displayError and calls onSuccess on success", async () => {
    const onSuccess = jest.fn();
    const { result } = renderHook(
      () => useMutationWithError({ mutationFn: () => Promise.resolve("ok"), onSuccess }),
      { wrapper }
    );
    result.current.mutate(undefined as never);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.displayError).toBeNull();
    expect(onSuccess).toHaveBeenCalled();
  });

  it("clears the displayed error via clearError", async () => {
    const { result } = renderHook(
      () => useMutationWithError({ mutationFn: () => Promise.reject(new Error("x")) }),
      { wrapper }
    );
    result.current.mutate(undefined as never);
    await waitFor(() => expect(result.current.displayError).not.toBeNull());
    result.current.clearError();
    await waitFor(() => expect(result.current.displayError).toBeNull());
  });
});
