import type { ReactNode } from 'react'

interface Props {
  name: string
  roleLabel: string
  isAdmin?: boolean
  onOpenAdmin?: () => void
  onSignOut: () => void
  children?: ReactNode
}

export default function AppHeader({
  name,
  roleLabel,
  isAdmin = false,
  onOpenAdmin,
  onSignOut,
  children,
}: Props) {
  return (
    <header className="flex h-14 items-center justify-between gap-3 bg-emerald-700 px-4 text-white">
      <div className="flex items-center gap-3">
        <span className="text-lg font-bold">نقلة الذكي</span>
        {children}
      </div>
      <div className="flex items-center gap-2 text-sm sm:gap-3">
        {isAdmin && onOpenAdmin && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="rounded-lg bg-amber-400 px-3 py-1.5 font-bold text-slate-900 hover:bg-amber-300"
          >
            لوحة الإدارة
          </button>
        )}
        <span className="hidden sm:inline">
          {name} · {roleLabel}
        </span>
        <button
          type="button"
          onClick={onSignOut}
          className="rounded-lg bg-white/15 px-3 py-1.5 font-medium hover:bg-white/25"
        >
          خروج
        </button>
      </div>
    </header>
  )
}