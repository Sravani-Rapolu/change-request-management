"use client";

import { useState } from "react";
import type { DemarcPrediction } from "@/modules/inventory/types";
import inventoryClientService from "@/modules/inventory/services/inventoryClientService";
import { ErrorHandler } from "@/modules/disconnect/utils/errorHandler";
import { Dropzone, ErrorBanner, PageHeader, ResultCard, SubmitButton } from "@/modules/inventory/components/InventoryUI";
import { useInventoryAuthStore } from "@/modules/inventory/store/inventoryAuthStore";
import { validateImageFile } from "@/modules/inventory/utils/imageUpload";

export default function DemarcUpload() {
  const userEmail = useInventoryAuthStore((state) => state.account?.email);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DemarcPrediction | null>(null);

  const handleFileChange = (nextFile: File | null) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setResult(null);
    setError(null);
    if (!nextFile) {
      setFile(null);
      setPreviewUrl(null);
      return;
    }

    const validated = validateImageFile(nextFile);
    if (!validated.file) {
      setError(validated.error);
      setFile(null);
      setPreviewUrl(null);
      return;
    }
    setFile(validated.file);
    setPreviewUrl(URL.createObjectURL(validated.file));
  };

  const handleSubmit = async () => {
    if (!file) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const prediction = await inventoryClientService.predictDemarc(file, userEmail);
      setResult(prediction);
      // Show a success notification in the app (toast)
      try {
        ErrorHandler.showSuccess(
          `DEMARC prediction completed (${prediction.detections?.length ?? 0} detections)`,
        );
      } catch (e) {
        /* ignore */
      }
    } catch (err) {
      const message = (err as Error).message;
      setError(message);
      try {
        ErrorHandler.showError(err, "DEMARC prediction");
      } catch (e) {}
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl p-6">
      <PageHeader title="DEMARC Image Recognition" subtitle="Upload a rack image to run DEMARC object detection." />

      <Dropzone file={file} previewUrl={previewUrl} onFileChange={handleFileChange} />

      <SubmitButton
        label="Run DEMARC prediction"
        loadingLabel="Analyzing..."
        isLoading={isSubmitting}
        disabled={!file}
        onClick={handleSubmit}
      />

      {error && <ErrorBanner message={error} />}

      {result && <ResultCard title="Prediction result" data={result.raw ?? result} />}
    </div>
  );
}
