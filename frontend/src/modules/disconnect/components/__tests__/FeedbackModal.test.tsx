import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import FeedbackModal from "../FeedbackModal";

function renderModal(overrides: Partial<React.ComponentProps<typeof FeedbackModal>> = {}) {
  const props: React.ComponentProps<typeof FeedbackModal> = {
    isOpen: true,
    feedbackType: "thumbsUp",
    feedbackText: "",
    isSubmitting: false,
    onChangeFeedbackText: jest.fn(),
    onSubmit: jest.fn(),
    onClose: jest.fn(),
    ...overrides,
  };
  return { props, ...render(<FeedbackModal {...props} />) };
}

describe("FeedbackModal", () => {
  it("renders nothing when isOpen is false", () => {
    const { container } = renderModal({ isOpen: false });
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the thumbs-up emoji reaction text", () => {
    renderModal({ feedbackType: "thumbsUp" });
    expect(screen.getByText("👍")).toBeInTheDocument();
  });

  it("shows the thumbs-down emoji reaction text", () => {
    renderModal({ feedbackType: "thumbsDown" });
    expect(screen.getByText("👎")).toBeInTheDocument();
  });

  it("shows the ticket id when provided", () => {
    renderModal({ ticketId: "TKT-1" });
    expect(screen.getByText("#TKT-1")).toBeInTheDocument();
  });

  it("calls onChangeFeedbackText when typing in the textarea", () => {
    const { props } = renderModal();
    fireEvent.change(screen.getByLabelText(/Your feedback/), { target: { value: "great" } });
    expect(props.onChangeFeedbackText).toHaveBeenCalledWith("great");
  });

  it("shows a validation error after blurring an empty textarea", () => {
    renderModal({ feedbackText: "" });
    fireEvent.blur(screen.getByLabelText(/Your feedback/));
    expect(screen.getByText("Feedback is required.")).toBeInTheDocument();
  });

  it("disables the submit button while feedback is empty", () => {
    renderModal({ feedbackText: "" });
    expect(screen.getByText("Submit Feedback")).toBeDisabled();
  });

  it("enables the submit button and calls onSubmit when feedback is present", () => {
    const { props } = renderModal({ feedbackText: "some text" });
    const submitButton = screen.getByText("Submit Feedback");
    expect(submitButton).not.toBeDisabled();
    fireEvent.click(submitButton);
    expect(props.onSubmit).toHaveBeenCalled();
  });

  it("shows 'Submitting...' while isSubmitting is true", () => {
    renderModal({ isSubmitting: true, feedbackText: "text" });
    expect(screen.getByText("Submitting...")).toBeInTheDocument();
  });

  it("calls onClose when the close (X) button is clicked", () => {
    const { props } = renderModal();
    fireEvent.click(screen.getByLabelText("Close"));
    expect(props.onClose).toHaveBeenCalled();
  });

  it("calls onClose when the Cancel button is clicked", () => {
    const { props } = renderModal();
    fireEvent.click(screen.getByText("Cancel"));
    expect(props.onClose).toHaveBeenCalled();
  });

  it("calls onClose on Escape key when not submitting", () => {
    const { props } = renderModal();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(props.onClose).toHaveBeenCalled();
  });

  it("does not call onClose on Escape key while submitting", () => {
    const { props } = renderModal({ isSubmitting: true });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(props.onClose).not.toHaveBeenCalled();
  });
});
