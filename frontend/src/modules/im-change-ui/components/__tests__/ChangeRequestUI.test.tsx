import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ChangeRequestUI from "../ChangeRequestUI";

describe("ChangeRequestUI", () => {
  it.skip("renders core change request sections", () => {
    render(<ChangeRequestUI />);

    expect(screen.getByRole("heading", { name: "Change Request Assistant" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate MOP" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your Action" })).toBeInTheDocument();
  });

  describe("Communication Plan recipients", () => {
    const originalFetch = global.fetch;
    const fetchMock = jest.fn();

    beforeEach(() => {
      fetchMock.mockReset();
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          mop: "### 7. Communication Plan\nNotify the assigned recipients.",
          implementer_notes: "",
          confidence: { score: 80, cosine_score: 80, label: "High" },
          structure: { score: 100, sections_found: 7, sections_expected: 7 },
        }),
      });
      global.fetch = fetchMock;
    });

    afterEach(() => {
      global.fetch = originalFetch;
    });

    function renderForm(flow: "remedy" | "ipcentre" = "remedy") {
      const { container } = render(<ChangeRequestUI />);
      if (flow === "ipcentre") {
        fireEvent.click(screen.getByRole("button", { name: "IPCentre" }));
      }
      const panels = container.querySelectorAll<HTMLElement>(".page-shell");
      const panel = panels[flow === "remedy" ? 0 : 1];
      if (!panel) {
        throw new Error("Change flow panel was not rendered.");
      }
      const form = within(panel);
      fireEvent.change(form.getByLabelText(/Change Summary/), { target: { value: "Replace battery" } });
      fireEvent.change(form.getByLabelText(/Change Body/), { target: { value: "Replace the specified battery." } });
      fireEvent.change(form.getByRole("textbox", { name: /^To$/ }), {
        target: { value: "primary@example.com; secondary@example.com" },
      });
      fireEvent.change(form.getByLabelText("Cc"), { target: { value: "copy@example.com" } });
      fireEvent.change(form.getByLabelText("Bcc"), { target: { value: "blind@example.com" } });
      return form;
    }

    function expectRecipientRoles(payload: {
      poc: string[];
      to: string[];
      cc: string[];
      bcc: string[];
      description: string;
    }) {
      expect(payload.poc).toEqual(["primary@example.com", "secondary@example.com"]);
      expect(payload.to).toEqual(["primary@example.com", "secondary@example.com"]);
      expect(payload.cc).toEqual(["copy@example.com"]);
      expect(payload.bcc).toEqual(["blind@example.com"]);
      expect(payload.description).toContain("To: primary@example.com; secondary@example.com");
      expect(payload.description).toContain("\nCc: copy@example.com\nBcc: blind@example.com");
      expect(payload.description).toContain("Do not merge Cc or Bcc into To or Point of Contact.");
    }

    it.each(["remedy", "ipcentre"] as const)("preserves roles in %s JSON generation", async (flow) => {
      const form = renderForm(flow);
      if (flow === "ipcentre") {
        fireEvent.change(form.getByLabelText(/Region/), { target: { value: "CHI" } });
      }
      fireEvent.click(form.getByRole("button", { name: "Generate MOP" }));

      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
      expectRecipientRoles(payload);
      expect(payload.description).toContain("Replace the specified battery.");
      if (flow === "ipcentre") {
        expect(payload.description).toContain("Region: CHI");
      }
    });

    it.each([false, true])("preserves roles in Firewall multipart generation (upload: %s)", async (upload) => {
      const form = renderForm();
      fireEvent.change(form.getByLabelText("Change Type"), { target: { value: "Firewall" } });
      if (upload) {
        fireEvent.change(form.getByLabelText(/Change Form/), {
          target: { files: [new File(["workbook"], "rules.xlsx")] },
        });
      }
      fireEvent.click(form.getByRole("button", { name: "Generate MOP" }));

      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      const body = fetchMock.mock.calls[0][1].body as FormData;
      expect(body).toBeInstanceOf(FormData);
      expectRecipientRoles({
        poc: JSON.parse(String(body.get("poc"))),
        to: JSON.parse(String(body.get("to"))),
        cc: JSON.parse(String(body.get("cc"))),
        bcc: JSON.parse(String(body.get("bcc"))),
        description: String(body.get("description")),
      });
    });

    it("keeps empty Cc and Bcc explicit instead of filling them from contacts", async () => {
      const form = renderForm();
      fireEvent.change(form.getByLabelText("Cc"), { target: { value: "" } });
      fireEvent.change(form.getByLabelText("Bcc"), { target: { value: "" } });
      fireEvent.click(form.getByRole("button", { name: "Generate MOP" }));

      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(payload.cc).toEqual([]);
      expect(payload.bcc).toEqual([]);
      expect(payload.description).toContain("\nCc: None provided\nBcc: None provided");
      expect(payload.description).toContain("do not infer recipients from Point of Contact");
    });

    it("preserves recipient roles when requesting a revised MOP", async () => {
      const form = renderForm();
      fireEvent.click(form.getByRole("button", { name: "Generate MOP" }));
      await waitFor(() => expect(form.getByText(/MOP generated successfully/)).toBeInTheDocument());
      fireEvent.click(form.getByRole("radio", { name: "Modify MOP" }));
      fireEvent.change(form.getByPlaceholderText(/Describe what should change/), {
        target: { value: "Keep recipients separated by role." },
      });
      fireEvent.click(form.getByRole("button", { name: "Submit Feedback and Update" }));

      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(fetchMock.mock.calls[1][0]).toBe("/change-management/mop-feedback");
      expectRecipientRoles(JSON.parse(fetchMock.mock.calls[1][1].body));
    });
  });

  it.skip("enables Generate MOP only after required fields are provided", () => {
    render(<ChangeRequestUI />);

    const generateButton = screen.getByRole("button", { name: "Generate MOP" });
    expect(generateButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Change Summary"), { target: { value: "DNS update" } });
    fireEvent.change(screen.getByLabelText("Change Body"), { target: { value: "Update DNS records" } });
    fireEvent.change(screen.getByLabelText("Point of Contact"), { target: { value: "NOC Team" } });

    expect(generateButton).toBeEnabled();
  });
});