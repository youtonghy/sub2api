import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { WindowStats } from '@/types'
import AccountTodayStatsCell from '../AccountTodayStatsCell'

vi.mock('@/i18n/useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, te: () => true, locale: 'en' })
}))

const baseStats: WindowStats = { requests: 3, tokens: 1200, cost: 0.5, user_cost: 0.6 }

describe('AccountTodayStatsCell upstream errors', () => {
  it('hides the row when ops monitoring does not report upstream errors', () => {
    render(<AccountTodayStatsCell stats={baseStats} />)
    expect(screen.queryByTestId('today-upstream-errors')).toBeNull()
  })

  it('shows zero upstream errors without the danger tone', () => {
    render(<AccountTodayStatsCell stats={{ ...baseStats, upstream_errors: 0 }} />)
    const row = screen.getByTestId('today-upstream-errors')
    expect(row.textContent).toContain('admin.accounts.stats.upstreamErrors')
    expect(row.lastElementChild?.className).not.toMatch(/errorCount/)
  })

  it('highlights non-zero upstream errors', () => {
    render(<AccountTodayStatsCell stats={{ ...baseStats, upstream_errors: 4 }} />)
    const value = screen.getByTestId('today-upstream-errors').lastElementChild
    expect(value?.textContent).toBe('4')
    expect(value?.className).toMatch(/errorCount/)
  })
})
