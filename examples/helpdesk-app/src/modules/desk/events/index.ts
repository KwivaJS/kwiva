// Event declarations. Listeners live in `src/app/listeners/` and are attached
// by `defineApp` discovery at boot; importing this barrel no longer mounts them.
export * from "./ticket-created";
export * from "./ticket-commented";
export * from "./ticket-status-changed";
export * from "./ticket-assigned";
export * from "./ticket-priority-changed";
export * from "./attachment-added";
