import { useQuery, useMutation, UseQueryOptions, UseMutationOptions } from '@tanstack/react-query';
import { useState, useEffect, useRef } from 'react';
import { ErrorHandler } from '@disconnect/utils/errorHandler';

/**
 * Enhanced useQuery hook with error state tracking and optional toast.
 * Returns `displayError` for inline rendering and `clearError` to dismiss.
 */
export function useQueryWithError<TData = unknown, TError = unknown>(
  options: UseQueryOptions<TData, TError> & {
    showToastOnError?: boolean;
  }
) {
  const [dismissedError, setDismissedError] = useState<TError | null>(null);
  const lastErrorRef = useRef<TError | null>(null);
  const { showToastOnError = false, ...queryOptions } = options;

  const query = useQuery(queryOptions);
  const displayError = query.error && query.error !== dismissedError
    ? ErrorHandler.formatError(query.error)
    : null;

  useEffect(() => {
    if (query.error && query.error !== lastErrorRef.current) {
      lastErrorRef.current = query.error;

      if (showToastOnError) {
        const queryKey = Array.isArray(options.queryKey) ? options.queryKey[0] : 'Data fetch';
        ErrorHandler.handleApiError(query.error, queryKey as string);
      }
    }

    if (!query.error) {
      lastErrorRef.current = null;
    }
  }, [query.error, showToastOnError, options.queryKey]);

  return {
    ...query,
    displayError,
    clearError: () => {
      setDismissedError(query.error ?? null);
    },
  };
}

/**
 * Enhanced useMutation hook with error state tracking and optional toast.
 */
export function useMutationWithError<TData = unknown, TError = unknown, TVariables = unknown>(
  options: UseMutationOptions<TData, TError, TVariables> & {
    showToastOnError?: boolean;
  }
) {
  const [displayError, setDisplayError] = useState<ReturnType<typeof ErrorHandler.formatError> | null>(null);
  const { showToastOnError = false, ...mutationOptions } = options;

  const mutation = useMutation({
    ...mutationOptions,
    onError: (...args) => {
      const [error] = args;
      setDisplayError(ErrorHandler.formatError(error));

      if (showToastOnError) {
        ErrorHandler.handleApiError(error, 'Operation');
      }

      (mutationOptions.onError as (...a: typeof args) => void)?.(...args);
    },
    onSuccess: (...args) => {
      setDisplayError(null);
      (mutationOptions.onSuccess as (...a: typeof args) => void)?.(...args);
    },
  });

  return {
    ...mutation,
    displayError,
    clearError: () => setDisplayError(null),
  };
}