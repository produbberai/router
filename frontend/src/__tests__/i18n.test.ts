import { describe, expect, it } from 'vitest'
import { useAppStore } from '../stores/appStore'
import { t } from '../utils/i18n'

describe('i18n & appStore', () => {
  it('translates English and Khmer navigation labels', () => {
    expect(t('en', 'nav.dashboard')).toBe('Dashboard')
    expect(t('km', 'nav.dashboard')).toBe('ផ្ទាំងគ្រប់គ្រង')
    expect(t('en', 'nav.accounts')).toBe('Account Pool')
  })

  it('toggles theme and language in Zustand store', () => {
    const store = useAppStore.getState()
    expect(store.theme).toBe('dark')
    store.toggleTheme()
    expect(useAppStore.getState().theme).toBe('light')
    store.setLanguage('km')
    expect(useAppStore.getState().language).toBe('km')
  })
})
