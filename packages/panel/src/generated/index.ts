// Codegen runtime for generated Panel pages. This subpath
// (`@kwivajs/panel/generated`) is written by `kwiva panel:build`; app code does
// not import it directly.

export { createGeneratedPage } from "./generated";
export type { GeneratedKind } from "./generated";
export {
  ResourceCreatePage,
  ResourceEditPage,
  ResourceForm,
} from "./resource-form";
export type { FormField, ResourceFormProps } from "./resource-form";
