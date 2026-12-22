import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { confirmationCallbackError, signupNeedsConfirmation } from "./signup-result";

describe("signup confirmation", () => {
  test("signup without a session waits for email confirmation", () => {
    assert.equal(signupNeedsConfirmation({ session: null }), true);
  });

  test("signup with a session can continue to the app", () => {
    assert.equal(signupNeedsConfirmation({ session: { access_token: "test-session" } }), false);
  });

  test("expired email links show a recovery message in either callback format", () => {
    for (const [query, hash] of [["?error=access_denied&error_code=otp_expired", ""], ["", "#error=access_denied&error_code=otp_expired"]]) {
      assert.match(confirmationCallbackError(query ?? "", hash ?? "") ?? "", /expired or has already been used/);
    }
  });

  test("a normal callback does not show a confirmation failure", () => {
    assert.equal(confirmationCallbackError("?redirect=/profile", ""), null);
  });
});