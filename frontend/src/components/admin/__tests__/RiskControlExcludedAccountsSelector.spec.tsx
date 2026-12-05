import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import RiskControlExcludedAccountsSelector from '../RiskControlExcludedAccountsSelector'
import { adminAPI } from '@/api/admin'
import type { ContentModerationExcludedAccount } from '@/api/admin/riskControl'

vi.mock('@/i18n/useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, te: () => true, locale: 'en', setLocale: () => {} })
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    riskControl: {
      searchAccounts: vi.fn()
    }
  }
}))

const searchAccounts = vi.mocked(adminAPI.riskControl.searchAccounts)

const account = (id: number, name: string): ContentModerationExcludedAccount => ({
  id,
  name,
  platform: 'openai',
  type: 'apikey'
})

const flushPromises = () => act(async () => {})

function Host({ initial = [], allGroups = true, groupIds = [] }: { initial?: ContentModerationExcludedAccount[]; allGroups?: boolean; groupIds?: number[] }) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <RiskControlExcludedAccountsSelector value={value} onChange={setValue} allGroups={allGroups} groupIds={groupIds} />
      <output data-testid="value">{value.map((item) => item.id).join(',')}</output>
    </>
  )
}

const byTest = (id: string) => document.querySelector(`[data-test="${id}"]`) as HTMLElement | null

describe('RiskControlExcludedAccountsSelector', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    searchAccounts.mockReset()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('searches within the selected groups and adds, removes and clears accounts', async () => {
    searchAccounts.mockResolvedValue([account(1, 'alpha'), account(2, 'beta')])
    render(<Host allGroups={false} groupIds={[3, 4]} />)

    fireEvent.focus(byTest('excluded-account-search')!)
    await flushPromises()
    expect(searchAccounts).toHaveBeenLastCalledWith({ search: undefined, all_groups: false, group_ids: [3, 4], limit: 20 })

    fireEvent.change(byTest('excluded-account-search')!, { target: { value: ' al ' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250)
    })
    expect(searchAccounts).toHaveBeenLastCalledWith({ search: 'al', all_groups: false, group_ids: [3, 4], limit: 20 })

    fireEvent.click(byTest('excluded-account-option-1')!)
    expect(screen.getByTestId('value').textContent).toBe('1')
    expect((byTest('excluded-account-option-1') as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(byTest('excluded-account-option-2')!)
    fireEvent.click(byTest('excluded-account-remove-1')!)
    expect(screen.getByTestId('value').textContent).toBe('2')

    fireEvent.click(byTest('excluded-accounts-clear')!)
    expect(screen.getByTestId('value').textContent).toBe('')
  })

  it('disables search until a group is selected in selected-groups scope', async () => {
    render(<Host allGroups={false} groupIds={[]} />)
    const input = byTest('excluded-account-search') as HTMLInputElement
    expect(input.disabled).toBe(true)
    fireEvent.focus(input)
    await flushPromises()
    expect(searchAccounts).not.toHaveBeenCalled()
    expect(byTest('excluded-account-dropdown')).toBeNull()
  })

  it('ignores results from a search started before the scope changed', async () => {
    let resolveStale: (items: ContentModerationExcludedAccount[]) => void = () => {}
    searchAccounts.mockImplementationOnce(() => new Promise((resolve) => { resolveStale = resolve }))
    const view = render(<Host allGroups />)

    fireEvent.focus(byTest('excluded-account-search')!)
    view.rerender(<Host allGroups={false} groupIds={[9]} />)
    await act(async () => {
      resolveStale([account(5, 'stale')])
    })

    expect(byTest('excluded-account-option-5')).toBeNull()
  })
})
