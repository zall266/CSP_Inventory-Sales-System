import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  AUTH_GENERIC_FORGOT_MESSAGE,
  AUTH_GENERIC_REGISTER_MESSAGE,
  isPublicAuthAction,
  isPublicAuthPath,
  publicAuthActions,
  validateForgotInput,
  validateRegisterInput,
  validateResetInput,
} from '../../auth/loginForm.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function read(relative: string) {
  return fs.readFileSync(path.join(root, relative), 'utf8')
}

test('AUTH-5 public actions include register, forgot password, and reset', () => {
  assert.deepEqual([...publicAuthActions()].sort(), [
    'auth.forgotPassword',
    'auth.login',
    'auth.register',
    'auth.resetPassword',
    'system.health',
    'system.ping',
  ])
  assert.equal(isPublicAuthAction('auth.register'), true)
  assert.equal(isPublicAuthAction('auth.forgotPassword'), true)
  assert.equal(isPublicAuthAction('auth.resetPassword'), true)
  assert.equal(isPublicAuthAction('users.approve'), false)
  assert.equal(isPublicAuthPath('/register'), true)
  assert.equal(isPublicAuthPath('/forgot-password'), true)
  assert.equal(isPublicAuthPath('/reset-password'), true)
  assert.equal(isPublicAuthPath('/settings/users'), false)
})

test('AUTH-5 login page links to register and forgot password without bootstrap', () => {
  const login = read('features/auth/LoginPage.tsx')
  const app = read('App.tsx')
  const gate = read('auth/AuthGate.tsx')
  assert.equal(login.includes('data-login-register'), true)
  assert.equal(login.includes('data-login-forgot'), true)
  assert.equal(login.includes('/register'), true)
  assert.equal(login.includes('/forgot-password'), true)
  assert.equal(app.includes('RegisterPage'), true)
  assert.equal(app.includes('ForgotPasswordPage'), true)
  assert.equal(app.includes('ResetPasswordPage'), true)
  assert.equal(app.includes('path="/register"'), true)
  assert.equal(app.includes('change-password'), false)
  assert.equal(app.includes('mustChange'), false)
  assert.equal(gate.includes('isPublicAuthPath'), true)
  assert.equal(login.includes('bootstrapFirstOwner'), false)
  assert.equal(app.includes('bootstrapFirstOwner'), false)
})

test('AUTH-5 registration and reset forms never display generated passwords', () => {
  const register = read('features/auth/RegisterPage.tsx')
  const forgot = read('features/auth/ForgotPasswordPage.tsx')
  const reset = read('features/auth/ResetPasswordPage.tsx')
  const users = read('features/settings/UsersRolesPage.tsx')
  for (const source of [register, forgot, reset, users]) {
    assert.equal(source.includes('auth.register'), source === register)
    assert.equal(/plaintext|temporary password|mustChange/i.test(source), false)
    assert.equal(source.includes('bootstrapFirstOwner'), false)
  }
  assert.equal(register.includes('data-register-form'), true)
  assert.equal(register.includes("postIdentityAction('auth.register'"), true)
  assert.equal(forgot.includes("postIdentityAction('auth.forgotPassword'"), true)
  assert.equal(reset.includes("postIdentityAction('auth.resetPassword'"), true)
  assert.equal(reset.includes('never show'), true)
  assert.equal(users.includes('approvePendingUser'), true)
  assert.equal(users.includes('rejectPendingUser'), true)
  assert.equal(users.includes('data-pending-registrations'), true)
  assert.equal(users.includes('A generated password was emailed') || users.includes('never shown here'), true)
})

test('AUTH-5 client validation does not leak whether an email exists', () => {
  assert.equal(validateRegisterInput('', 'a@b.co'), 'Enter your name.')
  assert.equal(validateRegisterInput('Pat', 'not-an-email'), 'Enter a valid email.')
  assert.equal(validateForgotInput(''), 'Enter your email.')
  assert.equal(validateResetInput('pat@x.co', ''), 'Enter the reset code from your email.')
  assert.equal(AUTH_GENERIC_REGISTER_MESSAGE.includes('already'), false)
  assert.equal(AUTH_GENERIC_FORGOT_MESSAGE.toLowerCase().includes('not found'), false)
})
