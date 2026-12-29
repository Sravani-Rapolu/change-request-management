/**
 * Development mode utilities for better error handling and debugging
 */

export const isDevelopment = process.env.NODE_ENV === 'development';

/**
 * Development-friendly error message wrapper
 */
export const createDevelopmentError = (
  originalError: any, 
  userMessage: string, 
  technicalDetails?: string
) => {
  if (isDevelopment) {
    return new Error(`${userMessage}\n\nDevelopment Details:\n${technicalDetails || JSON.stringify(originalError, null, 2)}`);
  }
  return new Error(userMessage);
};

/**
 * Console logging wrapper that only shows in development
 */
export const devLog = {
  info: (message: string, ...args: any[]) => {
    if (isDevelopment) {
      console.info(`🔍 [DEV] ${message}`, ...args);
    }
  },
  warn: (message: string, ...args: any[]) => {
    if (isDevelopment) {
      console.warn(`⚠️  [DEV] ${message}`, ...args);
    }
  },
  error: (message: string, ...args: any[]) => {
    if (isDevelopment) {
      console.error(`🚨 [DEV] ${message}`, ...args);
    }
  }
};

/**
 * API status helper for development
 */
export const checkApiHealth = async (baseUrl: string = '/api') => {
  if (!isDevelopment) return null;
  
  try {
    const response = await fetch(`${baseUrl}/dashboard/get_status_counts`);
    const isHealthy = response.status < 400;
    
    devLog.info(`API Health Check: ${isHealthy ? '✅ Healthy' : '❌ Issues'}`, {
      status: response.status,
      statusText: response.statusText,
      url: `${baseUrl}/dashboard/get_status_counts`
    });
    
    return { healthy: isHealthy, status: response.status, statusText: response.statusText };
  } catch (error) {
    devLog.error('API Health Check Failed:', error);
    return { healthy: false, error };
  }
};