// @kwivajs/testing/boot — the shared app boot seam (ADR-0024).
//
// `bootAppFromRoot` is the single orchestration behind both `kwiva dev`
// and `withApp`; this subpath exists because the glue needs every
// package above the kernel (core+data+http+auth+ui+client+events+jobs
// +mail) and no other package could host it without a graph cycle.
// The `@kwivajs/cli` package depends on this subpath; nothing else
// consumes the barrel's harness functions.
export {
  bootAppFromRoot,
  type BootedRoot,
  type BootAppRootOptions,
} from "./boot-app-root";
export { withBootedApp } from "./with-booted-app";
export { applyConfigSections } from "./config-sections";
