// @kwiva/data — REST domain: route specs + pagination.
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
