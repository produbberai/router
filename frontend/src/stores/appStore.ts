import { create } from 'zustand'
import type { TelemetryEvent } from '../types'
import type { Language } from '../utils/i18n'

interface AuthUser {
  id: number
  email: string
  username: string
  role: string
}

interface AppState {
  token: string | null
  user: AuthUser | null
  language: Language
  theme: 'dark' | 'light'
  wsConnected: boolean
  liveEvents: TelemetryEvent[]
  setAuth: (token: string, user: AuthUser) => void
  logout: () => void
  setLanguage: (lang: Language) => void
  toggleTheme: () => void
  setWsConnected: (connected: boolean) => void
  pushEvent: (evt: TelemetryEvent) => void
}

const storedToken = typeof window !== 'undefined' ? localStorage.getItem('khs_muse_token') : null
const storedUserRaw = typeof window !== 'undefined' ? localStorage.getItem('khs_muse_user') : null
const storedLang = (typeof window !== 'undefined' ? localStorage.getItem('khs_muse_lang') : 'en') as Language
const storedTheme = (typeof window !== 'undefined' ? localStorage.getItem('khs_muse_theme') : 'dark') as 'dark' | 'light'

export const useAppStore = create<AppState>((set) => ({
  token: storedToken,
  user: storedUserRaw ? JSON.parse(storedUserRaw) : null,
  language: storedLang === 'km' ? 'km' : 'en',
  theme: storedTheme === 'light' ? 'light' : 'dark',
  wsConnected: false,
  liveEvents: [],

  setAuth: (token, user) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('khs_muse_token', token)
      localStorage.setItem('khs_muse_user', JSON.stringify(user))
    }
    set({ token, user })
  },

  logout: () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('khs_muse_token')
      localStorage.removeItem('khs_muse_user')
    }
    set({ token: null, user: null, wsConnected: false })
  },

  setLanguage: (language) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('khs_muse_lang', language)
    }
    set({ language })
  },

  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'dark' ? 'light' : 'dark'
      if (typeof window !== 'undefined') {
        localStorage.setItem('khs_muse_theme', next)
      }
      return { theme: next }
    }),

  setWsConnected: (wsConnected) => set({ wsConnected }),

  pushEvent: (evt) =>
    set((state) => ({
      liveEvents: [evt, ...state.liveEvents].slice(0, 40),
    })),
}))
