const PRODUCTION_HOST = "orbit-forge-control.vercel.app";

export function getDispatchFunctionName(hostname: string) {
  return hostname === PRODUCTION_HOST
    ? "orbit-forge-dispatch"
    : "orbit-forge-dispatch-staging";
}
