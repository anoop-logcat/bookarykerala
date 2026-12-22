import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { reportAppError } from "./error-reporting";

describe("application error reporting", () => {
  test("is safe during server rendering and without a diagnostic bridge", () => {
    assert.equal(typeof window, "undefined");
    assert.doesNotThrow(() => reportAppError(new Error("test")));
    Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
    try {
      assert.doesNotThrow(() => reportAppError(new Error("test")));
    } finally {
      Reflect.deleteProperty(globalThis, "window");
    }
  });

  test("preserves error-boundary diagnostics through the existing bridge", () => {
    const error = new Error("boundary test");
    const calls: unknown[][] = [];
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        location: { pathname: "/home" },
        __lovableEvents: { captureException: (...args: unknown[]) => calls.push(args) },
      },
    });
    try {
      reportAppError(error, { boundary: "tanstack_root_error_component" });
      assert.deepEqual(calls, [[error, {
        source: "react_error_boundary",
        route: "/home",
        boundary: "tanstack_root_error_component",
      }, { mechanism: "react_error_boundary", handled: false, severity: "error" }]]);
    } finally {
      Reflect.deleteProperty(globalThis, "window");
    }
  });
});