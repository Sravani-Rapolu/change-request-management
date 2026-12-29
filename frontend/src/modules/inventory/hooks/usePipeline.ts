// hooks/usePipeline.ts

import { useState, useEffect } from "react";
import { imageAnalyzerApi } from "../services/imageAnalyzerApi";
export const usePipeline = () => {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadSnapshot = async () => {
    // const response = await imageAnalyzerApi.getSnapshot();
    // setSnapshot(await response.json());
  };

  useEffect(() => {
    const interval = setInterval(loadSnapshot, 2000);

    return () => clearInterval(interval);
  }, []);

  return {
    snapshot,
    loading,
    loadSnapshot,
  };
};
