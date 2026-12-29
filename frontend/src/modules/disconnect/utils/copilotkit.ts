import { authFetch } from "@disconnect/utils/httpClient";

export const checkCopilotKitConnection = async (): Promise<boolean> => {
  try {
    const response = await authFetch("/api/copilotkit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ method: "info" }),
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch CopilotKit status: ${response.status}`);
    }

    const data = response.ok ? true : null;
    return data || false;
  } catch (error) {
    console.error("Error checking CopilotKit connection:", error);
    return false;
  }
};