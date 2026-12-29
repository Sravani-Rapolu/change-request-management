import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { useMutationWithError, useQueryWithError } from "../queryHooks";

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

describe("queryHooks", () => {
  it("returns query data without an error", async () => {
    const { result } = renderHook(
      () => useQueryWithError({ queryKey: ["success"], queryFn: async () => "value" }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBe("value");
    expect(result.current.displayError).toBeNull();
  });

  it("formats query errors and clears dismissed errors", async () => {
    const { result } = renderHook(
      () => useQueryWithError({ queryKey: ["failure"], queryFn: async () => { throw new Error("failed"); } }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.displayError).toBeTruthy();
    result.current.clearError();
    await waitFor(() => expect(result.current.displayError).toBeNull());
  });

  it("runs mutation callbacks and exposes success data", async () => {
    const onSuccess = jest.fn();
    const { result } = renderHook(
      () => useMutationWithError({ mutationFn: async (value: string) => value.toUpperCase(), onSuccess }),
      { wrapper }
    );

    result.current.mutate("ok");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBe("OK");
    expect(onSuccess).toHaveBeenCalled();
    expect(result.current.displayError).toBeNull();
  });

  it("formats mutation errors, calls onError, and clears the error", async () => {
    const onError = jest.fn();
    const { result } = renderHook(
      () => useMutationWithError({ mutationFn: async () => { throw new Error("failed"); }, onError }),
      { wrapper }
    );

    result.current.mutate("ok");
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.displayError).toBeTruthy();
    expect(onError).toHaveBeenCalled();
    result.current.clearError();
    await waitFor(() => expect(result.current.displayError).toBeNull());
  });
});
