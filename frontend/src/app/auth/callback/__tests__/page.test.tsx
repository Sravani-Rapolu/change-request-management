import React from "react";
import { render, screen } from "@testing-library/react";
import AuthCallbackPage from "../page";

const mockReplace = jest.fn();
const mockUseAuthStore = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock("@disconnect/store/authStore", () => ({
  useAuthStore: (selector: (state: { status: string }) => unknown) =>
    selector(mockUseAuthStore()),
}));

describe("AuthCallbackPage", () => {
  beforeEach(() => {
    mockReplace.mockClear();
    mockUseAuthStore.mockReturnValue({ status: "authenticated" });
  });

  it("renders the completing sign-in message", () => {
    render(<AuthCallbackPage />);
    expect(screen.getByText("Completing sign-in...")).toBeInTheDocument();
  });

  it("renders the loading spinner", () => {
    const { container } = render(<AuthCallbackPage />);
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("calls router.replace('/home') on mount", () => {
    render(<AuthCallbackPage />);
    expect(mockReplace).toHaveBeenCalledWith("/home");
  });

  it("calls router.replace exactly once", () => {
    render(<AuthCallbackPage />);
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it("redirects to root when status is unauthenticated", () => {
    mockUseAuthStore.mockReturnValue({ status: "unauthenticated" });
    render(<AuthCallbackPage />);
    expect(mockReplace).toHaveBeenCalledWith("/");
  });
});
