import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import IncidentUI from "../IncidentUI";

describe("IncidentUI", () => {
  it("renders key incident recommendation sections", () => {
    render(<IncidentUI />);

    expect(screen.getByRole("heading", { name: "Incident Workflow Recommender" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Get Recommendations" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "AI Recommendations" })).toBeInTheDocument();
  });

  it("shows validation when recommendations are requested without input", () => {
    render(<IncidentUI />);

    fireEvent.click(screen.getByRole("button", { name: "Get Recommendations" }));

    expect(
      screen.getByText("Please provide incident details before requesting recommendations.")
    ).toBeInTheDocument();
  });

  it("requests recommendations through the incident management proxy", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        best_workflow: "Network Support",
        confidence: 0.91,
        next_steps: ["Validate the circuit"],
        detailed_resolution_steps: ["Validate the circuit"]
      })
    } as Response);
    global.fetch = fetchMock;

    render(<IncidentUI />);

    fireEvent.change(screen.getByRole("textbox", { name: "Incident Number" }), {
      target: { value: "INC000123" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Get Recommendations" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/incident-management/incident/INC000123/recommend");
    expect(options?.method).toBe("GET");
    expect(await screen.findByText(/Best workflow: Network Support/)).toBeInTheDocument();
  });

  it("submits modified steps to the incident feedback endpoint", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "logged" })
    } as Response);
    global.fetch = fetchMock;

    render(<IncidentUI />);

    fireEvent.click(screen.getByLabelText("Modify Recommendation"));
    fireEvent.change(screen.getByPlaceholderText("Editable text area for modified resolution steps"), {
      target: { value: "1. Validate the updated workflow" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit Feedback and Update" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/incident-management/feedback");
    expect(JSON.parse(String(options?.body))).toMatchObject({
      action: "modify",
      input_type: "incident",
      modified_steps: "1. Validate the updated workflow"
    });
    expect(
      await screen.findByRole("alertdialog", {
        name: "Recommendation modify feedback saved successfully."
      })
    ).toBeInTheDocument();
  });
});