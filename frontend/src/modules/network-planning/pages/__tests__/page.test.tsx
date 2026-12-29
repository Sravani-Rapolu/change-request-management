import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import NetworkPlanningPage from "../page";

jest.mock("recharts", () => {
  const Mock = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    Bar: Mock,
    BarChart: Mock,
    CartesianGrid: Mock,
    Cell: Mock,
    Legend: Mock,
    Line: Mock,
    LineChart: Mock,
    ReferenceLine: Mock,
    ResponsiveContainer: Mock,
    Tooltip: Mock,
    XAxis: Mock,
    YAxis: Mock,
  };
});

global.fetch = jest.fn(() =>
  Promise.resolve({
    ok: true,
    json: () => Promise.resolve([]),
  } as Response)
) as jest.Mock;

describe("NetworkPlanningPage", () => {
  it("renders without crashing", () => {
    render(<NetworkPlanningPage />);
    expect(screen.getByRole("button", { name: /exec view/i })).toBeInTheDocument();
  });

  it("finds an executive trunk by TGCLLI and opens its planner details and trend", async () => {
    global.fetch = jest.fn((input: RequestInfo | URL) => {
      const url = String(input);
      let response: unknown[] | Record<string, unknown> = [];
      if (url.endsWith("/planners")) response = ["Planner One"];
      else if (url.includes("/blocking/summary")) response = { tg_count: 1, at_75_count: 1, at_90_count: 0, report_date: "2026-10-29" };
      else if (url.includes("/disconnect/summary")) response = { total_savings: 0, savings_count: 0 };
      else if (url.includes("/blocking/trunks")) response = [
        { zclli: "ZCLLI01", first_trunk_group: "TGCLLI01", blocking_label: "OOS", total_installed: 100, total_active: 20, latest_util: 0.82, latest_util_date: "2026-10-29", max_2week_util: 90, total_pending: 0, goal_util: 0.85, notes: "Blocking capacity review scheduled", note_date: "2026-10-28" },
        { zclli: "ZCLLI02", first_trunk_group: "TGCLLI02", blocking_label: "AUGMENT", total_installed: 100, total_active: 100, latest_util: 0.75, latest_util_date: "2026-10-29", max_2week_util: 80, total_pending: 0, goal_util: 0.85 },
        { zclli: "ZCLLI03", first_trunk_group: "TGCLLI03", blocking_label: "OK", total_installed: 100, total_active: 100, latest_util: 0.6, latest_util_date: "2026-10-29", max_2week_util: 70, total_pending: 0, goal_util: 0.85 },
      ];
      else if (url.includes("/blocking/cards")) response = [
        { zclli: "ZCLLI01", planner: "Planner One", blocking_points: 4, total_installed: 100, total_active: 20 },
        { zclli: "ZCLLI02", planner: "Planner One", blocking_points: 8, total_installed: 100, total_active: 100 },
        { zclli: "ZCLLI03", planner: "Planner One", blocking_points: 1, total_installed: 100, total_active: 100 },
      ];
      else if (url.includes("/blocking/disconnect")) response = [{ zclli: "ZCLLI03", tgclli: "TGCLLI03", net_savings: 1200, needed_disco: 24, notes: "Disconnect review approved", note_date: "2026-10-27" }];
      else if (url.includes("/trend")) response = { series: { dates: ["2026-10-29"], util: [82] } };
      return Promise.resolve({ ok: true, json: () => Promise.resolve(response) } as Response);
    }) as jest.Mock;

    render(<NetworkPlanningPage />);

    const search = await screen.findByRole("searchbox", { name: /TGCLLI, ZCLLI or TSC/i });
    fireEvent.change(search, { target: { value: "TGCLLI01" } });
    const blockingResult = await screen.findByRole("button", { name: /ZCLLI01.*Planner One.*TGCLLI01/i });
    expect(blockingResult).toHaveStyle({ backgroundColor: "#FDECEA" });
    fireEvent.click(blockingResult);

    expect(await screen.findByRole("dialog", { name: /ZCLLI01/i })).toBeInTheDocument();
    expect(screen.getAllByText("Planner One").length).toBeGreaterThan(1);
    expect(screen.getByText("Blocking points").nextSibling).toHaveTextContent("4");
    fireEvent.click(screen.getByRole("button", { name: /view trend/i }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining("/trend?tgclli=TGCLLI01")));
    expect(await screen.findByText(/Historical Trend/)).toBeInTheDocument();
    expect(screen.getByText("Installed DS0s: 100")).toBeInTheDocument();
    expect(screen.getByText("Active DS0s: 20")).toBeInTheDocument();
    expect(screen.getByText("OOS: 80")).toBeInTheDocument();
    expect(screen.getByText("Blocking points: 4")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "24" } });
    fireEvent.click(screen.getByRole("button", { name: /^Forecast$/i }));
    expect(screen.getByRole("checkbox", { name: /Projected Ingress%/i })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Projected Egress%/i })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Projected Util%/i })).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "X" }));
    fireEvent.change(search, { target: { value: "TGCLLI03" } });
    const savingsResult = await screen.findByRole("button", { name: /ZCLLI03.*Planner One.*TGCLLI03/i });
    expect(savingsResult).toHaveStyle({ backgroundColor: "#E8F5E9" });
    fireEvent.click(screen.getByRole("button", { name: /^PLANNER VIEW$/i }));
    expect(await screen.findByText("OOS", { selector: "div" })).toBeInTheDocument();
    expect(screen.getAllByText("Blocking points:").some((label) => label.parentElement?.textContent?.includes("4"))).toBe(true);
    const sortByBlockingPoints = screen.getByRole("checkbox", { name: /sort by blocking points/i });
    const trunkRowTexts = () => screen.getAllByRole("button", { name: /view detailed information/i })
      .map((button) => button.parentElement?.parentElement?.textContent || "");
    expect(trunkRowTexts()[0]).toContain("ZCLLI01");
    fireEvent.click(sortByBlockingPoints);
    expect(sortByBlockingPoints).toBeChecked();
    expect(screen.getByRole("button", { name: /^ALL \(/i })).toBeDisabled();
    expect(trunkRowTexts()[0]).toContain("ZCLLI02");
    fireEvent.click(sortByBlockingPoints);
    expect(sortByBlockingPoints).not.toBeChecked();
    expect(trunkRowTexts()[0]).toContain("ZCLLI01");
    expect(screen.queryByText("Latest Notes")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /view detailed information/i })[0]);
    expect(screen.getByText("Max 2 Weeks Util%").nextSibling).toHaveTextContent("90.00%");
    expect(screen.getByText("Latest Notes").nextSibling).toHaveTextContent("Blocking capacity review scheduled");
    expect(screen.getByText("Note Date").nextSibling).toHaveTextContent("2026-10-28");
    expect(screen.queryByRole("button", { name: /add note/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /hide detailed information/i }));
    expect(screen.queryByText("Blocking capacity review scheduled")).not.toBeInTheDocument();
    expect(screen.queryByText("Note Date")).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /view detailed information/i })[1]);
    expect(screen.getByText("Latest Notes").nextSibling).toHaveTextContent("No notes available");
    expect(screen.getByText("Note Date").nextSibling).toHaveTextContent("-");
    fireEvent.click(screen.getByRole("button", { name: /hide detailed information/i }));

    fireEvent.click(screen.getByRole("button", { name: /^disconnect$/i }));
    expect(screen.queryByText("Latest Notes")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /view detailed information/i }));
    expect(screen.getByText("Latest Notes").nextSibling).toHaveTextContent("Disconnect review approved");
    expect(screen.getByText("Note Date").nextSibling).toHaveTextContent("2026-10-27");
    expect(screen.queryByRole("button", { name: /add note/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /hide detailed information/i }));
    expect(screen.queryByText("Disconnect review approved")).not.toBeInTheDocument();
    expect(screen.queryByText("Note Date")).not.toBeInTheDocument();
  });
});
