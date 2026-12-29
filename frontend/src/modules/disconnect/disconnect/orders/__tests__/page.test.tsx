import DashboardOrdersRedirect from "../page";

const mockRedirect = jest.fn();

jest.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

describe("DashboardOrdersRedirect", () => {
  it("redirects All Orders to the Command Center", () => {
    DashboardOrdersRedirect();

    expect(mockRedirect).toHaveBeenCalledWith("/disconnect");
  });
});
