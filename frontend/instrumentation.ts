export function register() {
    if (process.env.NEXT_RUNTIME === "nodejs") {
        process.on("unhandledRejection", (reason: unknown) => {
            // Enhanced logging for debugging
            console.error("[instrumentation] Unhandled rejection detected:", {
                reason,
                stack: reason instanceof Error ? reason.stack : undefined,
                cause: typeof reason === "object" && reason !== null ? (reason as { cause?: unknown }).cause : undefined,
            });

            // Gracefully handle ECONNRESET from CopilotKit / LangGraph streaming
            if (
                reason instanceof TypeError &&
                reason.message === "terminated" &&
                typeof reason === "object" && reason !== null && (reason as { cause?: { code?: string } }).cause?.code === "ECONNRESET"
            ) {
                console.warn(
                    "[instrumentation] Suppressed ECONNRESET unhandledRejection from agent stream.",
                    {
                        reason,
                        cause: typeof reason === "object" && reason !== null ? (reason as { cause?: unknown }).cause : undefined,
                    }
                );
                return;
            }

            // Let other rejections surface normally
            console.error("[instrumentation] Unhandled rejection:", reason);
        });
    }
}
