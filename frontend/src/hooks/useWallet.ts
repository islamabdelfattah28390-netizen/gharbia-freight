import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Wallet, WalletSettings, WalletTransaction } from '../types/db'

const DEFAULT_SETTINGS: WalletSettings = { commissionRate: 0.1, minBalance: -100 }

/** رصيد السائق + آخر العمليات + إعدادات العمولة، مع تحديث لحظي. */
export function useWallet(driverId: string) {
  const [wallet, setWallet] = useState<Wallet | null>(null)
  const [transactions, setTransactions] = useState<WalletTransaction[]>([])
  const [settings, setSettings] = useState<WalletSettings>(DEFAULT_SETTINGS)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    const [w, t, s] = await Promise.all([
      supabase.from('wallets').select('driver_id, balance').eq('driver_id', driverId).maybeSingle(),
      supabase
        .from('wallet_transactions')
        .select('id, type, amount, balance_after, note, created_at')
        .eq('driver_id', driverId)
        .order('created_at', { ascending: false })
        .limit(10),
      supabase.from('app_settings').select('key, value'),
    ])

    if (!w.error) setWallet((w.data as Wallet | null) ?? null)
    if (!t.error) setTransactions((t.data ?? []) as WalletTransaction[])
    if (!s.error && s.data) {
      const map: Record<string, number> = {}
      for (const row of s.data as { key: string; value: number }[]) {
        map[row.key] = Number(row.value)
      }
      setSettings({
        commissionRate: map.commission_rate ?? DEFAULT_SETTINGS.commissionRate,
        minBalance: map.min_wallet_balance ?? DEFAULT_SETTINGS.minBalance,
      })
    }
    setLoading(false)
  }, [driverId])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void refresh(), 300)
    }

    void refresh()

    const channel = supabase
      .channel(`wallet-${driverId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets' }, schedule)
      .subscribe()

    return () => {
      clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [refresh, driverId])

  // الحظر: الرصيد وصل للحد الأدنى (-100 افتراضياً) أو أقل
  const blocked = wallet ? wallet.balance <= settings.minBalance : false

  return { wallet, transactions, settings, blocked, loading, refresh }
}