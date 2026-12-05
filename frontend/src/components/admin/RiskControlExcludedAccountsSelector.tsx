/**
 * 风控内容审计「排除账户」选择器，对应上游 Vue 版 RiskControlExcludedAccountsSelector.vue：
 * 在当前审计分组范围内搜索账号，被选中的账号请求不做内容审计。
 */
import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { adminAPI } from '@/api/admin'
import type { ContentModerationExcludedAccount } from '@/api/admin/riskControl'
import { Button } from '@/components/arc/button/button'
import arcInput from '@/components/arc/input/input.module.css'
import { useI18n } from '@/i18n/useI18n'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import styles from './RiskControlExcludedAccountsSelector.module.css'

export interface RiskControlExcludedAccountsSelectorProps {
  value: ContentModerationExcludedAccount[]
  onChange: (value: ContentModerationExcludedAccount[]) => void
  allGroups: boolean
  groupIds: number[]
}

const SEARCH_DEBOUNCE_MS = 250
const SEARCH_LIMIT = 20

function formatAccountType(type: string): string {
  switch (type.toLowerCase()) {
    case 'oauth':
      return 'OAuth'
    case 'apikey':
    case 'api_key':
      return 'API Key'
    case 'setup-token':
      return 'Setup Token'
    default:
      return type
  }
}

export default function RiskControlExcludedAccountsSelector({
  value,
  onChange,
  allGroups,
  groupIds
}: RiskControlExcludedAccountsSelectorProps) {
  const { t } = useI18n()
  const containerRef = useRef<HTMLDivElement>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<ContentModerationExcludedAccount[]>([])
  const [searching, setSearching] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchRequestId = useRef(0)

  const scopeEmpty = !allGroups && groupIds.length === 0
  const selectedIds = new Set(value.map((item) => item.id))
  const groupKey = groupIds.join(',')

  // 搜索读取最新的范围与关键字，避免定时器回调拿到过期闭包
  const latest = useRef({ allGroups, groupIds, searchQuery })
  useEffect(() => {
    latest.current = { allGroups, groupIds, searchQuery }
  })

  const clearTimer = () => {
    if (searchTimer.current) {
      clearTimeout(searchTimer.current)
      searchTimer.current = null
    }
  }

  const runSearch = async () => {
    const scope = latest.current
    if (!scope.allGroups && scope.groupIds.length === 0) {
      setSearchResults([])
      setSearching(false)
      return
    }
    const requestId = ++searchRequestId.current
    setSearching(true)
    try {
      const items = await adminAPI.riskControl.searchAccounts({
        search: scope.searchQuery.trim() || undefined,
        all_groups: scope.allGroups,
        group_ids: scope.allGroups ? undefined : scope.groupIds,
        limit: SEARCH_LIMIT
      })
      if (requestId === searchRequestId.current) {
        setSearchResults(Array.isArray(items) ? items : [])
      }
    } catch (error: unknown) {
      if (requestId === searchRequestId.current) {
        setSearchResults([])
        useAppStore.getState().showError(extractApiErrorMessage(error, t('admin.riskControl.excludedAccounts.searchFailed')))
      }
    } finally {
      if (requestId === searchRequestId.current) setSearching(false)
    }
  }
  const runSearchRef = useRef(runSearch)
  useEffect(() => {
    runSearchRef.current = runSearch
  })

  // 审计范围变化：丢弃旧结果并收起下拉，再次聚焦时按新范围搜索
  const scopeKey = `${allGroups}|${groupKey}`
  const [prevScopeKey, setPrevScopeKey] = useState(scopeKey)
  if (prevScopeKey !== scopeKey) {
    setPrevScopeKey(scopeKey)
    setSearching(false)
    setSearchResults([])
    setShowDropdown(false)
  }
  // 同时作废进行中的搜索与待触发的定时器
  useEffect(() => {
    searchRequestId.current += 1
    clearTimer()
  }, [scopeKey])

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setShowDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    const requestIdRef = searchRequestId
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      clearTimer()
      requestIdRef.current += 1
    }
  }, [])

  const handleFocus = () => {
    if (scopeEmpty) return
    setShowDropdown(true)
    if (searchResults.length === 0 && !searching) void runSearch()
  }

  const scheduleSearch = (query: string) => {
    setSearchQuery(query)
    latest.current = { ...latest.current, searchQuery: query }
    clearTimer()
    if (scopeEmpty) {
      setSearchResults([])
      setSearching(false)
      setShowDropdown(false)
      return
    }
    setShowDropdown(true)
    setSearching(true)
    searchTimer.current = setTimeout(() => {
      void runSearchRef.current()
    }, SEARCH_DEBOUNCE_MS)
  }

  const addAccount = (account: ContentModerationExcludedAccount) => {
    if (selectedIds.has(account.id)) return
    onChange([...value, account])
  }

  const removeAccount = (accountId: number) => {
    onChange(value.filter((item) => item.id !== accountId))
  }

  const summaryLabel =
    value.length > 0
      ? t('admin.riskControl.excludedAccounts.summaryCount', { count: value.length })
      : t('admin.riskControl.excludedAccounts.summaryNone')

  return (
    <section className={styles.section} ref={containerRef} data-test="excluded-accounts-section">
      <div className={styles.head}>
        <div>
          <h3 className={styles.title}>{t('admin.riskControl.excludedAccounts.title')}</h3>
          <p className={styles.hint}>{t('admin.riskControl.excludedAccounts.hint')}</p>
        </div>
        <span className={styles.summary}>{summaryLabel}</span>
      </div>

      <div className={styles.searchBlock}>
        <div className={styles.searchAnchor}>
          <Search size={16} aria-hidden="true" className={styles.searchIcon} />
          <input
            type="search"
            autoComplete="off"
            className={`${arcInput.input} ${styles.searchInput}`}
            data-test="excluded-account-search"
            value={searchQuery}
            disabled={scopeEmpty}
            aria-label={t('admin.riskControl.excludedAccounts.title')}
            placeholder={
              scopeEmpty
                ? t('admin.riskControl.excludedAccounts.selectGroupFirst')
                : t('admin.riskControl.excludedAccounts.searchPlaceholder')
            }
            onChange={(event) => scheduleSearch(event.target.value)}
            onFocus={handleFocus}
          />

          {showDropdown && !scopeEmpty ? (
            <div className={styles.dropdown} data-test="excluded-account-dropdown">
              {searching ? (
                <p className={styles.dropdownEmpty}>{t('common.loading')}</p>
              ) : searchResults.length > 0 ? (
                searchResults.map((item) => {
                  const selected = selectedIds.has(item.id)
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={styles.option}
                      data-test={`excluded-account-option-${item.id}`}
                      disabled={selected}
                      onClick={() => addAccount(item)}
                    >
                      <span className={styles.optionMain}>
                        <span className={styles.mono}>#{item.id}</span>
                        <span className={styles.name}>{item.name}</span>
                        {item.platform ? <span className={styles.tag}>{item.platform}</span> : null}
                        {item.type ? <span className={styles.tagAccent}>{formatAccountType(item.type)}</span> : null}
                      </span>
                      <span className={selected ? styles.optionStateMuted : styles.optionState}>
                        {selected ? t('admin.riskControl.excludedAccounts.alreadyAdded') : t('common.add')}
                      </span>
                    </button>
                  )
                })
              ) : (
                <p className={styles.dropdownEmpty}>{t('admin.riskControl.excludedAccounts.noSearchResults')}</p>
              )}
            </div>
          ) : null}
        </div>

        <p className={styles.hint}>
          {allGroups
            ? t('admin.riskControl.excludedAccounts.scopeAllHint')
            : t('admin.riskControl.excludedAccounts.scopeSelectedHint', { count: groupIds.length })}
        </p>
      </div>

      {value.length > 0 ? (
        <div className={styles.selected}>
          <div className={styles.selectedHead}>
            <span className={styles.selectedCount}>
              {t('admin.riskControl.excludedAccounts.selectedCount', { count: value.length })}
            </span>
            <Button type="button" variant="ghost" size="sm" data-test="excluded-accounts-clear" onClick={() => onChange([])}>
              {t('admin.riskControl.excludedAccounts.clearAll')}
            </Button>
          </div>
          <div className={styles.chips}>
            {value.map((account) => (
              <span key={account.id} className={styles.chip} data-test={`excluded-account-chip-${account.id}`}>
                <span className={styles.mono}>#{account.id}</span>
                <span className={styles.chipName}>{account.name}</span>
                {account.platform ? <span className={styles.tag}>{account.platform}</span> : null}
                {account.type ? <span className={styles.tagAccent}>{formatAccountType(account.type)}</span> : null}
                <button
                  type="button"
                  className={styles.chipRemove}
                  data-test={`excluded-account-remove-${account.id}`}
                  title={t('common.delete')}
                  aria-label={`${t('common.delete')} #${account.id}`}
                  onClick={() => removeAccount(account.id)}
                >
                  <X size={12} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  )
}
