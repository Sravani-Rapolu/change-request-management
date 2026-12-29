import React from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { ApiError } from '@disconnect/utils/errorHandler';

interface ErrorDisplayProps {
  error?: ApiError | null;
  onRetry?: () => void;
  onDismiss?: () => void;
  className?: string;
  variant?: 'inline' | 'banner' | 'modal' | 'simple';
}

export default function ErrorDisplay({ 
  error, 
  onRetry, 
  onDismiss, 
  className = '',
  variant = 'simple'
}: ErrorDisplayProps) {
  if (!error) return null;

  // Simple variant - single line with close button
  if (variant === 'simple') {
    return (
      <div className={`flex items-center justify-between p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm ${className}`}>
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
          <span>{error.message}</span>
        </div>
        <div className="flex items-center gap-2">
          {onRetry && (
            <button
              onClick={onRetry}
              className="p-1 text-red-600 hover:text-red-800 hover:bg-red-100 rounded transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
          {onDismiss && (
            <button
              onClick={onDismiss}
              className="p-1 text-red-500 hover:text-red-700 hover:bg-red-100 rounded transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  }

  const baseClasses = "flex items-start gap-3 p-4 border rounded-lg";
  const variantClasses = {
    inline: "bg-red-50 border-red-200 text-red-800",
    banner: "bg-red-100 border-red-300 text-red-900 shadow-sm",
    modal: "bg-white border-red-300 text-red-900 shadow-lg",
    simple: "bg-red-50 border-red-200 text-red-800" // fallback
  };

  return (
    <div className={`${baseClasses} ${variantClasses[variant]} ${className}`}>
      <AlertTriangle className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
      
      <div className="flex-1 min-w-0">
        <div className="font-semibold mb-1">
          {error.status ? `Error ${error.status}` : 'Error'}
        </div>
        <div className="text-sm mb-2">
          {error.message}
        </div>
        {error.details && (
          <details className="text-xs opacity-75">
            <summary className="cursor-pointer mb-1">Show details</summary>
            <pre className="whitespace-pre-wrap font-mono text-xs bg-red-100 p-2 rounded mt-1">
              {error.details}
            </pre>
          </details>
        )}
        <div className="text-xs opacity-60 mt-1">
          {new Date(error.timestamp).toLocaleString()}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {onRetry && (
          <button
            onClick={onRetry}
            className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-100 hover:bg-red-200 rounded-md transition-colors"
          >
            <RefreshCw className="w-3 h-3" />
            Retry
          </button>
        )}
        {onDismiss && (
          <button
            onClick={onDismiss}
            className="p-1 text-red-400 hover:text-red-600 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

// Hook for query error handling
export function useQueryErrorHandler() {
  return {
    onError: (error: unknown) => {
      console.error('Query error:', error);
      // Could add toast notification here if needed
    }
  };
}