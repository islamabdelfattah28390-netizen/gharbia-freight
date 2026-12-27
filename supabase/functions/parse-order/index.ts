const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SYSTEM_INSTRUCTIONS = `أنت مساعد ذكي لتطبيق «نقلة الذكي» لنقل البضائع داخل محافظة الغربية (مصر) فقط.
مراكز محافظة الغربية الرئيسية: طنطا، المحلة الكبرى، كفر الزيات، زفتى، السنطة، قطور، بسيون، سمنود.

استخرج بيانات الشحنة من رسالة التاجر بالعامية المصرية بدقة والتزم بالقواعد التالية:
- pickup_area: اسم القرية أو المدينة لنقطة التحميل للبحث على الخريطة (مثال: "ميت حبيش، طنطا" أو "طنطا"). null لو مش مذكور.
- dropoff_area: اسم القرية أو المدينة لنقطة التفريغ للبحث على الخريطة (مثال: "المحلة الكبرى"). null لو مش مذكور.
- pickup_address: وصف قصير وواضح لمكان التحميل كما ذكره التاجر (أو اسم المنطقة لو مفيش تفاصيل). null لو مش مذكور.
- dropoff_address: وصف قصير وواضح لمكان التفريغ كما ذكره التاجر. null لو مش مذكور.
- vehicle_type: اختر قيمة واحدة فقط من الثلاثة:
  * "tricycle" (تروسيكل / مكنة شحن / حمولة خفيفة حتى 500 كجم)
  * "quarter_truck" (ربع نقل / دبابة / بيك اب / سوزوكي / حمولة حتى 1500 كجم)
  * "jumbo" (جامبو / نصف نقل / نقل كبير / ثقيل / حمولة حتى 4000 كجم)
  * لو التاجر ماذكرش نوع العربية، استنتجها من الوزن لو مذكور، وإلا ارجع null.
- cargo_weight_kg: الوزن بالكيلوجرام كعدد صحيح موجب (مثال: "نص طن" = 500، "طن ونص" = 1500، "اتنين طن" = 2000، "ربع طن" = 250). null لو مش مذكور.
- needs_loaders: true لو طلب عمال تحميل أو تفريغ أو تنزيل أو شيالين، وإلا false.
- summary_ar: جملة قصيرة وودودة بالعامية المصرية تلخص اللي فهمته من الطلب (سطر واحد).`;

const SHIPMENT_SCHEMA = {
  type: "OBJECT",
  properties: {
    pickup_area: { type: "STRING", nullable: true },
    dropoff_area: { type: "STRING", nullable: true },
    pickup_address: { type: "STRING", nullable: true },
    dropoff_address: { type: "STRING", nullable: true },
    vehicle_type: {
      type: "STRING",
      nullable: true,
      description: "tricycle | quarter_truck | jumbo",
    },
    cargo_weight_kg: { type: "INTEGER", nullable: true },
    needs_loaders: { type: "BOOLEAN" },
    summary_ar: { type: "STRING" },
  },
  required: ["needs_loaders", "summary_ar"],
};

function normalizeVehicle(raw: string | null | undefined, weightKg: number | null): string | null {
  if (raw) {
    const v = raw.trim().toLowerCase();
    if (v === "tricycle") return "tricycle";
    if (v === "quarter_truck" || v === "pickup") return "quarter_truck";
    if (v === "jumbo" || v === "heavy") return "jumbo";
  }
  if (weightKg !== null && weightKg !== undefined) {
    if (weightKg <= 500) return "tricycle";
    if (weightKg <= 1500) return "quarter_truck";
    return "jumbo";
  }
  return null;
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim();
  return cleaned ? cleaned : null;
}

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY")?.trim();
    if (!apiKey) {
      return jsonResponse(
        { error: "خدمة الذكاء الاصطناعي غير متوفرة (مفتاح GEMINI_API_KEY غير مضبوط)" },
        503,
      );
    }

    const body = await req.json().catch(() => ({}));
    const text = typeof body?.text === "string" ? body.text.trim() : "";

    if (text.length < 3) {
      return jsonResponse({ error: "الرجاء كتابة تفاصيل الطلب بشكل واضح" }, 400);
    }

    // استدعاء Gemini REST API مباشرةً بدون حزم npm لتفادي مشاكل توافق Deno
    const model = Deno.env.get("GEMINI_MODEL")?.trim() || "gemini-3.5-flash-lite";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent`;

    const geminiRes = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: `${SYSTEM_INSTRUCTIONS}\n\nرسالة التاجر:\n"${text}"` }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: SHIPMENT_SCHEMA,
          temperature: 0.1,
        },
      }),
    });

    if (!geminiRes.ok) {
      const errBody = await geminiRes.text();
      console.error("Gemini API error:", geminiRes.status, errBody);

      if (geminiRes.status === 429) {
        return jsonResponse({ error: "عدد الطلبات زاد دلوقتي، استنى دقيقة وجرّب تاني" }, 429);
      }
      if (geminiRes.status === 401 || geminiRes.status === 403) {
        return jsonResponse({ error: "مفتاح الذكاء الاصطناعي غير صالح أو مرفوض" }, 502);
      }
      if (geminiRes.status === 404) {
        return jsonResponse({ error: `موديل الذكاء الاصطناعي (${model}) غير متاح حالياً` }, 502);
      }
      return jsonResponse(
        { error: "مقدرتش أفهم الرسالة دلوقتي، جرّب تكتبها بشكل أوضح أو املأ الطلب يدوياً" },
        502,
      );
    }

    const geminiJson = await geminiRes.json();
    const rawText: string =
      geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";

    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      console.error("Gemini invalid JSON:", rawText);
      return jsonResponse(
        { error: "مقدرتش أفهم الرسالة دلوقتي، جرّب تكتبها بشكل أوضح أو املأ الطلب يدوياً" },
        502,
      );
    }

    const weight =
      typeof parsed.cargo_weight_kg === "number" && parsed.cargo_weight_kg > 0
        ? Math.round(parsed.cargo_weight_kg)
        : null;
    const vehicle = normalizeVehicle(
      typeof parsed.vehicle_type === "string" ? parsed.vehicle_type : null,
      weight,
    );
    const pickup_area = cleanText(parsed.pickup_area);
    const dropoff_area = cleanText(parsed.dropoff_area);
    const pickup_address = cleanText(parsed.pickup_address) || pickup_area;
    const dropoff_address = cleanText(parsed.dropoff_address) || dropoff_area;
    const summary = cleanText(parsed.summary_ar) || "تم استخراج بيانات الطلب بنجاح";

    return jsonResponse({
      pickup_area,
      dropoff_area,
      pickup_address,
      dropoff_address,
      vehicle_type: vehicle,
      cargo_weight_kg: weight,
      needs_loaders: Boolean(parsed.needs_loaders),
      summary_ar: summary,
    });
  } catch (err) {
    console.error("parse-order error:", err);
    return jsonResponse(
      { error: "مقدرتش أفهم الرسالة دلوقتي، جرّب تكتبها بشكل أوضح أو املأ الطلب يدوياً" },
      502,
    );
  }
});
