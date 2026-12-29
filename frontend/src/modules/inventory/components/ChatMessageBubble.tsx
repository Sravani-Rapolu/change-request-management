"use client";

import { memo, useEffect, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Bot, User } from "lucide-react";

// Raw HTML is not enabled, so model output is rendered as escaped text.
const markdownComponents: Components = {
  p: ({ children }) => <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="my-1.5 list-disc space-y-0.5 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="my-1.5 list-decimal space-y-0.5 pl-5">{children}</ol>,
  h1: ({ children }) => <h3 className="mb-1 mt-2 text-sm font-bold">{children}</h3>,
  h2: ({ children }) => <h3 className="mb-1 mt-2 text-sm font-bold">{children}</h3>,
  h3: ({ children }) => <h4 className="mb-1 mt-2 text-xs font-bold">{children}</h4>,
  strong: ({ children }) => <strong className="font-semibold text-slate-900">{children}</strong>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline">
      {children}
    </a>
  ),
  code: ({ children, className }) =>
    className ? (
      <code className={`${className} block`}>{children}</code>
    ) : (
      <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-rose-600">{children}</code>
    ),
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-slate-100">{children}</pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-2 border-slate-300 pl-3 text-slate-600">{children}</blockquote>
  ),
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full text-left text-[11px]">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-slate-50 text-slate-600">{children}</thead>,
  th: ({ children }) => <th className="border-b border-slate-200 px-2 py-1.5 font-semibold">{children}</th>,
  td: ({ children }) => <td className="border-b border-slate-100 px-2 py-1.5">{children}</td>,
};

function ChatMessageBubble({
  role,
  content,
  streaming = false,
}: {
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
}) {
  const [visibleContent, setVisibleContent] = useState(() =>
    streaming ? "" : content,
  );
  const latestContentRef = useRef(content);

  useEffect(() => {
    latestContentRef.current = content;
    if (!streaming) setVisibleContent(content);
  }, [content, streaming]);

  useEffect(() => {
    if (!streaming) return;

    const timer = window.setInterval(() => {
      setVisibleContent((visible) => {
        const latest = latestContentRef.current;
        return latest.slice(0, Math.min(visible.length + 2, latest.length));
      });
    }, 16);

    return () => window.clearInterval(timer);
  }, [streaming]);

  if (role === "user") {
    return (
      <div className="flex justify-end gap-2">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-slate-900 px-3 py-2 text-xs leading-5 text-white">
          {content}
        </div>
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600">
          <User size={14} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-2">
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
        <Bot size={14} />
      </div>
      <div className="min-w-0 max-w-[90%] rounded-2xl rounded-tl-md border border-slate-200 bg-white px-3 py-2 text-xs leading-5 text-slate-700 shadow-sm">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
          {streaming ? visibleContent : content}
        </ReactMarkdown>
        {streaming && (
          <span className="ml-0.5 inline-block h-3 w-1.5 animate-pulse bg-emerald-600 align-middle" />
        )}
      </div>
    </div>
  );
}

export default memo(ChatMessageBubble);
