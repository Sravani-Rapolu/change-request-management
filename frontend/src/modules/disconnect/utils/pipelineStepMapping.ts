/**
 * Dynamic Pipeline Step Handling
 * 
 * No hardcoded mapping — the UI shows whatever step names/IDs the backend sends.
 * Steps are created dynamically from STEP_STARTED events and STATE_SNAPSHOT data.
 * Framework/internal steps (LangGraph, CopilotKit) are filtered out.
 */

import type { PipelineStepStatus } from '@disconnect/store';

export interface PipelineStepDef {
  id: string;
  label: string;
  status: PipelineStepStatus;
}

/**
 * Maps a streaming step name (from STEP_STARTED/STEP_FINISHED events) to a pipeline step ID.
 * Returns null for framework/internal steps that should be ignored.
 * No hardcoded mapping — returns the step name as-is.
 */
export function mapStepNameToPipelineId(stepName: string): string | null {
  if (!stepName) return null;
  const name = stepName.toLowerCase().trim();
  if (isFrameworkStep(name)) return null;
  return name;
}

/**
 * Maps a node key from nodes_progress (check_status response) to a pipeline step ID.
 * No hardcoded mapping — returns the key as-is.
 */
export function mapNodeKeyToPipelineId(nodeKey: string): string | null {
  if (!nodeKey) return null;
  return nodeKey.toLowerCase().trim();
}

/**
 * Maps a STATE_SNAPSHOT result field name to a pipeline step ID
 * by checking if the field name and any observed step ID share a common keyword.
 * Uses bidirectional substring matching so e.g. field "bsd_validation_result"
 * matches observed step "validate_dates" won't match, but "casper_circuit_status"
 * matches "validate_casper" because "casper" appears in both.
 */
export function mapResultFieldToPipelineId(fieldName: string, observedStepIds: string[] = []): string | null {
  if (!fieldName) return null;
  const name = fieldName.toLowerCase().trim();

  for (const stepId of observedStepIds) {
    // Direct: field name contains the full step ID
    if (name.includes(stepId)) return stepId;
    // Reverse: step ID contains the full field name
    if (stepId.includes(name)) return stepId;
  }

  // Word-level matching: split both into keywords and find overlap
  const fieldWords = name.replace(/[_\-]/g, ' ').split(/\s+/).filter(w => w.length > 2);
  for (const stepId of observedStepIds) {
    const stepWords = stepId.replace(/[_\-]/g, ' ').split(/\s+/).filter(w => w.length > 2);
    for (const fw of fieldWords) {
      for (const sw of stepWords) {
        // Skip generic words that would cause false positives
        if (['validation', 'validate', 'result', 'status', 'data', 'check'].includes(fw)) continue;
        if (['validation', 'validate', 'result', 'status', 'data', 'check'].includes(sw)) continue;
        if (fw === sw || fw.includes(sw) || sw.includes(fw)) return stepId;
      }
    }
  }

  return null;
}

/**
 * Finds which observed step ID best matches a given key from previous_nodes_progress.
 * Returns the matching observed step ID, or null if no match.
 * Uses the same bidirectional keyword matching as mapResultFieldToPipelineId.
 */
export function findMatchingObservedStep(nodeKey: string, observedStepIds: string[]): string | null {
  if (!nodeKey) return null;
  const key = nodeKey.toLowerCase().trim();

  // Direct match
  if (observedStepIds.includes(key)) return key;

  // Substring match in either direction
  for (const stepId of observedStepIds) {
    if (key.includes(stepId) || stepId.includes(key)) return stepId;
  }

  // Word-level match
  const keyWords = key.replace(/[_\-]/g, ' ').split(/\s+/).filter(w => w.length > 2);
  for (const stepId of observedStepIds) {
    const stepWords = stepId.replace(/[_\-]/g, ' ').split(/\s+/).filter(w => w.length > 2);
    for (const kw of keyWords) {
      for (const sw of stepWords) {
        if (['validation', 'validate', 'result', 'status', 'data', 'check', 'node'].includes(kw)) continue;
        if (['validation', 'validate', 'result', 'status', 'data', 'check', 'node'].includes(sw)) continue;
        if (kw === sw || kw.includes(sw) || sw.includes(kw)) return stepId;
      }
    }
  }

  return null;
}

/**
 * Checks if a step name is a LangGraph/CopilotKit framework step (not business logic).
 */
export function isFrameworkStep(stepName: string): boolean {
  const name = stepName.toLowerCase().trim();
  return name === 'model' || name === 'tools' || name.startsWith('copilotkitmiddleware.');
}

/**
 * Generates a human-readable label from a step ID by title-casing it.
 * No hardcoded label overrides — the label reflects whatever the backend sends.
 */
export function generateStepLabel(stepId: string): string {
  const raw = stepId
    .replace(/^node_\d*_?/, '') // strip node_ prefix with optional number
    .replace(/[_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return stepId;

  // Preserve well-known acronym casing when the token is itself an acronym.
  const ACRONYMS = new Set(['bsd', 'casper', 'core', 'lims', 'crm', 'api', 'id', 'url']);
  return raw
    .split(' ')
    .map(word => {
      const lower = word.toLowerCase();
      if (ACRONYMS.has(lower)) return lower.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

/**
 * Returns empty — the pipeline is fully dynamic and populated from backend events.
 */
export function getDefaultSteps(): PipelineStepDef[] {
  return [];
}

/**
 * Returns empty — workflow steps are appended dynamically from STEP_STARTED events.
 * The pipeline stays empty until the backend emits its first step, so any change
 * in backend step names/order is automatically reflected in the UI.
 */
export function getDefaultWorkflowSteps(): PipelineStepDef[] {
  return [];
}

/**
 * Builds pipeline steps dynamically from a nodes_progress object.
 * Returns steps in the order they appear — no hardcoded ordering.
 */
export function buildStepsFromNodesProgress(
  nodesProgress: Record<string, { status?: string; timestamp?: string; data?: Record<string, unknown> }>
): PipelineStepDef[] {
  const result: PipelineStepDef[] = [];

  for (const [nodeKey, nodeData] of Object.entries(nodesProgress)) {
    const stepId = mapNodeKeyToPipelineId(nodeKey);
    if (!stepId) continue;

    const status = mapNodeStatusToPipelineStatus(nodeData.status);
    const label = generateStepLabel(stepId);
    result.push({ id: stepId, label, status });
  }

  return result;
}

/**
 * Maps a node status string to a PipelineStepStatus.
 */
export function mapNodeStatusToPipelineStatus(status?: string): PipelineStepStatus {
  if (!status) return 'waiting';
  const s = status.toLowerCase().trim();
  if (s === 'completed' || s === 'passed' || s === 'success') return 'completed';
  if (s === 'failed' || s === 'error' || s === 'failure' || s === 'exception') return 'failed';
  if (s === 'processing' || s === 'in_progress' || s === 'running') return 'processing';
  if (s === 'skipped' || s === 'skip') return 'skipped';
  if (s === 'waiting' || s === 'pending' || s === 'queued') return 'waiting';
  return 'waiting';
}

/**
 * Finds the next step ID in the pipeline order after the given step.
 */
export function getNextStepId(currentStepId: string, steps: { id: string }[]): string | null {
  const idx = steps.findIndex(s => s.id === currentStepId);
  if (idx >= 0 && idx + 1 < steps.length) {
    return steps[idx + 1].id;
  }
  return null;
}
