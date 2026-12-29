import React from "react";
import { render, screen } from "@testing-library/react";

jest.mock("../DisconnectOrderWidget.css", () => ({}), { virtual: true });

import { DisconnectProgress, DisconnectResultCard } from "../DisconnectOrderWidget";

describe("DisconnectProgress", () => {
  it("renders the ticket id when provided", () => {
    render(<DisconnectProgress ticketId="TKT-1" />);
    expect(screen.getByText(/Initiate Disconnect Order — Ticket #TKT-1/)).toBeInTheDocument();
  });

  it("renders without a ticket id", () => {
    render(<DisconnectProgress />);
    expect(screen.getByText("Initiate Disconnect Order")).toBeInTheDocument();
  });
});

describe("DisconnectResultCard", () => {
  it("returns null when the result can't be parsed", () => {
    const { container } = render(<DisconnectResultCard result={"not json"} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the success state with ticket/request id/message", () => {
    render(
      <DisconnectResultCard
        result={JSON.stringify({ status: "SUCCESS", ticket_id: "TKT-1", request_id: "REQ-1", message: "Done" })}
      />
    );
    expect(screen.getByText("Disconnect Successful")).toBeInTheDocument();
    expect(screen.getByText("#TKT-1")).toBeInTheDocument();
    expect(screen.getByText("REQ-1")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
  });

  it("renders the error state with error message and debug info", () => {
    render(
      <DisconnectResultCard
        result={JSON.stringify({
          status: "FAILED",
          error: "Connection timed out",
          ticket_id: "TKT-2",
          ubi_id: "UBI-1",
          debug_info: { failed_node: "check_status", error_type: "TimeoutError" },
        })}
      />
    );
    expect(screen.getByText("Disconnect Failed")).toBeInTheDocument();
    expect(screen.getByText("Connection timed out")).toBeInTheDocument();
    expect(screen.getByText("UBI-1")).toBeInTheDocument();
    expect(screen.getByText("check_status")).toBeInTheDocument();
    expect(screen.getByText("TimeoutError")).toBeInTheDocument();
  });

  it("falls back to details text (stripping numbered list prefixes) when there's no error/message", () => {
    render(
      <DisconnectResultCard
        result={JSON.stringify({ status: "EXCEPTION", details: "1. Something went wrong" })}
      />
    );
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
  });
});
