import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { isTrustedPushEndpoint, sendTrustedPush } from "./push-endpoint";

describe("push destination security", () => {
  test("supports browser-vendor notification services", () => {
    for (const url of [
      "https://fcm.googleapis.com/fcm/send/device",
      "https://updates.push.services.mozilla.com/wpush/v2/device",
      "https://web.push.apple.com/Qdevice",
      "https://wns2-db5p.notify.windows.com/w/?token=device",
    ]) assert.equal(isTrustedPushEndpoint(url), true, url);
  });

  test("blocks arbitrary, local, insecure and lookalike destinations", () => {
    for (const url of [
      "https://attacker.example/collect", "http://fcm.googleapis.com/fcm/send/device",
      "https://127.0.0.1/push", "https://[::1]/push", "https://169.254.169.254/metadata",
      "https://fcm.googleapis.com.attacker.example/push", "https://evilnotify.windows.com/push",
      "https://fcm.googleapis.com@attacker.example/push", "https://user@fcm.googleapis.com/push",
      "https://fcm.googleapis.com:8443/push", "https://fcm.googleapis.com/push#fragment",
      "file:///etc/passwd", "not a URL",
    ]) assert.equal(isTrustedPushEndpoint(url), false, url);
  });

  test("untrusted destinations cannot trigger any outbound request", async () => {
    let called = false;
    const fakeFetch: typeof fetch = async () => { called = true; return new Response(); };
    await assert.rejects(sendTrustedPush("https://attacker.example/collect", { method: "POST" }, fakeFetch));
    assert.equal(called, false);
  });

  test("trusted delivery preserves the payload and refuses redirects", async () => {
    const fakeFetch: typeof fetch = async (input, init) => {
      assert.equal(input, "https://fcm.googleapis.com/fcm/send/device");
      assert.equal(init?.redirect, "error");
      assert.equal(init?.body, "encrypted-message");
      return new Response(null, { status: 201 });
    };
    assert.equal((await sendTrustedPush("https://fcm.googleapis.com/fcm/send/device", {
      method: "POST", body: "encrypted-message", redirect: "follow",
    }, fakeFetch)).status, 201);
  });
});