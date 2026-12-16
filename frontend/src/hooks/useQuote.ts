import { useEffect, useState } from 'react'
import { fetchQuote } from '../lib/api'
import type { QuoteRequest, QuoteResponse } from '../types/pricing'

export function useQuote(request: QuoteRequest | null) {
  const [data, setData] = useState<QuoteResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!request) {
      setData(null)
      setError(null)
      return
    }

    const ctrl = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      setError(null)
      try {
        const quote = await fetchQuote(request, ctrl.signal)
        setData(quote)
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError('تعذر حساب السعر حالياً، حاول مرة أخرى')
        }
      } finally {
        setLoading(false)
      }
    }, 350)

    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [request])

  return { data, loading, error }
}
