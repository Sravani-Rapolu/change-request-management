import type { DashboardFeedbackRequest } from "@disconnect/utils/dashboardAPI";
import { getProductLineFromNetwork } from "@disconnect/utils/validationAndDisconnectConfig";

export type FeedbackType = "thumbsUp" | "thumbsDown";

interface BuildFeedbackPayloadInput {
  feedbackType: FeedbackType;
  feedbackText: string;
  selectedOrderingSystem: string;
  threadId?: string;
  messageId?: string;
  ticketId?: string | null;
}

function setThumbsControlsDisabled(group: HTMLElement): void {
  const buttons = group.querySelectorAll<HTMLButtonElement>(".copilotKitMessageControlButton");
  const totalButtons = buttons.length;
  if (totalButtons < 2) return;

  const thumbsUpBtn = buttons[totalButtons - 2];
  const thumbsDownBtn = buttons[totalButtons - 1];
  thumbsUpBtn.disabled = true;
  thumbsDownBtn.disabled = true;
  thumbsUpBtn.style.pointerEvents = "none";
  thumbsDownBtn.style.pointerEvents = "none";
  if (!thumbsUpBtn.classList.contains("active")) thumbsUpBtn.style.opacity = "0.35";
  if (!thumbsDownBtn.classList.contains("active")) thumbsDownBtn.style.opacity = "0.35";
}

function createFeedbackBadge(feedbackType: FeedbackType, ticketId: string): HTMLDivElement {
  const isThumbsUp = feedbackType === "thumbsUp";
  const emoji = isThumbsUp ? "\uD83D\uDC4D" : "\uD83D\uDC4E";
  const bgColor = isThumbsUp ? "#ecfdf5" : "#fef2f2";
  const borderColor = isThumbsUp ? "#bbf7d0" : "#fecaca";
  const textColor = isThumbsUp ? "#065f46" : "#991b1b";
  const ticketLabel = ticketId ? ` — Ticket #${ticketId}` : "";

  const confirmEl = document.createElement("div");
  confirmEl.className = "feedback-confirmation-inline";
  confirmEl.style.cssText = `
    display: flex; align-items: center; gap: 6px;
    margin-top: 8px; padding: 6px 12px;
    background: ${bgColor}; border: 1px solid ${borderColor};
    border-radius: 8px; font-size: 12px; color: ${textColor};
  `;
  confirmEl.innerHTML = `<span style="font-size:14px">${emoji}</span><span style="font-weight:500">Feedback submitted. Thank you!${ticketLabel}</span>`;
  return confirmEl;
}

export function applyFeedbackToMessageGroup(
  group: HTMLElement,
  feedbackType: FeedbackType,
  ticketId: string,
): void {
  group.dataset.feedbackSubmitted = ticketId;
  group.dataset.feedbackType = feedbackType;
  setThumbsControlsDisabled(group);

  const messageEl = group.closest(".copilotKitMessage");
  if (messageEl && !messageEl.querySelector(".feedback-confirmation-inline")) {
    messageEl.appendChild(createFeedbackBadge(feedbackType, ticketId));
  }
}

export function reapplyFeedbackUI(container: HTMLElement): void {
  const submittedGroups = container.querySelectorAll<HTMLElement>(
    ".copilotKitMessageControls[data-feedback-submitted]",
  );
  if (submittedGroups.length === 0) return;

  submittedGroups.forEach((group) => {
    const ticketId = group.dataset.feedbackSubmitted ?? "";
    const feedbackType = group.dataset.feedbackType as FeedbackType | undefined;
    if (!feedbackType) return;

    applyFeedbackToMessageGroup(group, feedbackType, ticketId);
  });
}

export function buildFeedbackPayload({
  feedbackType,
  feedbackText,
  selectedOrderingSystem,
  threadId,
  messageId,
  ticketId,
}: BuildFeedbackPayloadInput): DashboardFeedbackRequest {
  const normalizedTicketId = ticketId == null ? "" : String(ticketId).trim();

  const payload: DashboardFeedbackRequest = {
    product_line: getProductLineFromNetwork(selectedOrderingSystem),
    feedback_type: feedbackType === "thumbsUp" ? "like" : "dislike",
    feedback_text: feedbackText.trim(),
    ...(threadId ? { thread_id: threadId } : {}),
    ...(messageId ? { message_id: messageId } : {}),
    ...(normalizedTicketId ? { ticket_id: normalizedTicketId } : {}),
  };

  return payload;
}