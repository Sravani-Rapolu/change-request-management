import React, { useEffect, useState } from "react";
import dashboardAPI, { type TransitionDestination } from "@disconnect/utils/dashboardAPI";

type StatusReasonMode = TransitionDestination;

const CUSTOM_REASON = "__custom__";

interface StatusReasonModalProps {
  mode: StatusReasonMode;
  message: React.ReactNode;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  confirmLabel?: string;
}

const StatusReasonModal: React.FC<StatusReasonModalProps> = ({
  mode,
  message,
  onConfirm,
  onCancel,
  confirmLabel = "Confirm",
}) => {
  const [selectedReason, setSelectedReason] = useState(CUSTOM_REASON);
  const [customReason, setCustomReason] = useState("");
  const [options, setOptions] = useState<string[]>([]);
  const [isLoadingReasons, setIsLoadingReasons] = useState(true);
  const [reasonsError, setReasonsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoadingReasons(true);
    setReasonsError(null);
    setSelectedReason(CUSTOM_REASON);
    setCustomReason("");
    setOptions([]);

    dashboardAPI
      .getTransitionReasons(mode)
      .then((reasons) => {
        if (cancelled) return;
        // Legacy free-text entries are represented by the built-in Custom option.
        const configuredReasons = reasons.filter(
          (reason) => !["other", "others", "custom"].includes(reason.trim().toLowerCase()),
        );
        setOptions(configuredReasons);
      })
      .catch(() => {
        if (cancelled) return;
        setReasonsError("Failed to load reasons. You can still use Custom.");
        setOptions([]);
        setSelectedReason(CUSTOM_REASON);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingReasons(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode]);

  const isCustom = selectedReason === CUSTOM_REASON;
  const trimmedCustom = customReason.trim();
  const resolvedReason = isCustom ? (trimmedCustom || "Custom") : selectedReason;
  const canConfirm = !isLoadingReasons && selectedReason.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-lg shadow-lg p-6 w-96">
        <div className="text-gray-800 text-lg mb-4">{message}</div>

        <label htmlFor="status-reason" className="block text-sm font-medium text-gray-700 mb-1">
          Reason
        </label>
        <select
          id="status-reason"
          value={selectedReason}
          onChange={(event) => setSelectedReason(event.target.value)}
          disabled={isLoadingReasons}
          className="w-full mb-4 px-3 py-2 border border-gray-300 rounded text-sm text-gray-800 bg-white focus:outline-none focus:border-sky-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
        >
          <option value="" disabled>
            {isLoadingReasons ? "Loading reasons..." : "Select a reason"}
          </option>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
          <option value={CUSTOM_REASON}>Custom</option>
        </select>
        {reasonsError && <p className="-mt-3 mb-4 text-xs text-red-600">{reasonsError}</p>}

        {!isLoadingReasons && isCustom && (
          <>
            <label htmlFor="status-reason-custom" className="block text-sm font-medium text-gray-700 mb-1">
              Custom (optional)
            </label>
            <textarea
              id="status-reason-custom"
              value={customReason}
              onChange={(event) => setCustomReason(event.target.value)}
              placeholder="Enter reason"
              aria-label="Custom reason"
              rows={3}
              className="w-full mb-4 px-3 py-2 border border-gray-300 rounded text-sm text-gray-800 focus:outline-none focus:border-sky-500"
            />
          </>
        )}

        <div className="flex justify-end gap-4">
          <button
            onClick={onCancel}
            className="px-4 py-2 bg-gray-200 text-gray-800 rounded hover:bg-gray-300"
          >
            Cancel
          </button>
          <button
            onClick={() => onConfirm(resolvedReason)}
            disabled={!canConfirm}
            className="px-4 py-2 bg-emerald-600 text-white rounded hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default StatusReasonModal;
