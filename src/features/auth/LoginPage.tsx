import { type FormEvent, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { brand, demoBusiness } from '@/brand'
import {
  AUTH_GENERIC_LOGIN_MESSAGE,
  AUTH_LOGOUT_UNCONFIRMED_MESSAGE,
  AUTH_SESSION_EXPIRED_MESSAGE,
  AUTH_SESSION_INVALID_MESSAGE,
  validateLoginInput,
} from '@/auth/loginForm'
import { isAuthRequired, loginWithPassword, useAuthSession } from '@/auth/useAuthSession'
import { Button, Checkbox, Field, Input } from '@/components/ui'

export function LoginPage() {
  const auth = useAuthSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [error, setError] = useState('')

  const notice = useMemo(() => {
    if (auth.notice === 'expired') return AUTH_SESSION_EXPIRED_MESSAGE
    if (auth.notice === 'invalid') return AUTH_SESSION_INVALID_MESSAGE
    if (auth.notice === 'logout-failed') return AUTH_LOGOUT_UNCONFIRMED_MESSAGE
    return ''
  }, [auth.notice])

  if (!isAuthRequired()) {
    return <Navigate to="/" replace />
  }

  if (auth.status === 'authenticated') {
    return <Navigate to="/" replace />
  }

  const busy = auth.busy || auth.status === 'logging-out'

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const validation = validateLoginInput(email, password)
    if (validation) {
      setError(validation)
      return
    }
    setError('')
    const result = await loginWithPassword(email, password, { rememberMe })
    if (!result.ok) {
      setError(result.message || AUTH_GENERIC_LOGIN_MESSAGE)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f3f5f9] px-4 py-10" data-login-page>
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgb(15_23_42_/_0.05),0_18px_40px_rgb(15_23_42_/_0.08)] lg:grid-cols-[1.1fr_0.9fr]">
        <div className="hidden bg-indigo-600 px-10 py-12 text-white lg:flex lg:flex-col lg:justify-between">
          <div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-lg font-bold">
              {brand.productInitials}
            </div>
            <h1 className="mt-8 text-3xl font-semibold tracking-tight">{brand.name}</h1>
            <p className="mt-2 text-sm text-indigo-100">{brand.subtitle}</p>
          </div>
          <div>
            <div className="text-sm font-medium text-white">{demoBusiness.name}</div>
            <div className="mt-1 text-xs text-indigo-100">{demoBusiness.legalName}</div>
            <p className="mt-6 max-w-sm text-sm leading-6 text-indigo-100">
              Sign in with your Owner, Supervisor, or Staff account. Access follows the permissions issued by the server.
            </p>
          </div>
        </div>
        <div className="px-6 py-8 sm:px-10 sm:py-12">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">
              {brand.productInitials}
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">{brand.name}</div>
              <div className="text-[11px] text-slate-400">{brand.subtitle}</div>
            </div>
          </div>
          <h2 className="text-xl font-semibold text-slate-900">Sign in</h2>
          <p className="mt-1 text-sm text-slate-500">Use the email and password issued for your account.</p>
          {notice ? (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800" data-login-notice>
              {notice}
            </div>
          ) : null}
          {error ? (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700" data-login-error role="alert">
              {error}
            </div>
          ) : null}
          <form className="mt-6 space-y-4" onSubmit={(event) => void onSubmit(event)} data-login-form>
            <Field label="Email">
              <Input
                type="email"
                name="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={busy}
                placeholder="you@company.com"
                data-login-email
              />
            </Field>
            <Field label="Password">
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={busy}
                  className="pr-11"
                  data-login-password
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 hover:bg-slate-50 hover:text-slate-600"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  data-login-password-toggle
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </Field>
            <div data-login-remember>
              <Checkbox
                checked={rememberMe}
                onChange={setRememberMe}
                label="Remember me for 180 days"
              />
            </div>
            <Button type="submit" className="w-full" disabled={busy} data-login-submit>
              {busy ? <LoaderCircle size={16} className="animate-spin" /> : null}
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
          <div className="mt-6 flex flex-col gap-2 text-center text-sm text-slate-500 sm:flex-row sm:justify-between">
            <Link to="/register" className="font-medium text-indigo-600 hover:text-indigo-500" data-login-register>
              Request access
            </Link>
            <Link to="/forgot-password" className="font-medium text-indigo-600 hover:text-indigo-500" data-login-forgot>
              Forgot password
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
