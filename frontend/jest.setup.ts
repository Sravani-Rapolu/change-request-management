import "@testing-library/jest-dom";
import { TextEncoder, TextDecoder } from "util";

// jsdom doesn't provide these globals; @segment/analytics-node (via CopilotKit) needs them.
if (typeof global.TextEncoder === "undefined") {
  global.TextEncoder = TextEncoder as typeof global.TextEncoder;
}
if (typeof global.TextDecoder === "undefined") {
  global.TextDecoder = TextDecoder as typeof global.TextDecoder;
}

const originalConsoleError = console.error.bind(console);

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation((message, ...args) => {
    const msg = typeof message === "string" ? message : "";
    // Suppress known expected test noise:
    //  1. React act() warnings from async useEffect state updates
    //  2. HTML nesting warnings when testing Next.js root layout
    //  3. Intentional error-path tests that trigger page catch blocks
    //  4. React hydration / deprecation warnings
    if (
      msg.includes("not wrapped in act") ||
      msg.includes("In HTML,") ||
      msg.includes("Failed to fetch") ||
      msg.startsWith("Warning:")
    ) {
      return;
    }
    originalConsoleError(message, ...args);
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});
