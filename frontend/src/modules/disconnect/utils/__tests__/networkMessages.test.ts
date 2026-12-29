import { getNetworkErrorMessage, NETWORK_MESSAGES } from "../networkMessages";

describe("getNetworkErrorMessage", () => {
  it.each([
    ["ERR_NETWORK", NETWORK_MESSAGES.CONNECTION_FAILED],
    ["ECONNREFUSED", NETWORK_MESSAGES.CONNECTION_REFUSED],
    ["ETIMEDOUT", NETWORK_MESSAGES.CONNECTION_TIMEOUT],
    ["ENOTFOUND", NETWORK_MESSAGES.DNS_ERROR],
    ["EHOSTUNREACH", NETWORK_MESSAGES.HOST_UNREACHABLE],
    ["ERR_SSL_PROTOCOL_ERROR", NETWORK_MESSAGES.SSL_ERROR],
    ["ERR_CERT_AUTHORITY_INVALID", NETWORK_MESSAGES.CERT_ERROR],
  ])("maps code %s to a user-friendly message", (code, expected) => {
    expect(getNetworkErrorMessage({ code })).toBe(expected);
  });

  it.each([
    [400, NETWORK_MESSAGES.BAD_REQUEST],
    [401, NETWORK_MESSAGES.UNAUTHORIZED],
    [403, NETWORK_MESSAGES.FORBIDDEN],
    [404, NETWORK_MESSAGES.NOT_FOUND],
    [405, NETWORK_MESSAGES.METHOD_NOT_ALLOWED],
    [409, NETWORK_MESSAGES.CONFLICT],
    [429, NETWORK_MESSAGES.TOO_MANY_REQUESTS],
    [500, NETWORK_MESSAGES.INTERNAL_ERROR],
    [502, NETWORK_MESSAGES.BAD_GATEWAY],
    [503, NETWORK_MESSAGES.SERVICE_UNAVAILABLE],
    [504, NETWORK_MESSAGES.GATEWAY_TIMEOUT],
  ])("maps HTTP status %s", (status, expected) => {
    expect(getNetworkErrorMessage({ response: { status } })).toBe(expected);
  });

  it("prioritizes error codes over response status and messages", () => {
    expect(getNetworkErrorMessage({ code: "ERR_NETWORK", response: { status: 500 }, message: "timeout" })).toBe(
      NETWORK_MESSAGES.CONNECTION_FAILED
    );
  });

  it.each([
    ["network unavailable", NETWORK_MESSAGES.NETWORK_ERROR],
    ["connection reset", NETWORK_MESSAGES.NETWORK_ERROR],
    ["request timeout", NETWORK_MESSAGES.CONNECTION_TIMEOUT],
    ["the server refused access", NETWORK_MESSAGES.CONNECTION_REFUSED],
    ["resource not found", NETWORK_MESSAGES.NOT_FOUND],
  ])("maps message content %s", (message, expected) => {
    expect(getNetworkErrorMessage({ message })).toBe(expected);
  });

  it("uses a custom server message when no known mapping applies", () => {
    expect(getNetworkErrorMessage({ response: { data: { message: "Custom failure" } } })).toBe("Custom failure");
  });

  it("returns the unknown fallback for null, empty, and unmapped errors", () => {
    expect(getNetworkErrorMessage(null)).toBe(NETWORK_MESSAGES.UNKNOWN_ERROR);
    expect(getNetworkErrorMessage({})).toBe(NETWORK_MESSAGES.UNKNOWN_ERROR);
    expect(getNetworkErrorMessage({ response: { status: 418 } })).toBe(NETWORK_MESSAGES.UNKNOWN_ERROR);
  });
});
