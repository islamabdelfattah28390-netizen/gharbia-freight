import type { QuoteRequest, QuoteResponse } from '../types/pricing'
import { supabase } from './supabase'

const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'

export class ApiError extends Error {}

function extractMessage(body: unknown): string {
  const detail = (body as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length > 0) {
    const msg = (detail[0] as { msg?: string }).msg ?? ''
    return msg.replace(/^Value error, /, '') || 'بيانات الطلب غير صحيحة'
  }
  return 'حصل خطأ غير متوقع'
}

export async function fetchQuote(
  req: QuoteRequest,
  signal: AbortSignal,
): Promise<QuoteResponse> {
  let res: Response
  try {
    res = await fetch(`${API_URL}/api/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
      signal,
    })
  } catch (err) {
    if (signal.aborted) throw err
    throw new ApiError('مش قادر أوصل للسيرفر، تأكد إنه شغال')
  }

  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null)
    throw new ApiError(extractMessage(body))
  }
  return (await res.json()) as QuoteResponse
}

export interface CreateShipmentBody extends QuoteRequest {
  pickup_address: string
  dropoff_address: string
}

export interface ShipmentCreated {
  id: string
  status: string
  distance_km: number
  suggested_price: number
}

export async function createShipment(body: CreateShipmentBody): Promise<ShipmentCreated> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new ApiError('الجلسة منتهية، سجّل دخول تاني')

  let res: Response
  try {
    res = await fetch(`${API_URL}/api/shipments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw new ApiError('مش قادر أوصل للسيرفر، تأكد إنه شغال')
  }

  if (!res.ok) {
    const errBody: unknown = await res.json().catch(() => null)
    throw new ApiError(extractMessage(errBody))
  }
  return (await res.json()) as ShipmentCreated
}