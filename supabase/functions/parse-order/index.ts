const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MISSING_LOCATIONS_ERROR =
  "من فضلك اكتب مكان التحميل ومكان التفريغ بوضوح (مثال: من طنطا للمحلة الكبرى)";

const OUT_OF_GHARBIA_ERROR =
  "عذراً، الخدمة متاحة حالياً لنقل البضائع داخل محافظة الغربية فقط (طنطا، المحلة، كفر الزيات، زفتى، والمدن المجاورة لها).";

const SYSTEM_INSTRUCTIONS = `أنت مساعد ذكي لتطبيق «نقلة الذكي» لنقل البضائع داخل محافظة الغربية (مصر) فقط.
مراكز محافظة الغربية الثمانية فقط هي:
طنطا، المحلة الكبرى، كفر الزيات، زفتى، السنطة، قطور، بسيون، سمنود — وقراها وتوابعها.

التزم بالقواعد التالية بصرامة شديدة:
1) التحقق من النطاق الجغرافي (out_of_gharbia):
   - لو مكان التحميل أو التفريغ أي محافظة أو مدينة خارج محافظة الغربية (مثل: القاهرة، الجيزة، الإسكندرية، أسوان، الأقصر، المنصورة، الدقهلية، المنوفية، شبين الكوم، بنها، القليوبية، دمنهور، البحيرة، الزقازيق، الشرقية، كفر الشيخ، دمياط، بورسعيد، الإسماعيلية، السويس، الفيوم، بني سويف، المنيا، أسيوط، سوهاج، قنا، شرم الشيخ، الغردقة، مطروح، أكتوبر، ميت غمر، دسوق، إلخ):
     * اجعل out_of_gharbia = true
     * اكتب أسماء المدن كما ذكرها التاجر في pickup_area و dropoff_area ولا تستبدلها بمدن في الغربية أبداً.
   - لو العنوان شارع داخل مدينة في الغربية (مثل "شارع البحر، طنطا" أو "قرية كفر الشيخ سليم، طنطا"): اجعل out_of_gharbia = false.
   - في باقي الحالات اجعل out_of_gharbia = false.

2) التحقق من وضوح الأماكن (pickup_area و dropoff_area):
   - pickup_area: اسم القرية أو المدينة لنقطة التحميل للبحث على الخريطة (مثال: "ميت حبيش، طنطا" أو "طنطا"). اجعلها null لو المستخدم ماذكرش مكان تحميل واضح.
   - dropoff_area: اسم القرية أو المدينة لنقطة التفريغ للبحث على الخريطة (مثال: "المحلة الكبرى"). اجعلها null لو المستخدم ماذكرش مكان تفريغ واضح.
   - لو المستخدم قال "داخل كفر الزيات" أو "في طنطا" فقط كنقل داخلي لنفس المدينة، اكتب المدينة في الحقلين.
   - لو الجملة غامضة زي "محتاج انقل شوية بضاعة بكرة الصبح" بدون أي اسم مكان، ارجع pickup_area = null و dropoff_area = null. لا تخترع أي مدينة أبداً!

3) باقي الحقول:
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
    out_of_gharbia: { type: "BOOLEAN" },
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
  required: ["out_of_gharbia", "needs_loaders", "summary_ar"],
};

// تطبيع النص العربي للمقارنة الدقيقة مع أسماء المحافظات والمدن خارج الغربية
function normalizeArabic(value: string): string {
  return value
    .replace(/[\u064B-\u065F\u0670]/g, "") // إزالة التشكيل
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[،,.;:!?()\-_/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// قائمة محافظات ومدن خارج الغربية (تُفحص على أسماء المناطق المستخرجة لمنع أي false positive)
const OUTSIDE_GHARBIA_PATTERNS: RegExp[] = [
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?قاهره(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?جيزه(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?اسكندريه(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?اسوان(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?اقصر(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?منصوره(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?دقهليه(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?منوفيه(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?شبين\s*الكوم(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?قويسنا(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?بركه\s*السبع(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?بنها(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?قليوبيه(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?دمنهور(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?بحيره(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?زقازيق(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?شرقيه(?:\s|$)/,
  // نستثني قرية "كفر الشيخ سليم" التابعة لطنطا داخل الغربية
  /(?:^|\s)(?:و|ب|ل|لل)?كفر\s*الشيخ(?!\s*سليم)(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?دمياط(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?بور\s*سعيد(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?اسماعيليه(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?سويس(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?فيوم(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?بني\s*سويف(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?منيا(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?اسيوط(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?سوهاج(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?قنا(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?مطروح(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?مرسي\s*مطروح(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?شرم\s*الشيخ(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?غردقه(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?مرسي\s*علم(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?عريش(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?سيناء(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:6\s*)?اكتوبر(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?ميت\s*غمر(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?دسوق(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?شبرا\s*الخيمه(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?حلوان(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?معادي(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?تجمع(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?عبور(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?عاشر\s*من\s*رمضان(?:\s|$)/,
  /(?:^|\s)(?:و|ب|ل|لل)?(?:ال)?سادات(?:\s|$)/,
];

function isOutsideGharbiaArea(area: string | null): boolean {
  if (!area) return false;
  const normalized = normalizeArabic(area);
  return OUTSIDE_GHARBIA_PATTERNS.some((re) => re.test(normalized));
}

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
      return jsonResponse({ error: MISSING_LOCATIONS_ERROR }, 400);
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

    const pickup_area = cleanText(parsed.pickup_area);
    const dropoff_area = cleanText(parsed.dropoff_area);

    // 1) رفض أي مدينة أو محافظة خارج محافظة الغربية
    if (
      parsed.out_of_gharbia === true ||
      isOutsideGharbiaArea(pickup_area) ||
      isOutsideGharbiaArea(dropoff_area)
    ) {
      return jsonResponse({ error: OUT_OF_GHARBIA_ERROR }, 422);
    }

    // 2) التحقق من وجود نقطتي تحميل وتفريغ حقيقيتين وواضحتين
    if (!pickup_area || !dropoff_area) {
      return jsonResponse({ error: MISSING_LOCATIONS_ERROR }, 422);
    }

    const weight =
      typeof parsed.cargo_weight_kg === "number" && parsed.cargo_weight_kg > 0
        ? Math.round(parsed.cargo_weight_kg)
        : null;
    const vehicle = normalizeVehicle(
      typeof parsed.vehicle_type === "string" ? parsed.vehicle_type : null,
      weight,
    );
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
