import { type FormEvent, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { LoaderCircle } from 'lucide-react'
import { brand, demoBusiness } from '@/brand'
import { AUTH_GENERIC_REGISTER_MESSAGE, validateRegisterInput } from '@/auth/loginForm'
import { isAuthRequired, useAuthSession } from '@/auth/useAuthSession'
import { postIdentityAction } from '@/api/identityApi'
import { Button, Field, Input, Textarea } from '@/components/ui'

export function RegisterPage() {
  const auth = useAuthSession()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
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
    const validation = validateRegisterInput(name, email)
    if (validation) {
      setError(validation)
      return
    }
    setError('')
    setBusy(true)
    const result = await postIdentityAction('auth.register', {
      name: name.trim(),
      email: email.trim(),
      note: note.trim(),
    })
    setBusy(false)
    if (!result.ok) {
      setError(result.error?.message || AUTH_GENERIC_REGISTER_MESSAGE)
      return
    }
    setDone(AUTH_GENERIC_REGISTER_MESSAGE)
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f3f5f9] px-4 py-10" data-register-page>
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
            <p className="mt-6 max-w-sm text-sm leading-6 text-indigo-100">
              Request access with your name and work email. An Owner must approve the request before you can sign in.
            </p>
          </div>
        </div>
        <div className="px-6 py-8 sm:px-10 sm:py-12">
          <h2 className="text-xl font-semibold text-slate-900">Request access</h2>
          <p className="mt-1 text-sm text-slate-500">Your account stays pending until an Owner approves it.</p>
          {done ? (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800" data-register-done>
              {done}
            </div>
          ) : null}
          {error ? (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700" data-register-error role="alert">
              {error}
            </div>
          ) : null}
          <form className="mt-6 space-y-4" onSubmit={(event) => void onSubmit(event)} data-register-form>
            <Field label="Name">
              <Input name="name" value={name} onChange={(event) => setName(event.target.value)} disabled={busy} data-register-name />
            </Field>
            <Field label="Email">
              <Input type="email" name="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} data-register-email />
            </Field>
            <Field label="Note to Owner (optional)">
              <Textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} disabled={busy} data-register-note />
            </Field>
            <Button type="submit" className="w-full" disabled={busy} data-register-submit>
              {busy ? <LoaderCircle size={16} className="animate-spin" /> : null}
              {busy ? 'Submitting…' : 'Submit request'}
            </Button>
          </form>
          <p className="mt-6 text-center text-sm text-slate-500">
            Already have a password?{' '}
            <Link to="/login" className="font-medium text-indigo-600 hover:text-indigo-500" data-register-login>
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
