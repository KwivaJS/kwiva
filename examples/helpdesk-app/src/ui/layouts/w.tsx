// Mirror file for `/w/**`: layout discovery is path-based, so the workspace
// chrome must be reachable as `layouts/w.tsx`. The implementation lives in
// `workspace.tsx` and is re-exported unchanged.
export { WorkspaceLayout as default, WorkspaceLayout } from "./workspace";
