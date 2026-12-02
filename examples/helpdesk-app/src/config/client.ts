// Browser-safe client config — plain data, no framework runtime imports.
// The generated client entry imports this file, so it must stay engine-free.
export default {
  /** Display name used by client-side chrome. */
  appName: "Help Desk",
  /** Origin used to build absolute URLs; env-independent literal here. */
  baseUrl: "http://localhost",
  /** Prefix for all API calls made by the typed client. */
  apiBase: "/api",
} as const;
