"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface FeedbackModalProps {
  isOpen: boolean;
  feedbackType: "thumbsUp" | "thumbsDown" | null;
  feedbackText: string;
  isSubmitting: boolean;
  ticketId?: string;
  onChangeFeedbackText: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export default function FeedbackModal({
  isOpen,
  feedbackType,
  feedbackText,
  isSubmitting,
  ticketId,
  onChangeFeedbackText,
  onSubmit,
  onClose,
}: FeedbackModalProps) {
  const [mounted, setMounted] = useState(false);
  const [isFeedbackTouched, setIsFeedbackTouched] = useState(false);
  const isFeedbackEmpty = feedbackText.trim().length === 0;
  const showFeedbackError = isFeedbackTouched && isFeedbackEmpty;

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isOpen && !isSubmitting) {
        setIsFeedbackTouched(false);
        onClose();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  const handleClose = () => {
    setIsFeedbackTouched(false);
    onClose();
  };

  if (!mounted || !isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-1000 flex items-center justify-center bg-black/40 p-4">
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-modal-title"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h4 id="feedback-modal-title" className="text-lg font-semibold text-slate-900">
            Feedback
          </h4>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="rounded p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <p className="text-sm text-slate-700">
            You reacted with <strong>{feedbackType === "thumbsUp" ? "👍" : "👎"}</strong>. Please provide additional feedback:
          </p>
          {ticketId && (
            <p className="text-xs text-slate-500">
              Ticket: <span className="font-semibold text-slate-700">#{ticketId}</span>
            </p>
          )}
          <div>
            <label htmlFor="feedback-textarea" className="mb-1 block text-sm font-medium text-slate-800">
              Your feedback <span className="text-red-600">*</span>
            </label>
            <textarea
              id="feedback-textarea"
              value={feedbackText}
              onChange={(event) => onChangeFeedbackText(event.target.value)}
              onBlur={() => setIsFeedbackTouched(true)}
              rows={4}
              placeholder="Please share your thoughts or suggestions..."
              required
              aria-required="true"
              aria-invalid={showFeedbackError}
              disabled={isSubmitting}
              className="w-full resize-y rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-200 disabled:cursor-not-allowed disabled:bg-slate-100"
            />
            {showFeedbackError && (
              <p className="mt-1 text-xs text-red-600">Feedback is required.</p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-5 py-4">
          <button
            type="button"
            onClick={onSubmit}
            disabled={isSubmitting || isFeedbackEmpty}
            className="inline-flex items-center justify-center rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Submitting..." : "Submit Feedback"}
          </button>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
