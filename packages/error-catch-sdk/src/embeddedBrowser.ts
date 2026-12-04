import { MAX_STACK_TRACE_LENGTH } from "./normalize.js";
import type { FrontendErrorEvent } from "./types.js";
import { isCriticalOperation } from "./operation.js";

/** CefSharp JavascriptObjectRepository rejection. Do not generalize this. */
const CEFSHARP_OBJECT_NOT_FOUND =
  /^Object Not Found Matching Id:\d+(?:, MethodName:\w+, ParamCount:\d+)?$/;

const META_ANDROID_BRIDGE_MESSAGE = "Error invoking postMessage: Java object is gone";
const META_ANDROID_LOGGER_FRAME =
  /^at (?:[\w.$]+ \()?iabjs:\/\/navigation_performance_logger_android:\d+:\d+\)?$/;

/** Known failures in the host browser's injected bridge. */
export function isEmbeddedBrowserBridgeError(
  event: Pick<
    FrontendErrorEvent,
    "source" | "message" | "stackTrace" | "componentStack" | "digest" | "operation"
  >,
): boolean {
  if (
    !["window_error", "unhandled_rejection"].includes(event.source) ||
    event.componentStack ||
    event.digest ||
    isCriticalOperation(event.operation)
  ) return false;
  const message = event.message.trim();
  if (CEFSHARP_OBJECT_NOT_FOUND.test(message)) return true;
  if (event.source !== "window_error" || message !== META_ANDROID_BRIDGE_MESSAGE) return false;

  // Require the entire stack: cropping or unparsed frames could hide storefront code.
  const trace = event.stackTrace;
  if (!trace || trace.length >= MAX_STACK_TRACE_LENGTH) return false;
  const [heading, ...frames] = trace.trim().split(/\r?\n/);
  return heading === `Error: ${message}` && frames.length > 0 &&
    frames.every((frame) => META_ANDROID_LOGGER_FRAME.test(frame.trim()));
}
