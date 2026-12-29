import React from "react";

interface ConfirmationModalProps {
  message: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  requireReason?: boolean;
  reason?: string;
  onReasonChange?: (reason: string) => void;
  confirmLabel?: string;
}

const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  message,
  onConfirm,
  onCancel,
  requireReason = false,
  reason = "",
  onReasonChange,
  confirmLabel = "Confirm",
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-lg shadow-lg p-6 w-96">
        <div className="text-gray-800 text-lg mb-4">{message}</div>
        {requireReason && (
          <textarea
            value={reason}
            onChange={(event) => onReasonChange?.(event.target.value)}
            placeholder="Reason for release"
            aria-label="Reason for release"
            rows={3}
            className="w-full mb-4 px-3 py-2 border border-gray-300 rounded text-sm text-gray-800 focus:outline-none focus:border-sky-500"
          />
        )}
        <div className="flex justify-end gap-4">
          <button
            onClick={onCancel}
            className="px-4 py-2 bg-gray-200 text-gray-800 rounded hover:bg-gray-300"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={requireReason && !reason.trim()}
            className="px-4 py-2 bg-emerald-600 text-white rounded hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmationModal;
