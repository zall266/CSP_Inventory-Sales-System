import { type ReactNode, useEffect, useSyncExternalStore } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { brand } from '@/brand'
import { AUTH_SESSION_NETWORK_MESSAGE, isPublicAuthPath } from '@/auth/loginForm'
import { restoreSession, retryRestoreSession } from '@/auth/session'
import { isAuthRequired, useAuthSession } from '@/auth/useAuthSession'
import { getWorkspaceSnapshot, subscribeWorkspace } from '@/store/workspaceIsolation'

function SessionSplash({
  message,
  retry,
}: {
  message: string
  retry?: boolean
}) {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-[#f3f5f9] px-4"
      {...(retry ? { 'data-auth-network-error': true } : { 'data-auth-initializing': true })}
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white px-6 py-8 text-center shadow-sm">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">
          {brand.productInitials}
        </div>
        <div className="mt-4 text-sm font-medium text-slate-800">{brand.name}</div>
        <p className="mt-2 text-sm text-slate-500">{message}</p>
        {retry ? (
          <button
            type="button"
            className="mt-5 inline-flex h-10 items-center justify-center rounded-xl bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-500"
            data-auth-retry
            onClick={() => {
              void retryRestoreSession()
            }}
          >
            Try again
          </button>
        ) : null}
      </div>
    </div>
  )
}

function useWorkspaceGate() {
  return useSyncExternalStore(subscribeWorkspace, getWorkspaceSnapshot, getWorkspaceSnapshot)
}

export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuthSession()
  const workspace = useWorkspaceGate()
  const location = useLocation()
  const required = isAuthRequired()
  const onPublicAuth = isPublicAuthPath(location.pathname)

  useEffect(() => {
    if (!required) return
    void restoreSession()
  }, [required])

  if (!required) return children

  if (auth.status === 'initializing' || auth.status === 'logging-out') {
    return <SessionSplash message={auth.status === 'logging-out' ? 'Signing out…' : 'Checking your session…'} />
  }

  if (auth.status === 'network-error') {
    return <SessionSplash message={AUTH_SESSION_NETWORK_MESSAGE} retry />
  }

  if (auth.status !== 'authenticated') {
    if (onPublicAuth) return children
    return <Navigate to="/login" replace />
  }

  if (!workspace.ready) {
    return <SessionSplash message="Loading your workspace…" />
  }

  if (onPublicAuth) {
    return <Navigate to="/" replace />
  }

  return children
}
