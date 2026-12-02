import { type ReactNode, useEffect } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { brand } from '@/brand'
import { restoreSession } from '@/auth/session'
import { isAuthRequired, useAuthSession } from '@/auth/useAuthSession'

function SessionSplash({ message }: { message: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f3f5f9] px-4" data-auth-initializing>
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white px-6 py-8 text-center shadow-sm">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">
          {brand.productInitials}
        </div>
        <div className="mt-4 text-sm font-medium text-slate-800">{brand.name}</div>
        <p className="mt-2 text-sm text-slate-500">{message}</p>
      </div>
    </div>
  )
}

export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuthSession()
  const location = useLocation()
  const required = isAuthRequired()
  const onLogin = location.pathname === '/login'

  useEffect(() => {
    if (!required) return
    void restoreSession()
  }, [required])

  if (!required) return children

  if (auth.status === 'initializing' || auth.status === 'logging-out') {
    return <SessionSplash message={auth.status === 'logging-out' ? 'Signing out…' : 'Checking your session…'} />
  }

  if (auth.status !== 'authenticated') {
    if (onLogin) return children
    return <Navigate to="/login" replace />
  }

  if (onLogin) {
    return <Navigate to="/" replace />
  }

  return children
}
