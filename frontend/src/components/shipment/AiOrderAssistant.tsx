import { useEffect, useRef, useState } from 'react'
import { ApiError, type ParsedShipmentAI } from '../../lib/api'
import { VEHICLE_LABEL, num } from '../../lib/format'
import { searchAreaPoint } from '../../lib/geocode'
import { supabase } from '../../lib/supabase'
import type { Point } from '../../types/pricing'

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

      const parsed = data as ParsedShipmentAI

      setStep('geocoding')
      const unmatchedAreas: string[] = []
      let pickupPoint: Point | null = null
      let dropoffPoint: Point | null = null

      if (parsed.pickup_area) {
        const hit = await searchAreaPoint(parsed.pickup_area)
        if (hit) pickupPoint = hit.point
        else unmatchedAreas.push(`التحميل (${parsed.pickup_area})`)
      }

      if (parsed.dropoff_area) {
        const hit = await searchAreaPoint(parsed.dropoff_area)
        if (hit) dropoffPoint = hit.point
        else unmatchedAreas.push(`التفريغ (${parsed.dropoff_area})`)
      }

      const filled: AiFilledOrder = {
        parsed,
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
