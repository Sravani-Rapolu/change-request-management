/**
 * Network error message mappings for user-friendly error display
 */
export const NETWORK_MESSAGES = {
  // Connection errors
  CONNECTION_FAILED: 'Unable to connect to server. Please check your internet connection.',
  CONNECTION_REFUSED: 'Server is not responding. The service may be temporarily down.',
  CONNECTION_TIMEOUT: 'Connection timed out. Please check your internet and try again.',
  
  // DNS and host errors
  DNS_ERROR: 'Unable to reach server. Please check the URL and your internet connection.',
  HOST_UNREACHABLE: 'Server unreachable. Please try again later.',
  
  // SSL/Certificate errors
  SSL_ERROR: 'Secure connection failed. Please check your internet settings.',
  CERT_ERROR: 'Security certificate error. Please contact support.',
  
  // HTTP status errors
  BAD_REQUEST: 'Invalid request. Please check your input and try again.',
  UNAUTHORIZED: 'Authentication required. Please sign in again.',
  FORBIDDEN: 'Access denied. You do not have permission for this action.',
  NOT_FOUND: 'Requested resource not found. It may have been moved or deleted.',
  METHOD_NOT_ALLOWED: 'Operation not supported. Please try a different action.',
  CONFLICT: 'Conflict occurred. The resource may have been modified by someone else.',
  TOO_MANY_REQUESTS: 'Too many requests. Please wait a moment before trying again.',
  
  // Server errors  
  INTERNAL_ERROR: 'Server error occurred. Our team has been notified.',
  BAD_GATEWAY: 'Gateway error. Please try again in a few moments.',
  SERVICE_UNAVAILABLE: 'Service temporarily unavailable. Please try again shortly.',
  GATEWAY_TIMEOUT: 'Gateway timeout. The server took too long to respond.',
  
  // General fallbacks
  NETWORK_ERROR: 'Network error occurred. Please check your connection and try again.',
  UNKNOWN_ERROR: 'An unexpected error occurred. Please try again.',
  REQUEST_FAILED: 'Request failed. Please try again later.'
};

export const getNetworkErrorMessage = (error: any): string => {
  if (!error) return NETWORK_MESSAGES.UNKNOWN_ERROR;

  // Check error codes first
  if (error.code) {
    const codeMap: Record<string, string> = {
      ERR_NETWORK: NETWORK_MESSAGES.CONNECTION_FAILED,
      NETWORK_ERROR: NETWORK_MESSAGES.CONNECTION_FAILED,
      ECONNREFUSED: NETWORK_MESSAGES.CONNECTION_REFUSED,
      ERR_CONNECTION_REFUSED: NETWORK_MESSAGES.CONNECTION_REFUSED,
      TIMEOUT: NETWORK_MESSAGES.CONNECTION_TIMEOUT,
      ERR_TIMEOUT: NETWORK_MESSAGES.CONNECTION_TIMEOUT,
      ETIMEDOUT: NETWORK_MESSAGES.CONNECTION_TIMEOUT,
      ENOTFOUND: NETWORK_MESSAGES.DNS_ERROR,
      ERR_NAME_NOT_RESOLVED: NETWORK_MESSAGES.DNS_ERROR,
      EHOSTUNREACH: NETWORK_MESSAGES.HOST_UNREACHABLE,
      ERR_SSL_PROTOCOL_ERROR: NETWORK_MESSAGES.SSL_ERROR,
      ERR_CERT_AUTHORITY_INVALID: NETWORK_MESSAGES.CERT_ERROR,
    };
    if (codeMap[error.code]) return codeMap[error.code];
  }

  // Check HTTP status codes
  if (error.response?.status) {
    const statusMap: Record<number, string> = {
      400: NETWORK_MESSAGES.BAD_REQUEST,
      401: NETWORK_MESSAGES.UNAUTHORIZED,
      403: NETWORK_MESSAGES.FORBIDDEN,
      404: NETWORK_MESSAGES.NOT_FOUND,
      405: NETWORK_MESSAGES.METHOD_NOT_ALLOWED,
      409: NETWORK_MESSAGES.CONFLICT,
      429: NETWORK_MESSAGES.TOO_MANY_REQUESTS,
      500: NETWORK_MESSAGES.INTERNAL_ERROR,
      502: NETWORK_MESSAGES.BAD_GATEWAY,
      503: NETWORK_MESSAGES.SERVICE_UNAVAILABLE,
      504: NETWORK_MESSAGES.GATEWAY_TIMEOUT,
    };
    if (statusMap[error.response.status]) return statusMap[error.response.status];
  }

  // Check error message content
  const message = error.message?.toLowerCase() || '';
  if (message.includes('network') || message.includes('connection')) {
    return NETWORK_MESSAGES.NETWORK_ERROR;
  }
  if (message.includes('timeout') || message.includes('timed out')) {
    return NETWORK_MESSAGES.CONNECTION_TIMEOUT;
  }
  if (message.includes('refused') || message.includes('denied')) {
    return NETWORK_MESSAGES.CONNECTION_REFUSED;
  }
  if (message.includes('not found') || message.includes('404')) {
    return NETWORK_MESSAGES.NOT_FOUND;
  }

  // Custom message from server
  if (error.response?.data?.message) {
    return error.response.data.message;
  }

  // Fallback
  return NETWORK_MESSAGES.UNKNOWN_ERROR;
};