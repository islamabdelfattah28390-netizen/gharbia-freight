import { useEffect, useState } from 'react'
import { ApiError, fetchQuote } from '../lib/api'
import type { QuoteRequest, QuoteResponse } from '../types/pricing'

/** يطلب السعر من السيرفر أوتوماتيكياً كل ما تتغير البيانات (مع تأخير بسيط وإلغاء الطلب القديم). */
export function useQuote(request: QuoteRequest | null) {
  const [data, setData] = useState<QuoteResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!request) {
      setData(null)
      setError(null)
      setLoading(false)
      return
    }

    const ctrl = new AbortController()
    setLoading(true)
    setError(null)

    const timer = setTimeout(async () => {
      try {
        const res = await fetchQuote(request, ctrl.signal)
        if (ctrl.signal.aborted) return
        setData(res)
      } catch (err) {
        if (ctrl.signal.aborted) return
        setData(null)
        setError(err instanceof ApiError ? err.message : 'حصل خطأ غير متوقع')
      } finally {
        if (!ctrl.signal.aborted) setLoading(false)
      }
    }, 400)

    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [request])

  return { data, loading, error }
}