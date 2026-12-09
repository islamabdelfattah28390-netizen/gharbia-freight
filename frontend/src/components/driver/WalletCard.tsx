import { TX_LABEL, money, num, shortDate } from '../../lib/format'
import type { Wallet, WalletSettings, WalletTransaction } from '../../types/db'

interface Props {
  wallet: Wallet | null
  transactions: WalletTransaction[]
  settings: WalletSettings
  blocked: boolean
  loading: boolean
}

export default function WalletCard({ wallet, transactions, settings, blocked, loading }: Props) {
  if (loading) {
    return (
      <div className="rounded-2xl bg-white p-4 text-center text-slate-500 shadow-sm">
        جاري تحميل المحفظة…
      </div>
    )
  }

  if (!wallet) {
    return (
      <div className="rounded-2xl bg-white p-4 text-center text-slate-500 shadow-sm">
        مفيش محفظة لحسابك لسه، كلّم إدارة التطبيق
      </div>
    )
  }

  const balance = wallet.balance
  const frame = blocked
    ? 'border-red-400 bg-red-50'
    : balance < 0
      ? 'border-amber-400 bg-amber-50'
      : 'border-emerald-500 bg-emerald-50'
  const amountColor = blocked ? 'text-red-700' : balance < 0 ? 'text-amber-700' : 'text-emerald-700'

  return (
    <section className={`rounded-2xl border-2 p-4 shadow-sm ${frame}`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm text-slate-600">رصيد محفظتك</div>
          <div className={`text-3xl font-bold ${amountColor}`}>
            <span dir="ltr" className="inline-block">
              {money(balance)}
            </span>{' '}
            <span className="text-lg">جنيه</span>
          </div>
        </div>
        <p className="max-w-[55%] text-xs text-slate-600">
          عمولة التطبيق {num(settings.commissionRate * 100, 0)}٪ بتتخصم من محفظتك بعد كل رحلة
          مكتملة
        </p>
      </div>

      {blocked && (
        <div className="mt-3 rounded-xl border border-red-300 bg-white p-3 text-sm font-medium text-red-700">
          رصيدك وصل للحد الأدنى (
          <span dir="ltr" className="inline-block">
            {money(settings.minBalance)}
          </span>{' '}
          جنيه) أو أقل، فمش هتقدر تقبل طلبات جديدة لحد ما تشحن رصيدك. تواصل مع إدارة التطبيق للشحن.
        </div>
      )}

      {!blocked && balance < 0 && (
        <p className="mt-3 text-sm text-amber-800">
          رصيدك بالسالب. قبول الطلبات هيتوقف لما يوصل إلى{' '}
          <span dir="ltr" className="inline-block">
            {money(settings.minBalance)}
          </span>{' '}
          جنيه.
        </p>
      )}

      {transactions.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-bold text-slate-700">آخر العمليات</summary>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl bg-white text-sm">
            {transactions.map((t) => (
              <li key={t.id} className="flex items-center justify-between p-2.5">
                <div>
                  <div className="font-medium">{TX_LABEL[t.type]}</div>
                  <div className="text-xs text-slate-500">{shortDate(t.created_at)}</div>
                </div>
                <div className="text-end">
                  <div
                    dir="ltr"
                    className={`font-bold ${t.amount < 0 ? 'text-red-600' : 'text-emerald-600'}`}
                  >
                    {t.amount < 0 ? '' : '+'}
                    {money(t.amount)}
                  </div>
                  <div className="text-xs text-slate-500">
                    الرصيد:{' '}
                    <span dir="ltr" className="inline-block">
                      {money(t.balance_after)}
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}