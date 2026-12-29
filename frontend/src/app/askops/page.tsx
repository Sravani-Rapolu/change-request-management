"use client";
import { useState } from "react";
import AskOpsContent from "./AskOpsContent";

export default function AskOpsPage() {
  const [config, setConfig] = useState({
    runtimeUrl: "/api/copilotkit/askops",
    agent: "askops-agent",
  });

  const [chatKey, setChatKey] = useState(0);
  const [selectedPath, setSelectedPath] = useState<string[]>(["askops"]);

  return (
    <AskOpsContent
      config={config}
      setConfig={setConfig}
      chatKey={chatKey}
      setChatKey={setChatKey}
      selectedPath={selectedPath}
      setSelectedPath={setSelectedPath}
    />
  );
}

