// @kwivajs/data — REST domain: route specs + pagination.
export { restRoutes, restBasePath } from "./routes";
export type {
  RestRouteSpec,
  RestRequest,
  RestResponse,
  RestMethod,
  RestAction,
  RestAccess,
} from "./routes";
export { parsePagination } from "./pagination";
export { parseRestQuery } from "./parse-rest-query";
export { applyRestQuery } from "./apply-rest-query";
export type {
  RestQueryOptions,
  RestQueryPlan,
  RestCondition,
  QueryOperator,
} from "./parse-rest-query";
export {
  restListQuerySchema,
  restListOutputSchema,
  restSchemas,
} from "./rest-schema";
export type { StructuralSchema } from "./rest-schema";
