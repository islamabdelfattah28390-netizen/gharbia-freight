import { useEffect, useRef, useState } from 'react'
import { inGharbia } from '../../config/gharbia'
import { ApiError, type ParsedShipmentAI } from '../../lib/api'
import { VEHICLE_LABEL, num } from '../../lib/format'
import { searchAreaPoint } from '../../lib/geocode'
import { supabase } from '../../lib/supabase'
import type { Point } from '../../types/pricing'

const MISSING_LOCATIONS_ERROR =
  'من فضلك اكتب مكان التحميل ومكان التفريغ بوضوح (مثال: من طنطا للمحلة الكبرى)'

const OUT_OF_GHARBIA_ERROR =
  'عذراً، الخدمة متاحة حالياً لنقل البضائع داخل محافظة الغربية فقط (طنطا، المحلة، كفر الزيات، زفتى، والمدن المجاورة لها).'

function normalizeArabic(value: string): string {
  return value
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[،,.;:!?()\-_/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// فحص احتياطي في الواجهة لمنع وضع دبابيس على شوارع داخل طنطا تحمل أسماء محافظات أخرى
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
]

function isOutsideGharbiaArea(area: string | null | undefined): boolean {
  if (!area) return false
  const normalized = normalizeArabic(area)
  return OUTSIDE_GHARBIA_PATTERNS.some((re) => re.test(normalized))
}

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  readonly length: number
  [index: number]: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike {
  readonly results: {
    readonly length: number
    [index: number]: SpeechRecognitionResultLike
  }
}

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: SpeechRecognitionEventLike) => void) | null
  onerror: ((e: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export interface AiFilledOrder {
  parsed: ParsedShipmentAI
  pickupPoint: Point | null
  dropoffPoint: Point | null
  unmatchedAreas: string[]
}

interface Props {
  onApply: (data: AiFilledOrder) => void
}

const EXAMPLES = [
  'ربع نقل طن ونص من طنطا للمحلة مع عمال',
  'تروسيكل 200 كيلو داخل كفر الزيات',
  'جامبو 3 طن من زفتى لسمنود',
]

export default function AiOrderAssistant({ onApply }: Props) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [step, setStep] = useState<'idle' | 'parsing' | 'geocoding'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AiFilledOrder | null>(null)

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const speechSupported = getSpeechRecognitionCtor() !== null

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop()
    }
  }, [])

  function toggleVoice() {
    setError(null)
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }

    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      setError('التسجيل الصوتي مش مدعوم في المتصفح ده — اكتب رسالتك هنا')
      return
    }

    const rec = new Ctor()
    rec.lang = 'ar-EG'
    rec.interimResults = true
    rec.continuous = false

    rec.onresult = (event) => {
      let full = ''
      for (let i = 0; i < event.results.length; i += 1) {
        full += event.results[i][0].transcript
      }
      setText(full.trim())
    }

    rec.onerror = (event) => {
      setListening(false)
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setError('اسمح باستخدام المايك من إعدادات المتصفح عشان تتكلم')
      } else if (event.error === 'no-speech') {
        setError('مسمعتش حاجة، جرّب تتكلم تاني أو اكتب الرسالة')
      } else if (event.error !== 'aborted') {
        setError('حصلت مشكلة في المايك، جرّب تاني أو اكتب الرسالة')
      }
    }

    rec.onend = () => {
      setListening(false)
    }

    recognitionRef.current = rec
    try {
      rec.start()
      setListening(true)
    } catch {
      setListening(false)
      setError('مش قادر أشغّل المايك دلوقتي، جرّب تاني')
    }
  }

  async function handleAnalyze() {
    const trimmed = text.trim()
    if (trimmed.length < 3) {
      setError('اكتب أو قول تفاصيل رحلتك الأول')
      return
    }

    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
    }

    setError(null)
    setResult(null)
    setStep('parsing')

    try {
      const { data, error: fnError } = await supabase.functions.invoke('parse-order', {
        body: { text: trimmed },
      })

      if (fnError) {
        // Supabase SDK بيرجّع رسالة إنجليزية عامة لما الحالة غير 2xx، فنقرأ رسالة العربي من الـ Response
        let serverMsg = ''
        const ctx = (fnError as { context?: Response }).context
        if (ctx && typeof ctx.json === 'function') {
          try {
            const errJson = (await ctx.json()) as { error?: string }
            if (typeof errJson?.error === 'string') serverMsg = errJson.error
          } catch {
            // تجاهل لو الرد مش JSON
          }
        }
        throw new ApiError(
          serverMsg || 'مقدرتش أفهم الرسالة دلوقتي، جرّب تاني أو املأ الطلب يدوياً',
        )
      }

      if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
        throw new ApiError(data.error)
      }

      const parsed = data as ParsedShipmentAI & { out_of_gharbia?: boolean }
      const pickupArea = parsed.pickup_area?.trim() ?? ''
      const dropoffArea = parsed.dropoff_area?.trim() ?? ''

      // 1) رفض أي مدينة أو محافظة خارج الغربية قبل وضع أي دبابيس على الخريطة
      if (
        parsed.out_of_gharbia === true ||
        isOutsideGharbiaArea(pickupArea) ||
        isOutsideGharbiaArea(dropoffArea)
      ) {
        throw new ApiError(OUT_OF_GHARBIA_ERROR)
      }

      // 2) التحقق من وجود مكان تحميل ومكان تفريغ واضحين قبل المتابعة
      if (!pickupArea || !dropoffArea) {
        throw new ApiError(MISSING_LOCATIONS_ERROR)
      }

      setStep('geocoding')
      const [pickupHit, dropoffHit] = await Promise.all([
        searchAreaPoint(pickupArea),
        searchAreaPoint(dropoffArea),
      ])

      const pickupPoint = pickupHit?.point ?? null
      const dropoffPoint = dropoffHit?.point ?? null

      // التأكد من أن الإحداثيات الناتجة تقع فعلياً داخل حدود محافظة الغربية
      if (
        (pickupPoint && !inGharbia(pickupPoint.lat, pickupPoint.lon)) ||
        (dropoffPoint && !inGharbia(dropoffPoint.lat, dropoffPoint.lon))
      ) {
        throw new ApiError(OUT_OF_GHARBIA_ERROR)
      }

      if (!pickupPoint && !dropoffPoint) {
        throw new ApiError(MISSING_LOCATIONS_ERROR)
      }

      const unmatchedAreas: string[] = []
      if (!pickupPoint) unmatchedAreas.push(`التحميل (${pickupArea})`)
      if (!dropoffPoint) unmatchedAreas.push(`التفريغ (${dropoffArea})`)

      const filled: AiFilledOrder = {
        parsed: {
          ...parsed,
          pickup_area: pickupArea,
          dropoff_area: dropoffArea,
        },
        pickupPoint,
        dropoffPoint,
        unmatchedAreas,
      }
      setResult(filled)
      onApply(filled)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'حصل خطأ غير متوقع، جرّب تاني')
    } finally {
      setStep('idle')
    }
  }

  const busy = step !== 'idle'

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-emerald-600 to-teal-600 p-3.5 font-bold text-white shadow-sm transition hover:from-emerald-700 hover:to-teal-700"
      >
        <span>اطلب بالكتابة أو الصوت ✨</span>
      </button>

      {open && (
        <div className="space-y-3 rounded-2xl border-2 border-emerald-200 bg-emerald-50/70 p-4">
          <p className="text-sm text-emerald-950">
            اكتب جملة واحدة بالعامية أو اتكلم في المايك، وهنملا لك الخريطة ونوع العربية والوزن والعمال
            تلقائياً.
          </p>

          <textarea
            id="ai-order-text"
            name="aiOrderText"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="مثال: عايز عربية ربع نقل تشيل طن ونص أعلاف من ميت حبيش طنطا للمحلة الكبرى ومحتاج عمال تحميل"
            className="w-full rounded-xl border-2 border-emerald-200 bg-white p-3 text-sm outline-none focus:border-emerald-600"
          />

          <div className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => {
                  setText(ex)
                  setError(null)
                }}
                className="rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-xs text-emerald-800 hover:bg-emerald-100"
              >
                {ex}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            {speechSupported && (
              <button
                type="button"
                disabled={busy}
                onClick={toggleVoice}
                className={`rounded-xl px-4 py-3 text-sm font-bold transition disabled:opacity-50 ${
                  listening
                    ? 'animate-pulse bg-red-600 text-white hover:bg-red-700'
                    : 'border-2 border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                {listening ? '⏹ إيقاف' : '🎤 اتكلم'}
              </button>
            )}

            <button
              type="button"
              disabled={busy || text.trim().length < 3}
              onClick={() => void handleAnalyze()}
              className="flex-1 rounded-xl bg-emerald-600 p-3 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:bg-slate-300"
            >
              {step === 'parsing'
                ? 'بنفهم رسالتك…'
                : step === 'geocoding'
                  ? 'بنحدد المناطق على الخريطة…'
                  : 'املأ الطلب تلقائياً ✨'}
            </button>
          </div>

          {!speechSupported && (
            <p className="text-xs text-slate-600">
              التسجيل الصوتي مش مدعوم في المتصفح ده — اكتب رسالتك في المربع فوق.
            </p>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {result && (
            <div className="space-y-1.5 rounded-xl border border-emerald-300 bg-white p-3 text-sm">
              <p className="font-bold text-emerald-800">تم ملء الطلب ✨</p>
              <p className="text-slate-700">{result.parsed.summary_ar}</p>
              <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-slate-600">
                {result.parsed.vehicle_type && (
                  <span>العربية: {VEHICLE_LABEL[result.parsed.vehicle_type]}</span>
                )}
                {result.parsed.cargo_weight_kg && (
                  <span>الوزن: {num(result.parsed.cargo_weight_kg, 0)} كجم</span>
                )}
                {result.parsed.needs_loaders && <span>مع عمال تحميل/تفريغ</span>}
              </div>
              {result.unmatchedAreas.length > 0 && (
                <p className="pt-1 text-xs text-amber-700">
                  مقدرناش نحدد على الخريطة تلقائياً: {result.unmatchedAreas.join('، ')} — اختارها
                  يدوياً على الخريطة.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
