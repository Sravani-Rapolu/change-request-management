"use client";

import { useState } from "react";

type Props = {
  runId: string | null;
};

export default function AnalysisChat({
  runId,
}: Props) {
  const [messages, setMessages] =
    useState<any[]>([]);

  const [input, setInput] =
    useState("");

  const sendMessage =
    async () => {
      if (!input.trim())
        return;

      setMessages((prev) => [
        ...prev,
        {
          role: "user",
          content: input,
        },
        {
          role: "assistant",
          content:
            "Backend response will appear here.",
        },
      ]);

      setInput("");
    };

  return (
    <div className="rounded-lg border p-6">
      <h2 className="text-xl font-semibold">
        Analysis Assistant
      </h2>

      <div className="mt-4 space-y-3">
        {messages.map(
          (msg, index) => (
            <div
              key={index}
              className="rounded bg-gray-100 p-3"
            >
              {msg.content}
            </div>
          )
        )}
      </div>

      <div className="mt-4 flex gap-2">
        <input
          value={input}
          onChange={(e) =>
            setInput(
              e.target.value
            )
          }
          className="flex-1 rounded border p-3"
          placeholder="Ask about F1 score..."
        />

        <button
          onClick={sendMessage}
          className="rounded bg-blue-600 px-4 py-2 text-white"
        >
          Send
        </button>
      </div>
    </div>
  );
}