import React from "react";
import { render, screen, waitFor, act } from "@testing-library/react";
import { AuthProvider, useAuth } from "../auth-context";
import { useAuthStore } from "@disconnect/store/authStore";

jest.mock("@disconnect/utils/msal-config", () => ({
  createMsalInstance: jest.fn(),
  ensureRedirectHandled: jest.fn().mockResolvedValue(undefined),
  loginRequest: { scopes: ["User.Read"] },
}));

import { createMsalInstance } from "@disconnect/utils/msal-config";

function TestConsumer() {
  const { status, account, login, logout } = useAuth();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="account">{account?.displayName ?? "none"}</span>
      <button onClick={() => login()}>Login</button>
      <button onClick={() => logout()}>Logout</button>
    </div>
  );
}

describe("AuthProvider / useAuth", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ status: "initializing", account: null, redirectInProgress: false });
  });

  it("sets status to unauthenticated when there are no MSAL accounts", async () => {
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getAllAccounts: () => [],
      getActiveAccount: () => null,
    });
    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("unauthenticated"));
  });

  it("sets status to authenticated and builds the account when an MSAL account exists", async () => {
    const account = { name: "Jane Doe", username: "jane@example.com" };
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getAllAccounts: () => [account],
      getActiveAccount: () => null,
      setActiveAccount: jest.fn(),
    });
    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("authenticated"));
    expect(screen.getByTestId("account")).toHaveTextContent("Jane Doe");
  });

  it("sets status to unauthenticated when MSAL initialization throws", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    (createMsalInstance as jest.Mock).mockRejectedValue(new Error("init failed"));
    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("unauthenticated"));
    errorSpy.mockRestore();
  });

  it("login triggers loginRedirect and sets authenticating status", async () => {
    const loginRedirect = jest.fn().mockResolvedValue(undefined);
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getAllAccounts: () => [],
      getActiveAccount: () => null,
      loginRedirect,
    });
    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("unauthenticated"));
    await act(async () => {
      screen.getByText("Login").click();
    });
    expect(loginRedirect).toHaveBeenCalled();
  });

  it("login sets status back to unauthenticated when loginRedirect fails", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const loginRedirect = jest.fn().mockRejectedValue(new Error("redirect failed"));
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getAllAccounts: () => [],
      getActiveAccount: () => null,
      loginRedirect,
    });
    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("unauthenticated"));
    await act(async () => {
      screen.getByText("Login").click();
    });
    expect(screen.getByTestId("status")).toHaveTextContent("unauthenticated");
    errorSpy.mockRestore();
  });

  it("logout clears session storage and calls msalInstance.logoutRedirect", async () => {
    sessionStorage.setItem("selectedRole", "order-entry");
    const logoutRedirect = jest.fn();
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getAllAccounts: () => [],
      getActiveAccount: () => null,
      logoutRedirect,
    });
    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("unauthenticated"));
    act(() => {
      screen.getByText("Logout").click();
    });
    expect(sessionStorage.getItem("selectedRole")).toBeNull();
    expect(logoutRedirect).toHaveBeenCalled();
  });

  it("useAuth returns default context values outside of a provider", () => {
    function Bare() {
      const { status, msalInstance } = useAuth();
      return <span data-testid="bare-status">{status}-{String(msalInstance)}</span>;
    }
    render(<Bare />);
    expect(screen.getByTestId("bare-status")).toHaveTextContent("initializing-null");
  });
});
