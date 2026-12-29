import { getNetworkErrorMessage } from './networkMessages';

export interface ApiError {
  message: string;
  status?: number;
  details?: string;
  timestamp: string;
}

export type AppNotificationType = 'error' | 'success' | 'warning' | 'info';

export interface AppNotification {
  type: AppNotificationType;
  message: string;
}

const APP_NOTIFICATION_EVENT = 'app-notification';

function showNotification(type: AppNotificationType, message: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<AppNotification>(APP_NOTIFICATION_EVENT, {
        detail: { type, message },
      })
    );
    return;
  }

  if (type === 'error') {
    console.error(message);
  } else {
    console.log(message);
  }
}

function formatError(error: unknown): ApiError {
  const timestamp = new Date().toISOString();
  const networkMessage = getNetworkErrorMessage(error);

  if (error instanceof Error) {
    return {
      message: networkMessage !== 'An unexpected error occurred. Please try again.'
        ? networkMessage
        : error.message,
      details: error.stack,
      timestamp,
    };
  }

  // Axios error
  if (error && typeof error === 'object' && 'response' in error) {
    const axiosError = error as { response?: { status?: number; data?: { details?: string } }; message?: string };
    return {
      message: networkMessage,
      status: axiosError.response?.status,
      details: axiosError.response?.data?.details ||
        JSON.stringify(axiosError.response?.data) ||
        axiosError.message,
      timestamp,
    };
  }

  // Fetch API errors
  if (error && typeof error === 'object' && 'name' in error) {
    return {
      message: networkMessage,
      details: (error as { message?: string }).message,
      timestamp,
    };
  }

  return {
    message: typeof error === 'string' ? error : networkMessage,
    timestamp,
  };
}

function showError(error: unknown, context?: string) {
  const formattedError = formatError(error);
  const message = context ? `${context}: ${formattedError.message}` : formattedError.message;

  showNotification('error', message);

  if (process.env.NODE_ENV === 'development') {
    console.warn(`[API Error] ${message}`);
  }
}

function showSuccess(message: string) {
  showNotification('success', message);
}

function showWarning(message: string) {
  showNotification('warning', message);
}

function showInfo(message: string) {
  showNotification('info', message);
}

function handleApiError(error: unknown, operation: string) {
  try {
    const formattedError = formatError(error);

    if (formattedError.status === 401 || formattedError.status === 429) {
      showWarning(formattedError.message);
    } else {
      showError(error, operation);
    }
  } catch (handlerError) {
    console.error('Error in handleApiError:', handlerError);
    showNotification('error', `${operation}: An error occurred`);
  }
}

/**
 * Unified error handler module.
 * Prefer `ErrorHandler.formatError(...)` etc. for backward compatibility.
 */
export const ErrorHandler = {
  formatError,
  showError,
  showSuccess,
  showWarning,
  showInfo,
  handleApiError,
};