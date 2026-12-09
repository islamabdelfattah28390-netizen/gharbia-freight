import type { ReactNode } from 'react'

interface Props {
  name: string
  roleLabel: string
  onSignOut: () => void
  children?: ReactNode
}

export default function AppHeader({ name, roleLabel, onSignOut, children }: Props) {
  return (
    <header className="flex h-14 items-center justify-between gap-3 bg-emerald-700 px-4 text-white">
      <div className="flex items-center gap-4">
        <span className="text-lg font-bold">نقلة الذكي</span>
        {children}
      </div>
      <div className="flex items-center gap-3 text-sm">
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