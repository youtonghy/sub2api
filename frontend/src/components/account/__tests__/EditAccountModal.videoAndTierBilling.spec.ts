import { describe, expect, it, vi } from 'vitest'

import type { Account } from '@/types'
import {
  applyEditPatch,
  buildEditUpdatePayload,
  createInitialEditState,
  syncEditStateFromAccount
} from '../EditAccountModal.state'
import { OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY } from '../openaiServiceTierBilling'

const deps = {
  t: (key: string) => key,
  writeQuotaNotifyToExtra: vi.fn()
}

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 1,
    name: 'Test OpenAI',
    platform: 'openai',
    type: 'apikey',
    status: 'active',
    priority: 1,
    concurrency: 5,
    credentials: { api_key: 'sk-test', base_url: 'https://relay.example.com/v1' },
    extra: {},
    ...overrides
  } as Account
}

describe('EditAccountModal.state OpenAI service_tier downgrade & video_read bridge', () => {
  it('loads and resets ignoreDefaultServiceTierDowngrade when base URL changes', () => {
    const account = makeAccount({
      extra: { [OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY]: true }
    })
    let state = syncEditStateFromAccount(createInitialEditState(), account, { allowOverages: false, defaultOverages: false })
    expect(state.openAIIgnoreDefaultServiceTierDowngradeEnabled).toBe(true)

    // Changing to another base URL resets the flag synchronously.
    state = applyEditPatch(state, { editBaseUrl: 'https://other-relay.example.com/v1' }, account)
    expect(state.openAIIgnoreDefaultServiceTierDowngradeEnabled).toBe(false)

    // Re-enabling on official host omits the key on submit.
    state = applyEditPatch(state, { editBaseUrl: 'https://api.openai.com/v1' }, account)
    state = applyEditPatch(state, { openAIIgnoreDefaultServiceTierDowngradeEnabled: true }, account)
    const built = buildEditUpdatePayload(state, account, deps)
    expect(built.ok).toBe(true)
    if (built.ok) {
      expect(built.payload.extra as Record<string, unknown>).not.toHaveProperty(
        OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY
      )
    }

    // Enabling on custom host writes true.
    state = applyEditPatch(state, { editBaseUrl: 'https://relay.example.com/v1' }, account)
    state = applyEditPatch(state, { openAIIgnoreDefaultServiceTierDowngradeEnabled: true }, account)
    const customBuilt = buildEditUpdatePayload(state, account, deps)
    expect(customBuilt.ok).toBe(true)
    if (customBuilt.ok) {
      expect((customBuilt.payload.extra as Record<string, unknown>)[OPENAI_IGNORE_DEFAULT_SERVICE_TIER_DOWNGRADE_EXTRA_KEY]).toBe(true)
    }
  })

  it('normalizes legacy codex_video_read_bridge keys and handles explicit null & apikey opt-in', () => {
    const oauthLegacy = makeAccount({
      type: 'oauth',
      credentials: {},
      extra: { codex_video_read_bridge_enabled: true, openai: { codex_video_read_bridge: true, keep: 1 } }
    })
    const state = syncEditStateFromAccount(createInitialEditState(), oauthLegacy, { allowOverages: false, defaultOverages: false })
    expect(state.codexVideoReadBridgeMode).toBe('enabled')

    const built = buildEditUpdatePayload({ ...state, codexVideoReadBridgeMode: 'disabled' }, oauthLegacy, deps)
    expect(built.ok).toBe(true)
    if (built.ok) {
      const extra = built.payload.extra as Record<string, unknown>
      expect(extra.codex_video_read_bridge).toBe(false)
      expect(extra).not.toHaveProperty('codex_video_read_bridge_enabled')
      expect(extra.openai).toEqual({ keep: 1 })
    }

    // Explicit top-level null wins over legacy nested/boolean key.
    const oauthNull = makeAccount({
      type: 'oauth',
      credentials: {},
      extra: { codex_video_read_bridge: null, codex_video_read_bridge_enabled: true }
    })
    expect(syncEditStateFromAccount(createInitialEditState(), oauthNull, { allowOverages: false, defaultOverages: false }).codexVideoReadBridgeMode).toBe('inherit')

    // API Key defaults to disabled and omits key when disabled.
    const apiKey = makeAccount({ type: 'apikey', extra: {} })
    const apiState = syncEditStateFromAccount(createInitialEditState(), apiKey, { allowOverages: false, defaultOverages: false })
    expect(apiState.codexVideoReadBridgeMode).toBe('disabled')
    const apiBuilt = buildEditUpdatePayload(apiState, apiKey, deps)
    expect(apiBuilt.ok).toBe(true)
    if (apiBuilt.ok) {
      expect(apiBuilt.payload.extra as Record<string, unknown>).not.toHaveProperty('codex_video_read_bridge')
    }
  })
})
