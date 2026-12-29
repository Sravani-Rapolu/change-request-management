---
name: impact-analysis
description: 'Assess the blast radius of a code change BEFORE implementing it. Use when about to modify, refactor, rename, or delete a function, class, method, config value, schema, API/tool contract, or shared utility; when a change might break callers, tests, or other repos; or when the user asks "what will this affect", "is this safe to change", or requests an impact assessment. Produces a concise pre-change checklist of affected code, risks, and verification steps.'
argument-hint: 'What you intend to change (e.g. "rename validate_commit_date" or "change the tool result schema")'
---

# Impact Analysis (Pre-Change Checklist)

Run this BEFORE editing code. Goal: know what a change touches so nothing breaks silently. Present findings in chat as a short checklist — do not write a report file.

## When to Use
- Modifying, renaming, or deleting a function, class, method, or variable
- Changing a shared utility, config value, environment variable, or constant
- Altering a data schema, DB query result shape, or API/MCP tool contract
- Refactoring code that other modules, tests, or repos depend on
- Any time the user asks "what will this affect?" or "is this safe to change?"

## Procedure

1. **Define the change.** State exactly what will change and the intended behavior after. One or two sentences.

2. **Find all usages.** Locate every reference to the symbol/value being changed.
   - Use `vscode_listCodeUsages` for functions, classes, methods, and typed symbols.
   - Use `grep_search` for strings, config keys, env vars, and dynamic references that static analysis misses.
   - This is a multi-root workspace — search **both** `ent-mcp-hub-core` and `ent-mcp-hub-tool`. A change in one repo can break the other (shared tool contracts, schemas, endpoints).

3. **Classify each usage.**
   - Direct callers (must adapt to signature/behavior change)
   - Tests (may need updating — note them, don't silently break)
   - Docs / config / `tools.yaml` / README references
   - Indirect / dynamic (reflection, string dispatch, JSON keys)

4. **Assess the contract.** For each caller ask:
   - Does the signature, return type/shape, or error contract change?
   - Are there default values, optional args, or nullability assumptions?
   - Does the change alter the success/result/error response format of an MCP tool?

5. **Rate the risk.** Low (isolated, single caller) / Medium (several callers, tests) / High (public contract, cross-repo, schema, or many callers). Flag anything High to the user before proceeding.

6. **List verification steps.** Which tests to run (`pytest` for the affected package), what to re-check manually, and whether callers in the other repo need updating.

## Completion Check
Before implementing, confirm you can answer:
- [ ] Every usage located (both repos searched)?
- [ ] Any public/cross-repo contract or schema affected?
- [ ] Tests that will need updating identified?
- [ ] Risk level stated and High risks surfaced to the user?
- [ ] Verification commands listed?

If all checked, proceed with the change. If a High risk is unresolved, pause and confirm with the user.
