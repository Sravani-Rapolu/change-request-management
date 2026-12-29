import type { Snapshot } from "@modules/inventory/types/imageAnalyzer";

interface Props {
  snapshot: Snapshot;
  onStartNewAnalysis: () => void;
}

export default function EndedDashboard({
  snapshot,
  onStartNewAnalysis,
}: Props) {
  return (
    <div className="rounded-lg border p-6">
      <h2>Pipeline Ended</h2>

      <button
        onClick={onStartNewAnalysis}
        className="mt-4 rounded bg-blue-600 px-4 py-2 text-white"
      >
        Start New Analysis
      </button>
    </div>
  );
}