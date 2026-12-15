import { type FormEvent, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { LoaderCircle } from 'lucide-react'
import { brand } from '@/brand'
import { AUTH_GENERIC_FORGOT_MESSAGE, validateForgotInput } from '@/auth/loginForm'
import { isAuthRequired, useAuthSession } from '@/auth/useAuthSession'
import { postIdentityAction } from '@/api/identityApi'
import { Button, Field, Input } from '@/components/ui'

export function ForgotPasswordPage() {
  const auth = useAuthSession()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)

  if (!isAuthRequired()) {
    return <Navigate to="/" replace />
  }

  if (auth.status === 'authenticated') {
    return <Navigate to="/" replace />
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const validation = validateForgotInput(email)
    if (validation) {
      setError(validation)
      return
    }
    setError('')
    setBusy(true)
    const result = await postIdentityAction('auth.forgotPassword', { email: email.trim() })
    setBusy(false)
    if (!result.ok) {
      setError(result.error?.message || AUTH_GENERIC_FORGOT_MESSAGE)
      return
    }
    setDone(AUTH_GENERIC_FORGOT_MESSAGE)
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f3f5f9] px-4 py-10" data-forgot-page>
      <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white px-6 py-8 shadow-sm sm:px-8">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">
          {brand.productInitials}
        </div>
        <h2 className="mt-6 text-xl font-semibold text-slate-900">Forgot password</h2>
        <p className="mt-1 text-sm text-slate-500">Enter the email on your account. We never say whether that email is registered.</p>
        {done ? (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800" data-forgot-done>
            {done}
          </div>
        ) : null}
        {error ? (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700" data-forgot-error role="alert">
            {error}
          </div>
        ) : null}
        <form className="mt-6 space-y-4" onSubmit={(event) => void onSubmit(event)} data-forgot-form>
          <Field label="Email">
            <Input type="email" name="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} data-forgot-email />
          </Field>
          <Button type="submit" className="w-full" disabled={busy} data-forgot-submit>
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : null}
            {busy ? 'Sending…' : 'Send reset code'}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-500">
          Have a code?{' '}
          <Link to="/reset-password" className="font-medium text-indigo-600" data-forgot-reset>
            Enter it here
          </Link>
          {' · '}
          <Link to="/login" className="font-medium text-indigo-600" data-forgot-login>
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
