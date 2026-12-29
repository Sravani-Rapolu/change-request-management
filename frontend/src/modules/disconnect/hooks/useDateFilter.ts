import { useState } from 'react';
import { getSelectedWorkflowTypeFromSession } from '@disconnect/utils/validationAndDisconnectConfig';

/**
 * Formats today's date as YYYY-MM-DD.
 */
export function formatToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface DateFilterParams {
  from_date?: string;
  to_date?: string;
  last_no_of_days?: number;
  validation_workflow_type?: string;
}

/**
 * Shared hook for date range filtering across dashboard queue pages.
 * Provides fromDate, toDate, noOfDays state, and computed API params.
 */
export function useDateFilter(defaultDays: number = 30) {
  const [fromDate, setFromDate] = useState<string>(formatToday());
  const [toDate, setToDate] = useState<string>(formatToday());
  const [noOfDays, setNoOfDays] = useState<number | null>(defaultDays);

  const workflowType = getSelectedWorkflowTypeFromSession();

  const apiParams: DateFilterParams =
    noOfDays !== null
      ? { last_no_of_days: noOfDays, validation_workflow_type: workflowType }
      : { from_date: fromDate, to_date: toDate, validation_workflow_type: workflowType };

  const handleFromChange = (val: string) => {
    setFromDate(val);
    if (toDate < val) setToDate(val);
  };

  return {
    fromDate,
    toDate,
    noOfDays,
    workflowType,
    apiParams,
    setFromDate: handleFromChange,
    setToDate,
    setNoOfDays,
  };
}
