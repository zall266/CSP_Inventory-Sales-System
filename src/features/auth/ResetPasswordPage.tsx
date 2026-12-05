import { type FormEvent, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { LoaderCircle } from 'lucide-react'
import { brand } from '@/brand'
import { AUTH_GENERIC_RESET_MESSAGE, validateResetInput } from '@/auth/loginForm'
import { isAuthRequired, useAuthSession } from '@/auth/useAuthSession'
import { postIdentityAction } from '@/api/identityApi'
import { Button, Field, Input } from '@/components/ui'

export function ResetPasswordPage() {
  const auth = useAuthSession()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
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
    const validation = validateResetInput(email, code)
    if (validation) {
      setError(validation)
      return
    }
    setError('')
    setBusy(true)
    const result = await postIdentityAction('auth.resetPassword', {
      email: email.trim(),
      code: code.trim(),
    })
    setBusy(false)
    if (!result.ok) {
      setError(result.error?.message || AUTH_GENERIC_RESET_MESSAGE)
      return
    }
    setDone('If the code was valid, a new password was emailed to you. The previous password no longer works.')
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f3f5f9] px-4 py-10" data-reset-page>
      <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white px-6 py-8 shadow-sm sm:px-8">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">
          {brand.productInitials}
        </div>
        <h2 className="mt-6 text-xl font-semibold text-slate-900">Enter reset code</h2>
        <p className="mt-1 text-sm text-slate-500">Use the code from your email. A new password is emailed after verification. We never show it here.</p>
        {done ? (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800" data-reset-done>
            {done}
          </div>
        ) : null}
        {error ? (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700" data-reset-error role="alert">
            {error}
          </div>
        ) : null}
        <form className="mt-6 space-y-4" onSubmit={(event) => void onSubmit(event)} data-reset-form>
          <Field label="Email">
            <Input type="email" name="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} data-reset-email />
          </Field>
          <Field label="Reset code">
            <Input name="code" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} disabled={busy} data-reset-code />
          </Field>
          <Button type="submit" className="w-full" disabled={busy} data-reset-submit>
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : null}
            {busy ? 'Verifying…' : 'Verify and email new password'}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-500">
          <Link to="/forgot-password" className="font-medium text-indigo-600">
            Request a new code
          </Link>
          {' · '}
          <Link to="/login" className="font-medium text-indigo-600">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
