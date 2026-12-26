import { GoogleGenAI, Type, Schema } from "npm:@google/genai@0.1.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const _SYSTEM_INSTRUCTIONS = `أنت مساعد ذكي لتطبيق «نقلة الذكي» لنقل البضائع داخل محافظة الغربية (مصر) فقط.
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

const shipmentSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    pickup_area: { type: Type.STRING, nullable: true },
    dropoff_area: { type: Type.STRING, nullable: true },
    pickup_address: { type: Type.STRING, nullable: true },
    dropoff_address: { type: Type.STRING, nullable: true },
    vehicle_type: { type: Type.STRING, nullable: true, description: "tricycle | quarter_truck | jumbo" },
    cargo_weight_kg: { type: Type.INTEGER, nullable: true },
    needs_loaders: { type: Type.BOOLEAN },
    summary_ar: { type: Type.STRING },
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

function cleanText(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value.trim();
  return cleaned ? cleaned : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "خدمة الذكاء الاصطناعي غير متوفرة (مفتاح API غير موجود)" }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const text = typeof body.text === "string" ? body.text.trim() : "";

    if (!text || text.length < 3) {
      return new Response(JSON.stringify({ error: "الرجاء كتابة تفاصيل الطلب بشكل واضح" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `${_SYSTEM_INSTRUCTIONS}\n\nرسالة التاجر:\n"${text}"`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-lite",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: shipmentSchema,
        temperature: 0.1,
      },
    });

    const rawText = response.text || "{}";
    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = {};
    }

    const weight = typeof parsed.cargo_weight_kg === "number" && parsed.cargo_weight_kg > 0 ? parsed.cargo_weight_kg : null;
    const vehicle = normalizeVehicle(parsed.vehicle_type, weight);
    const pickup_area = cleanText(parsed.pickup_area);
    const dropoff_area = cleanText(parsed.dropoff_area);
    const pickup_address = cleanText(parsed.pickup_address) || pickup_area;
    const dropoff_address = cleanText(parsed.dropoff_address) || dropoff_area;
    const summary = cleanText(parsed.summary_ar) || "تم استخراج بيانات الطلب بنجاح";

    const result = {
      pickup_area,
      dropoff_area,
      pickup_address,
      dropoff_address,
      vehicle_type: vehicle,
      cargo_weight_kg: weight,
      needs_loaders: Boolean(parsed.needs_loaders),
      summary_ar: summary,
    };

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("parse-order error:", err);
    const msg = err?.message || String(err);
    let status = 502;
    let userMsg = "مقدرتش أفهم الرسالة دلوقتي، جرّب تكتبها بشكل أوضح أو املأ الطلب يدوياً";
    if (msg.includes("429") || msg.includes("quota") || msg.includes("rate")) {
      status = 429;
      userMsg = "عدد الطلبات زاد دلوقتي، استنى دقيقة وجرّب تاني";
    }
    return new Response(JSON.stringify({ error: userMsg }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
