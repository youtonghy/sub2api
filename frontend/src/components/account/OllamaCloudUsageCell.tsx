/**
 * Ollama Cloud 用量（legacy 模式的 5h / 7d 窗口，credits 模式的月度信用池）与手动查询，
 * 对应 Vue 版 OllamaCloudUsageCell.vue。
 */
import { RefreshCw } from 'lucide-react'
import { useRef, useState } from 'react'

import { adminAPI } from '@/api/admin'
import { useI18n } from '@/i18n/useI18n'
import type { Account, OllamaCloudUsageState } from '@/types'
import UsageProgressBar from './UsageProgressBar'
import styles from './usageCells.module.css'

export interface OllamaCloudUsageCellProps {
  account: Account
  onUpdated?: (state: OllamaCloudUsageState) => void
}

// balance 是官方文本（如 "$12.00"），派生池进度需要数值：剥掉货币符号与
// 千分位后解析；解析不了返回 null（回落为只显示原始文本）。
function parseBalance(raw: string | undefined): number | null {
  if (!raw) return null
  let text = raw.trim()
  let sign = 1
  if (text.startsWith('-')) {
    sign = -1
    text = text.slice(1).trim()
  } else if (text.startsWith('+')) {
    text = text.slice(1).trim()
  }
  text = text.replace(/^USD\s*/i, '').replace(/^\$\s*/, '').replace(/,/g, '').trim()
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null
  const parsed = sign * Number.parseFloat(text)
  return Number.isFinite(parsed) ? parsed : null
}

export default function OllamaCloudUsageCell({ account, onUpdated }: OllamaCloudUsageCellProps) {
  const { t } = useI18n()
  const [state, setState] = useState(account.ollama_cloud_usage)
  // 账号行快照更新时同步（Vue 版 watch(account.ollama_cloud_usage)）
  const [prevUsage, setPrevUsage] = useState(account.ollama_cloud_usage)
  if (prevUsage !== account.ollama_cloud_usage) {
    setPrevUsage(account.ollama_cloud_usage)
    setState(account.ollama_cloud_usage)
  }
  const [refreshing, setRefreshingState] = useState(false)
  const refreshingRef = useRef(false)
  const snapshot = state?.snapshot

  const setRefreshing = (value: boolean) => {
    refreshingRef.current = value
    setRefreshingState(value)
  }

  const refreshUsage = async () => {
    if (refreshingRef.current) return
    setRefreshing(true)
    try {
      const next = await adminAPI.accounts.refreshOllamaCloudUsage(account.id)
      setState(next)
      onUpdated?.(next)
    } catch (error) {
      console.error('Failed to refresh Ollama Cloud usage:', error)
    } finally {
      setRefreshing(false)
    }
  }

  if (!state?.eligible) {
    // 不合格：展示后端原因码的可解释提示，而不是空白占位。
    const reason = state?.eligible_reason ? t(`admin.accounts.ollamaCloud.eligibleReason.${state.eligible_reason}`) : ''
    return reason ? (
      <span className={styles.warningTruncate} title={reason} data-testid="ollama-cloud-usage-ineligible">
        {reason}
      </span>
    ) : (
      <span className={styles.dash}>-</span>
    )
  }

  const isCredits = state.mode === 'ollama_credits'
  const pool = state.monthly_credit_usd
  const hasPool = typeof pool === 'number' && Number.isFinite(pool) && pool > 0
  const balanceText = snapshot?.data?.balance ?? ''
  const balanceNumber = parseBalance(snapshot?.data?.balance)
  // credits 模式的月度信用池已用百分比：(pool - balance) / pool，clamp 0-100。
  // monthly_credit_usd 未录入或余额解析失败时不渲染，只显示原始余额文本。
  const creditsPoolUtilization =
    isCredits && hasPool && balanceNumber !== null ? Math.min(Math.max(((pool - balanceNumber) / pool) * 100, 0), 100) : null
  const balancePrefix = `${t('admin.accounts.ollamaCloud.balance')}: ${balanceText}`
  const balanceLabel = isCredits && hasPool ? `${balancePrefix} / $${pool}` : balancePrefix
  const snapshotTimeLabel = (() => {
    const raw = snapshot?.fetched_at
    if (!raw) return ''
    const date = new Date(raw)
    const formatted = Number.isNaN(date.getTime()) ? raw : date.toLocaleString()
    return `${t('admin.accounts.ollamaCloud.updatedAt')}: ${formatted}`
  })()

  return (
    <div className={styles.stack} data-testid="ollama-cloud-usage-cell">
      {/* legacy 模式：官方 5h / 7d 滚动窗口。credits 账号的官方 settings 页也会
          夹带窗口数据，但与月度信用池语义不符，按 mode 不渲染以免误导运营。 */}
      {!isCredits && snapshot?.data?.five_hour ? (
        <UsageProgressBar
          label="5h"
          utilization={snapshot.data.five_hour.used_percent}
          resetsAt={snapshot.data.five_hour.reset_at}
          color="indigo"
          data-testid="ollama-cloud-five-hour"
        />
      ) : null}
      {!isCredits && snapshot?.data?.seven_day ? (
        <UsageProgressBar
          label="7d"
          utilization={snapshot.data.seven_day.used_percent}
          resetsAt={snapshot.data.seven_day.reset_at}
          color="emerald"
          data-testid="ollama-cloud-seven-day"
        />
      ) : null}
      {creditsPoolUtilization !== null ? (
        <UsageProgressBar
          label={t('admin.accounts.ollamaCloud.monthlyPoolShort')}
          utilization={creditsPoolUtilization}
          color="amber"
          data-testid="ollama-cloud-monthly-pool"
        />
      ) : null}
      {balanceText ? (
        <div className={styles.mutedLine} data-testid="ollama-cloud-balance">
          {balanceLabel}
        </div>
      ) : null}
      {/* credits 模式标注快照新鲜度（余额是采样值，不是实时值）。 */}
      {isCredits && snapshotTimeLabel ? (
        <div className={styles.mutedLine} data-testid="ollama-cloud-snapshot-time">
          {snapshotTimeLabel}
        </div>
      ) : null}
      {state.configured ? (
        <div className={styles.actionsRow}>
          <button
            type="button"
            className={styles.action}
            disabled={refreshing}
            data-testid="ollama-cloud-usage-query"
            onClick={() => void refreshUsage()}
          >
            <RefreshCw className={[styles.actionIcon, refreshing ? styles.spin : ''].join(' ')} aria-hidden="true" />
            {t('admin.accounts.usageWindow.activeQuery')}
          </button>
        </div>
      ) : null}
    </div>
  )
}
