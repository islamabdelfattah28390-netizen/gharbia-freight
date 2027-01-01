// =====================================================================
// نقلة الذكي (Gharbia Freight) - إشعار السائقين عبر Web Push (Deno Edge Function)
// مطابقة فئات المركبات، الحمولات، وأرصدة المحافظ (> -100)
// =====================================================================

import webpush from "npm:web-push@3.6.7";

interface ShipmentPayload {
  id: string;
  vehicle_type: 'tricycle' | 'quarter_truck' | 'jumbo' | 'heavy';
  cargo_weight_kg?: number;
  suggested_price: number;
  pickup_address: string;
  dropoff_address: string;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  // حماية الـ Webhook: لو WEBHOOK_SECRET مضبوط في Secrets لازم الطلب يبعت نفس القيمة
  const webhookSecret = Deno.env.get("WEBHOOK_SECRET")?.trim();
  if (webhookSecret) {
    const providedSecret = req.headers.get("x-webhook-secret")?.trim();
    if (!providedSecret || providedSecret !== webhookSecret) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  try {
    const payload = await req.json();
    const shipment: ShipmentPayload = payload.record || payload;

    if (!shipment || !shipment.id || !shipment.vehicle_type) {
      return new Response(JSON.stringify({ error: "Invalid shipment payload" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY");
    const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY");
    const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:admin@gharbia-freight.com";

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
      throw new Error("Missing required environment variables for push or Supabase");
    }

    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

    const headers = {
      "apikey": SUPABASE_SERVICE_ROLE_KEY,
      "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    };

    // 1) البحث عن السائقين الذين يمتلكون مركبات مطابقة
    const vehiclesRes = await fetch(
      `${SUPABASE_URL}/rest/v1/vehicles?select=driver_id,vehicle_type,max_load_kg&vehicle_type=eq.${shipment.vehicle_type}`,
      { headers }
    );
    if (!vehiclesRes.ok) throw new Error("Failed to query vehicles");
    const vehicles: Array<{ driver_id: string; vehicle_type: string; max_load_kg: number }> = await vehiclesRes.json();
    if (!vehicles || vehicles.length === 0) {
      return new Response(JSON.stringify({ success: true, notified: 0, message: "No matching vehicles" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }

    const validDriverIds = vehicles
      .filter((v) => !shipment.cargo_weight_kg || v.max_load_kg >= shipment.cargo_weight_kg)
      .map((v) => v.driver_id);

    if (validDriverIds.length === 0) {
      return new Response(JSON.stringify({ success: true, notified: 0, message: "No driver matches cargo load" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }

    // 2) التحقق من أرصدة المحافظ من جدول wallets (استبعاد أي سائق رصيده <= -100)
    const walletsRes = await fetch(
      `${SUPABASE_URL}/rest/v1/wallets?select=driver_id,balance&driver_id=in.(${validDriverIds.join(",")})`,
      { headers }
    );
    let eligibleDriverIds = validDriverIds;
    if (walletsRes.ok) {
      const wallets: Array<{ driver_id: string; balance: number | string }> = await walletsRes.json();
      const blocked = new Set(
        wallets.filter((w) => Number(w.balance) <= -100).map((w) => w.driver_id)
      );
      eligibleDriverIds = validDriverIds.filter((id) => !blocked.has(id));
    }

    if (eligibleDriverIds.length === 0) {
      return new Response(JSON.stringify({ success: true, notified: 0, message: "All drivers blocked by balance" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }

    // 3) جلب اشتراكات الـ Push
    const subsRes = await fetch(
      `${SUPABASE_URL}/rest/v1/push_subscriptions?select=user_id,endpoint,p256dh,auth&user_id=in.(${eligibleDriverIds.join(",")})`,
      { headers }
    );
    if (!subsRes.ok) throw new Error("Failed to fetch subscriptions");
    const subscriptions: Array<{ user_id: string; endpoint: string; p256dh: string; auth: string }> = await subsRes.json();

    if (!subscriptions || subscriptions.length === 0) {
      return new Response(JSON.stringify({ success: true, notified: 0, message: "No subscriptions found" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }

    const notificationPayload = JSON.stringify({
      title: "📦 طلب نقل جديد متاح!",
      body: `من: ${shipment.pickup_address} إلى: ${shipment.dropoff_address} — السعر: ${shipment.suggested_price} ج.م`,
      icon: "/icon.png",
      badge: "/badge.png",
      tag: `shipment-${shipment.id}`,
      url: `/driver`,
    });

    let sentCount = 0;
    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification({
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        }, notificationPayload);
        sentCount++;
      } catch (err: any) {
        console.error("Push failed:", err);
        if (err.statusCode === 410 || err.statusCode === 404) {
          await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(sub.endpoint)}`, {
            method: "DELETE", headers,
          });
        }
      }
    }

    return new Response(JSON.stringify({ success: true, notified: sentCount }), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || "Internal error" }), {
      status: 500, headers: { "Content-Type": "application/json" },
    });
  }
});


