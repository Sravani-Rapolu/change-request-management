"use client";

import { useEffect, useState } from "react";

type Props = {
  runId: string | null;
  onCompleted: () => void;
};

export default function ProgressDashboard({
  runId,
  onCompleted,
}: Props) {
  const [progress, setProgress] =
    useState(0);

  useEffect(() => {
    const interval =
      setInterval(() => {
        setProgress((prev) => {
          const next =
            prev + 10;

          if (next >= 100) {
            clearInterval(interval);

            onCompleted();

            return 100;
          }

          return next;
        });
      }, 2000);

    return () =>
      clearInterval(interval);
  }, [onCompleted]);

  return (
    <div className="rounded-lg border p-6">
      <h2 className="text-xl font-semibold">
        Pipeline Running
      </h2>

      <div className="mt-4 h-3 w-full rounded bg-gray-200">
        <div
          className="h-3 rounded bg-green-600"
          style={{
            width: `${progress}%`,
          }}
        />
      </div>

      <p className="mt-2">
        {progress}% Complete
      </p>
    </div>
  );
}