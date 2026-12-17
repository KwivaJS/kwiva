// @kwivajs/http — pipeline domain: ctx, input validation, handle phases,
// error contract. (Engine mounting lives in `server/`.)
export {
  buildCtx,
  parseCookies,
  drainWaitUntil,
  headersRecord,
  splitInput,
} from "./context";
export type { HttpContext, HttpInput } from "./context";
export { validateInput, parsePart } from "./input";
export { compileBeforeHandle } from "./before-handle";
export { compileAfterHandle } from "./after-handle";
export {
  toErrorResponse,
  statusFor,
  registerError,
  error,
  issuesToFields,
} from "./error-map";
export type { ErrorBody, StandardIssue } from "./error-map";
