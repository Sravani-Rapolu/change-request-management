// ── Agent Manifest Types ──────────────────────────────────────────────────────

export interface AgentListItem {
  id: string;
  name: string;
  display_name: string;
  description?: string;
  version?: string;
  source_file?: string;
  entry_function?: string;
}

export interface RetryPolicy {
  maxAttempts: number;
  backoffStrategy: string;
  retryOn?: string[];
}

export interface WorkflowNode {
  id: string;
  name: string;
  label: string;
  stepIndex: number;
  description: string;
  inputs: string[];
  outputs: string[];
  tool: string;
  toolSource: string;
  retryPolicy: RetryPolicy;
  onSuccess: string;
  onFailure: string;
  note?: string;
}

export interface StateField {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

export interface WorkflowEdge {
  from: string;
  condition: string;
  to: string;
}

export interface AgentManifest {
  version: string;
  agent: {
    id: string;
    name: string;
    description: string;
    sourceFile: string;
    entryFunction: string;
  };
  state: {
    schema: string;
    fields: StateField[];
  };
  nodes: WorkflowNode[];
  workflow: {
    entryNode: string;
    routing: string;
    edges: WorkflowEdge[];
  };
  processSteps: { step: number; name: string; description: string; inputFrom: string }[];
  rules: { id: string; category: string; rule: string }[];
  guardrails: { id: string; description: string }[];
  coverage: { inScope: string[]; outOfScope: string[] };
  dependencies: {
    downstreamAgents: string[];
    mcpTools: string[];
    databases: string[];
    envVars: string[];
  };
}
