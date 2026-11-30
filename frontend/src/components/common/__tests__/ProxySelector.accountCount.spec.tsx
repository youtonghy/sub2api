import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Proxy } from '@/types'
import ProxySelector from '../ProxySelector'

vi.mock('@/api/admin', () => ({ adminAPI: { proxies: { testProxy: vi.fn() } } }))
vi.mock('@/i18n/useI18n', () => ({
  useI18n: () => ({
    t: (key: string, count?: unknown) => (typeof count === 'number' ? `${key}:${count}` : key),
    te: () => true,
    locale: 'en'
  })
}))

describe('ProxySelector account count', () => {
  it('shows a pluralized account count outside the name row, only when the count is known', () => {
    const proxies = [
      { id: 1, name: 'Counted', host: 'a', port: 1, protocol: 'http', account_count: 3 },
      { id: 2, name: 'Uncounted', host: 'b', port: 2, protocol: 'http' }
    ] as Proxy[]
    render(<ProxySelector value={null} onChange={vi.fn()} proxies={proxies} />)
    fireEvent.click(screen.getByRole('button', { expanded: false }))

    const counts = document.querySelectorAll('[data-test="proxy-account-count"]')
    expect(counts).toHaveLength(1)
    expect(counts[0].textContent).toBe('admin.proxies.selectorAccountCount:3')
    expect(counts[0].getAttribute('title')).toBe('admin.proxies.selectorAccountCountTitle')
    // 计数不再挤在名称行里
    expect(screen.getByText('Counted').parentElement?.contains(counts[0])).toBe(false)
  })
})
