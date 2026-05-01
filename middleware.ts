// Next.js requires the middleware entry point to be named middleware.ts.
// All auth/RBAC logic lives in proxy.ts — re-exported here.
export { default, config } from "@/proxy";
