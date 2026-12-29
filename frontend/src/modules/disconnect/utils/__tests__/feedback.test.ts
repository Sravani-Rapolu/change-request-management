jest.mock("../validationAndDisconnectConfig", () => ({
  getProductLineFromNetwork: jest.fn(() => "Green QCC"),
}));

import {
  applyFeedbackToMessageGroup,
  buildFeedbackPayload,
  reapplyFeedbackUI,
} from "../feedback";

describe("feedback utils", () => {
  it("buildFeedbackPayload maps thumbsUp and trims fields", () => {
    const payload = buildFeedbackPayload({
      feedbackType: "thumbsUp",
      feedbackText: "  looks good  ",
      selectedOrderingSystem: "SDP",
      threadId: "thread-1",
      messageId: "msg-1",
      ticketId: "  TKT-1 ",
    });

    expect(payload).toEqual({
      product_line: "Green QCC",
      feedback_type: "like",
      feedback_text: "looks good",
      thread_id: "thread-1",
      message_id: "msg-1",
      ticket_id: "TKT-1",
    });
  });

  it("buildFeedbackPayload maps thumbsDown and omits empty optional fields", () => {
    const payload = buildFeedbackPayload({
      feedbackType: "thumbsDown",
      feedbackText: "needs work",
      selectedOrderingSystem: "SWIFT",
      ticketId: "   ",
    });

    expect(payload).toEqual({
      product_line: "Green QCC",
      feedback_type: "dislike",
      feedback_text: "needs work",
    });
  });

  it("applyFeedbackToMessageGroup disables thumbs controls and appends badge", () => {
    document.body.innerHTML = `
      <div class="copilotKitMessage">
        <div class="copilotKitMessageControls">
          <button class="copilotKitMessageControlButton">A</button>
          <button class="copilotKitMessageControlButton">B</button>
          <button class="copilotKitMessageControlButton">ThumbsUp</button>
          <button class="copilotKitMessageControlButton">ThumbsDown</button>
        </div>
      </div>
    `;

    const group = document.querySelector(".copilotKitMessageControls") as HTMLElement;
    applyFeedbackToMessageGroup(group, "thumbsUp", "TKT-99");

    expect(group.dataset.feedbackSubmitted).toBe("TKT-99");
    expect(group.dataset.feedbackType).toBe("thumbsUp");

    const buttons = group.querySelectorAll<HTMLButtonElement>(".copilotKitMessageControlButton");
    expect(buttons[2].disabled).toBe(true);
    expect(buttons[3].disabled).toBe(true);

    const badge = document.querySelector(".feedback-confirmation-inline");
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toContain("Ticket #TKT-99");
  });

  it("reapplyFeedbackUI reapplies feedback for submitted groups", () => {
    document.body.innerHTML = `
      <div id="root">
        <div class="copilotKitMessage">
          <div class="copilotKitMessageControls" data-feedback-submitted="TKT-22" data-feedback-type="thumbsDown">
            <button class="copilotKitMessageControlButton">A</button>
            <button class="copilotKitMessageControlButton">B</button>
            <button class="copilotKitMessageControlButton">ThumbsUp</button>
            <button class="copilotKitMessageControlButton">ThumbsDown</button>
          </div>
        </div>
      </div>
    `;

    const root = document.getElementById("root") as HTMLElement;
    reapplyFeedbackUI(root);

    const badge = root.querySelector(".feedback-confirmation-inline");
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toContain("Ticket #TKT-22");
  });
});
