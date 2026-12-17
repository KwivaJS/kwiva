// @kwivajs/mail — mailables: defineMail, transports, string templates.
// Engines (`marked` for markdown) are sealed in their owning folder
// (ADR-0009); `react`/JSX stays sealed to ui/client, so mail templates are
// string-based.
export * from "./mail";
export * from "./transports";
export * from "./templates";
