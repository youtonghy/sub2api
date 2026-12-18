import { describe, expect, it } from 'vitest'

import type { Channel } from '@/api/admin/channels'
import type { AdminGroup } from '@/types'
import { apiToForm, formToAPI, newPlatformSection } from '../channelFormModel'

describe('channelFormModel Codex video_read bridge', () => {
  it('defaults to inherit and omits codex_video_read_bridge when unchanged or non-openai', () => {
    const openai = newPlatformSection('openai')
    openai.group_ids = [1]
    expect(openai.codex_video_read_bridge).toBe('inherit')
    expect(formToAPI([openai], null).features_config).not.toHaveProperty('codex_video_read_bridge')

    const anthropic = newPlatformSection('anthropic')
    anthropic.group_ids = [2]
    anthropic.codex_video_read_bridge = 'enabled'
    expect(formToAPI([anthropic], null).features_config).not.toHaveProperty('codex_video_read_bridge')
  })

  it('writes boolean map entries for enabled/disabled and clears when reset to inherit', () => {
    const openai = newPlatformSection('openai')
    openai.group_ids = [1]
    openai.codex_video_read_bridge = 'enabled'
    expect(formToAPI([openai], null).features_config.codex_video_read_bridge).toEqual({ openai: true })

    openai.codex_video_read_bridge = 'disabled'
    expect(formToAPI([openai], null).features_config.codex_video_read_bridge).toEqual({ openai: false })

    openai.codex_video_read_bridge = 'inherit'
    const editing = { features_config: { codex_video_read_bridge: { openai: true } } } as unknown as Channel
    expect(formToAPI([openai], editing).features_config).not.toHaveProperty('codex_video_read_bridge')
  })

  it('reads both map and legacy boolean shapes from apiToForm', () => {
    const groups = [{ id: 1, platform: 'openai' }] as unknown as AdminGroup[]
    const mapChannel = {
      id: 1,
      group_ids: [1],
      model_pricing: [],
      model_mapping: {},
      features_config: { codex_video_read_bridge: { openai: false } }
    } as unknown as Channel
    expect(apiToForm(mapChannel, groups, ['openai'], [])[0].codex_video_read_bridge).toBe('disabled')

    const boolChannel = {
      ...mapChannel,
      features_config: { codex_video_read_bridge: true }
    } as unknown as Channel
    expect(apiToForm(boolChannel, groups, ['openai'], [])[0].codex_video_read_bridge).toBe('enabled')
  })
})
