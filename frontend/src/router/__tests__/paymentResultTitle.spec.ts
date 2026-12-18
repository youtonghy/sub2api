import { describe, expect, it } from 'vitest'

import enMisc from '@/i18n/locales/en/misc'
import zhMisc from '@/i18n/locales/zh/misc'
import { appRoutes } from '../routes'

describe('payment result route title', () => {
  it('uses a neutral titleKey on /payment/result', () => {
    const route = appRoutes.find((item) => item.path === '/payment/result')
    expect(route?.meta?.titleKey).toBe('payment.result.title')
    expect(enMisc.payment.result.title).toBe('Payment result')
    expect(zhMisc.payment.result.title).toBe('支付结果')
  })
})
