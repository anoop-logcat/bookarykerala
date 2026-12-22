import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { isTrustedPushEndpoint, sendTrustedPush } from "@/lib/push-endpoint";
import { isStaffAlert } from "@/lib/staff-alerts";

/**
 * Called by the database right after a notification row is inserted.
 * Requires x-push-secret header matching push_dispatch_config. Formerly: no shared secret: the caller only names a notification id, and we push only
 * genuine, fresh (≤10 min), not-yet-pushed notifications to their real owner's
 * devices — so a stranger calling this can at most deliver a real alert once.
 * Returns no personal data.
 */
const Body = z.object({ notification_id: z.string().uuid() });

export const Route = createFileRoute("/api/public/push-dispatch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const given = request.headers.get("x-push-secret") ?? "";
        if (!given) return new Response("unauthorized", { status: 401 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: cfg } = await supabaseAdmin.from("push_dispatch_config").select("secret").eq("id", 1).maybeSingle();
        if (!cfg?.secret || cfg.secret !== given) return new Response("unauthorized", { status: 401 });
        let parsed;
        try { parsed = Body.parse(await request.json()); } catch { return new Response("bad request", { status: 400 }); }
        const jwk = process.env["VAPID_PRIVATE_JWK"];
        if (!jwk) return new Response("not configured", { status: 503 });

        const since = new Date(Date.now() - 10 * 60_000).toISOString();
        // Claim the notification atomically so it is pushed exactly once.
        const { data: claimed } = await supabaseAdmin
          .from("notifications")
          .update({ pushed_at: new Date().toISOString() } as never)
          .eq("id", parsed.notification_id)
          .is("pushed_at", null)
          .gte("created_at", since)
          .select("id, user_id, title, body, link_url, kind")
          .maybeSingle();
        if (!claimed) return Response.json({ ok: true, sent: 0 });
        const n = claimed as { id: string; user_id: string; title: string; body: string | null; link_url: string | null; kind: string };

        const { data: subs } = await supabaseAdmin
          .from("push_subscriptions")
          .select("id, endpoint, p256dh, auth")
          .eq("user_id", n.user_id);
        if (!subs?.length) return Response.json({ ok: true, sent: 0 });

        const { buildPushHTTPRequest } = await import("@pushforge/builder");
        let sent = 0;
        const dead: string[] = [];
        await Promise.all(subs.map(async (s) => {
          if (!isTrustedPushEndpoint(s.endpoint)) return;
          try {
            const req = await buildPushHTTPRequest({
              privateJWK: jwk,
              subscription: { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
              message: {
                payload: { title: n.title, body: n.body ?? "", url: n.link_url ?? "/", tag: `bookary-${n.id}`, urgent: isStaffAlert(n.kind, n.link_url) },
                adminContact: "https://bookary.in",
                options: { ttl: 86400, urgency: "high" },
              },
            });
            const res = await sendTrustedPush(req.endpoint, { method: "POST", headers: req.headers, body: req.body });
            if (res.status === 404 || res.status === 410) dead.push(s.id);
            else if (res.ok) sent++;
          } catch { /* skip this device */ }
        }));
        if (dead.length) await supabaseAdmin.from("push_subscriptions").delete().in("id", dead);
        return Response.json({ ok: true, sent });
      },
    },
  },
});
