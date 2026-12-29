// Shared keys for the "Run test" -> AskOps dynamic chat handoff.
export const ASKOPS_SELECTED_AGENT_STORAGE_KEY = "askops-selected-agent";
export const ASKOPS_ORDER_ENTRY_RETURN_SELECTION_KEY = "askops-order-entry-return-selection";
// Dispatched after storing a new selection so AskOps re-reads it even when
// already mounted on /home (same-route navigation doesn't remount the page).
export const ASKOPS_SELECTED_AGENT_EVENT = "askops:selected-agent-changed";
