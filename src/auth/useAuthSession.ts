import { useSyncExternalStore } from 'react'
import {
  getSessionSnapshot,
  isAuthRequired,
  loginWithPassword,
  logoutCurrentSession,
  restoreSession,
  subscribeSession,
} from '@/auth/session'

export function useAuthSession() {
  return useSyncExternalStore(subscribeSession, getSessionSnapshot, getSessionSnapshot)
}

export { isAuthRequired, loginWithPassword, logoutCurrentSession, restoreSession }
