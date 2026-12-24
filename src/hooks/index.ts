import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { DashboardController } from '@/controllers/DashboardController'
import { LiveMapController } from '@/controllers/LiveMapController'
import { ReportController } from '@/controllers/ReportController'
import { cleanIds } from '@/controllers/shared'
import { historyTargetOf } from '@/components/livemap/HistoryPanel'
import { buildTeamOptions, filterByTeams, type TeamOption } from '@/components/livemap/teams'
import {
  emptyMemberSummary, endOfDayMs, resolveDailyRules, startOfDayMs,
  summarizeDay, summarizeTotals,
  type DailyMemberSummary, type DailyReportRules, type DailyTotals,
} from '@/lib/daily-summary'
import { startOfTodayMs, startOfYearMs, endOfYearMs, daysAgoMs, deepEqual } from '@/lib/utils'
import { useOptionalFleetwork } from '@/provider/FleetworkProvider'
import type {
  ActivityHeatmapData, ActivityTimeReportData, FuelDetailReportData,
  FuelGroupBy, FuelSummaryReportData, FuelTrackingData, GpsPoint,
  HistoryTarget, HistoryTrackBy, MemberReportData, MemberStatus, MemberStatusKind,
  MonthlyExpensesData, SummaryCardsData, TripDetailReportData,
  TripSummaryReportData,
} from '@/lib/types'

export interface QueryResult<T> {
  data: T | undefined
  /** First-load skeleton signal — true only while fetching with no data yet. */
  isLoading: boolean
  /** True whenever a request is in flight, including background refetches
   * (pagination, sort, range/filter changes) where stale data stays on screen. */
  isFetching: boolean
  error: Error | null
  refetch: () => void
}

/**
 * Stable default: compute once on mount, never recompute (avoids infinite loops
 * when the caller omits a time-based prop like `from`/`to`/`date`).
 */
function useStableDefault<T>(compute: () => T): T {
  const ref = useRef<T | undefined>(undefined)
  if (ref.current === undefined) ref.current = compute()
  return ref.current
}

/**
 * Client của `<FleetworkProvider>` gần nhất. Truyền xuống controller để nhiều
 * Provider (nhiều apiKey) trên cùng trang không giẫm nhau qua client toàn cục,
 * và để đổi apiKey/baseUrl thì hook fetch lại. Ngoài Provider → `undefined` →
 * controller rơi về client toàn cục (`initFleetwork`).
 */
function useClient() {
  return useOptionalFleetwork()?.client
}

/** Delay before showing skeleton — avoids flash for fast responses */
const SKELETON_DELAY_MS = 150

/**
 * Core fetch hook.
 * - Delays isLoading=true by 150ms → no skeleton flash for fast requests
 * - Keeps stale data while refetching → no jarring blank→data transition
 * - On error, stops retrying (no spam). User calls `refetch` manually.
 *
 * `skeletonOnRefetch`: by default the skeleton (isLoading) only shows on the
 * first load; refetches keep stale data. Pass true to also raise isLoading on
 * USER-DRIVEN refetches (page/sort/filter changes + manual `refetch()`) so each
 * reload looks like the initial load. Still delayed by 150ms. Poll ticks NEVER
 * raise the skeleton — polled data keeps rendering stale rows regardless of
 * this flag, so it is now safe to enable for polled tables too.
 */
function useFetch<T>(
  fetcher: () => Promise<T>,
  deps: unknown[],
  enabled = true,
  pollInterval?: number,
  skeletonOnRefetch = false,
): QueryResult<T> {
  const [data, setData] = useState<T | undefined>(undefined)
  const [isLoading, setIsLoading] = useState(false)
  const [isFetching, setIsFetching] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher
  const hasDataRef = useRef(false)
  // Track latest fetch so stale responses from cancelled calls are ignored
  const fetchIdRef = useRef(0)

  const doFetch = useCallback(async (isPoll = false) => {
    if (!enabled) return
    setError(null)

    const fetchId = ++fetchIdRef.current
    // Always signal an in-flight request — even refetches that keep stale data
    // (pagination, sort, range/filter). isLoading stays first-load-only below.
    setIsFetching(true)

    let skeletonTimer: ReturnType<typeof setTimeout> | null = null
    // Skeleton: lần tải đầu, hoặc refetch do người dùng (đổi trang/sort/filter,
    // refetch tay) khi skeletonOnRefetch bật. Poll tick không bao giờ nháy.
    if (!hasDataRef.current || (skeletonOnRefetch && !isPoll)) {
      skeletonTimer = setTimeout(() => {
        if (fetchId === fetchIdRef.current) setIsLoading(true)
      }, SKELETON_DELAY_MS)
    }

    try {
      const result = await fetcherRef.current()
      // Only commit if this is still the latest fetch
      if (fetchId === fetchIdRef.current) {
        hasDataRef.current = true
        // Giữ nguyên reference cũ khi payload không đổi → React bỏ qua re-render,
        // cắt luôn cascade: re-sort list 3000 dòng, rebuild GeoJSON, GL setData,
        // Recharts re-animate. Thắng lớn cho poll (map 10s, dashboard 30s).
        setData((prev) => (deepEqual(prev, result) ? prev : result))
      }
    } catch (e) {
      if (fetchId === fetchIdRef.current) {
        setError(e instanceof Error ? e : new Error(String(e)))
      }
    } finally {
      if (skeletonTimer) clearTimeout(skeletonTimer)
      if (fetchId === fetchIdRef.current) {
        setIsLoading(false)
        setIsFetching(false)
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps])

  useEffect(() => { doFetch() }, [doFetch])

  // Bọc lại để consumer gắn thẳng vào onClick không làm event object lọt
  // vào tham số `isPoll` (truthy → mất skeleton).
  const refetch = useCallback(() => { void doFetch() }, [doFetch])

  useEffect(() => {
    if (!pollInterval || pollInterval <= 0 || !enabled) return
    // isPoll=true — poll tick giữ data cũ, không nháy skeleton.
    const id = setInterval(() => doFetch(true), pollInterval)
    return () => clearInterval(id)
  }, [doFetch, pollInterval, enabled])

  return { data, isLoading, isFetching, error, refetch }
}

// ─── Dashboard Hooks ──────────────────────────────────────────────────────────

export interface UseSummaryCardsOptions {
  date?: number
  /** Lọc theo tập user (API lọc server-side). Bỏ trống = tất cả. */
  userIds?: string[]
  pollInterval?: number
  enabled?: boolean
}
export function useSummaryCards(options: UseSummaryCardsOptions = {}): QueryResult<SummaryCardsData> {
  const defaultDate = useStableDefault(startOfTodayMs)
  const date = options.date ?? defaultDate
  const userIds = options.userIds
  const userIdsKey = userIds?.join(',') ?? ''
  const client = useClient()
  return useFetch(
    () => DashboardController.getSummaryCards({ date, userIds, client }),
    [date, userIdsKey, client],
    options.enabled,
    options.pollInterval,
  )
}

export interface UseMemberReportOptions {
  date?: number
  page?: number
  pageSize?: number
  status?: MemberStatusKind
  /** Chỉ lấy các user này (API lọc server-side). Bỏ trống = tất cả. */
  userIds?: string[]
  pollInterval?: number
  enabled?: boolean
}
export function useMemberReport(options: UseMemberReportOptions = {}): QueryResult<MemberReportData> {
  const defaultDate = useStableDefault(startOfTodayMs)
  const date = options.date ?? defaultDate
  const page = options.page ?? 1
  const pageSize = options.pageSize ?? 10
  const status = options.status
  const userIds = options.userIds
  // Dep key ổn định để array userIds mới mỗi render không re-fetch khi id không đổi.
  const userIdsKey = userIds?.join(',') ?? ''
  const client = useClient()
  return useFetch(
    () => DashboardController.getMemberReport(date, { page, pageSize, status, userIds, client }),
    [date, page, pageSize, status, userIdsKey, client],
    options.enabled,
    options.pollInterval,
    true, // skeletonOnRefetch — đổi trang/filter hiện skeleton; poll tick thì không
  )
}

export interface UseActivityHeatmapOptions {
  from?: number
  to?: number
  metric?: 'distance' | 'points'
  userId?: string
  /** Lọc theo tập user (API lọc server-side). Bỏ trống = tất cả. */
  userIds?: string[]
  pollInterval?: number
  enabled?: boolean
}
export function useActivityHeatmap(options: UseActivityHeatmapOptions = {}): QueryResult<ActivityHeatmapData> {
  const defaultFrom = useStableDefault(() => daysAgoMs(14))
  const defaultTo = useStableDefault(() => Date.now())
  const from = options.from ?? defaultFrom
  const to = options.to ?? defaultTo
  const metric = options.metric ?? 'distance'
  const userId = options.userId
  const userIds = options.userIds
  const userIdsKey = userIds?.join(',') ?? ''
  const client = useClient()
  return useFetch(
    () => DashboardController.getActivityHeatmap(from, to, { metric, userId, userIds, client }),
    [from, to, metric, userId, userIdsKey, client],
    options.enabled,
    options.pollInterval,
  )
}

export interface UseFuelTrackingOptions {
  from?: number
  to?: number
  groupBy?: FuelGroupBy
  userId?: string
  /** Lọc theo tập user (API lọc server-side). Bỏ trống = tất cả. */
  userIds?: string[]
  pollInterval?: number
  enabled?: boolean
}
export function useFuelTracking(options: UseFuelTrackingOptions = {}): QueryResult<FuelTrackingData> {
  const defaultFrom = useStableDefault(startOfYearMs)
  const defaultTo = useStableDefault(endOfYearMs)
  const from = options.from ?? defaultFrom
  const to = options.to ?? defaultTo
  const groupBy = options.groupBy ?? 'month'
  const userId = options.userId
  const userIds = options.userIds
  const userIdsKey = userIds?.join(',') ?? ''
  const client = useClient()
  return useFetch(
    () => DashboardController.getFuelTracking(from, to, { groupBy, userId, userIds, client }),
    [from, to, groupBy, userId, userIdsKey, client],
    options.enabled,
    options.pollInterval,
  )
}

export interface UseMonthlyExpensesOptions {
  from?: number
  to?: number
  currency?: string
  /** Lọc theo tập user (API lọc server-side). Bỏ trống = tất cả. */
  userIds?: string[]
  pollInterval?: number
  enabled?: boolean
}
export function useMonthlyExpenses(options: UseMonthlyExpensesOptions = {}): QueryResult<MonthlyExpensesData> {
  const defaultFrom = useStableDefault(startOfYearMs)
  const defaultTo = useStableDefault(endOfYearMs)
  const from = options.from ?? defaultFrom
  const to = options.to ?? defaultTo
  const currency = options.currency ?? 'VND'
  const userIds = options.userIds
  const userIdsKey = userIds?.join(',') ?? ''
  const client = useClient()
  return useFetch(
    () => DashboardController.getMonthlyExpenses(from, to, { currency, userIds, client }),
    [from, to, currency, userIdsKey, client],
    options.enabled,
    options.pollInterval,
  )
}

// ─── LiveMap Hooks ────────────────────────────────────────────────────────────

export interface UseMembersOptions {
  nameKey?: string
  /** Key metadata làm team → `MemberStatus.groupName`. */
  teamKey?: string
  maxUsers?: number
  pollInterval?: number
  enabled?: boolean
  /** Only fetch/display these user ids. Empty or omitted means all users. */
  userIds?: string[]
}
export function useMembers(options: UseMembersOptions = {}): QueryResult<MemberStatus[]> {
  const { nameKey, teamKey, maxUsers, userIds } = options
  // Stable dep key so a fresh `userIds` array reference each render does not
  // re-trigger the fetch when the ids are unchanged.
  const userIdsKey = userIds?.join(',') ?? ''
  const client = useClient()
  return useFetch(
    () => LiveMapController.getMembers({ nameKey, teamKey, pageSize: maxUsers, userIds, client }),
    [nameKey, teamKey, maxUsers, userIdsKey, client],
    options.enabled,
    options.pollInterval,
  )
}

export function useMember(userId: string, options: UseMembersOptions = {}): QueryResult<MemberStatus | null> {
  const { nameKey } = options
  const enabled = (options.enabled ?? true) && !!userId
  const client = useClient()
  return useFetch(
    () => LiveMapController.getMember(userId, { nameKey, client }),
    [userId, nameKey, client],
    enabled,
    options.pollInterval,
  )
}

export interface UseHistoryRouteOptions {
  /**
   * Tra lịch sử theo user. Chỉ set **MỘT** trong ba id (`userId` / `deviceId` /
   * `vehicleId`) — backend không lọc giao nhau; nếu lỡ set nhiều, hook chỉ gửi
   * một id theo ưu tiên `userId` > `vehicleId` > `deviceId` (và cảnh báo ở dev).
   * Nullable để tiện gate theo state; cả ba rỗng thì hook tự tắt fetch.
   */
  userId?: string | null
  /** Tra theo thiết bị. Xem lưu ý "chỉ set một id" ở {@link UseHistoryRouteOptions.userId}. */
  deviceId?: string | null
  /** Tra theo phương tiện. Xem lưu ý "chỉ set một id" ở {@link UseHistoryRouteOptions.userId}. */
  vehicleId?: string | null
  startTime: number
  endTime: number
  pollInterval?: number
  enabled?: boolean
}
export function useHistoryRoute(options: UseHistoryRouteOptions): QueryResult<GpsPoint[]> {
  const { userId, deviceId, vehicleId, startTime, endTime } = options
  // Backend chỉ dùng một id (ưu tiên userId > vehicleId > deviceId). Chọn đúng
  // một cái để gửi, không gửi kèm — tránh bẫy "id ưu tiên cao đè id còn lại".
  const target: HistoryTarget | null = userId
    ? { userId }
    : vehicleId
      ? { vehicleId }
      : deviceId
        ? { deviceId }
        : null
  if (import.meta.env.DEV && [userId, deviceId, vehicleId].filter(Boolean).length > 1) {
    console.warn(
      '[useHistoryRoute] chỉ nên set một trong userId/deviceId/vehicleId — ' +
        'backend chỉ dùng một theo ưu tiên userId > vehicleId > deviceId.',
    )
  }
  const enabled = (options.enabled ?? true) && !!target
  const client = useClient()
  return useFetch(
    // `enabled` đã chặn khi target rỗng; nhánh `[]` chỉ để khỏi phải dùng `!`
    // (không phụ thuộc ngầm vào hành vi của useFetch).
    () =>
      target
        ? LiveMapController.getHistoryRoute(target, startTime, endTime, { client })
        : Promise.resolve([]),
    [userId, deviceId, vehicleId, startTime, endTime, client],
    enabled,
    options.pollInterval,
  )
}

// ─── Report Hooks ─────────────────────────────────────────────────────────────

export interface UseReportOptions {
  from: number
  to: number
  userId?: string
  /** Chỉ lấy các user này (API lọc server-side). Bỏ trống = tất cả. */
  userIds?: string[]
  groupId?: string
  page?: number
  pageSize?: number
  sortBy?: string
  sortDesc?: boolean
  pollInterval?: number
  enabled?: boolean
}
export type UseActivityTimeReportOptions = Omit<UseReportOptions, 'sortBy' | 'sortDesc'>

function reportEnabled(o: { enabled?: boolean; from?: number; to?: number }): boolean {
  return (o.enabled ?? true) && !!o.from && !!o.to
}

// Dep key ổn định cho mảng userIds (array mới mỗi render không re-fetch khi id không đổi).
function userIdsKeyOf(userIds?: string[]): string {
  return userIds?.join(',') ?? ''
}

export function useTripSummaryReport(options: UseReportOptions): QueryResult<TripSummaryReportData> {
  const { from, to, userId, groupId, page, pageSize, sortBy, sortDesc } = options
  const client = useClient()
  return useFetch(
    () => ReportController.getTripSummary({ ...options, client }),
    [from, to, userId, userIdsKeyOf(options.userIds), groupId, page, pageSize, sortBy, sortDesc, client],
    reportEnabled(options),
    options.pollInterval,
    true, // skeletonOnRefetch — reload page/sort/filter shows skeleton like init
  )
}

export function useTripDetailReport(options: UseReportOptions): QueryResult<TripDetailReportData> {
  const { from, to, userId, groupId, page, pageSize, sortBy, sortDesc } = options
  const client = useClient()
  return useFetch(
    () => ReportController.getTripDetail({ ...options, client }),
    [from, to, userId, userIdsKeyOf(options.userIds), groupId, page, pageSize, sortBy, sortDesc, client],
    reportEnabled(options),
    options.pollInterval,
    true, // skeletonOnRefetch — reload page/sort/filter shows skeleton like init
  )
}

export function useFuelSummaryReport(options: UseReportOptions): QueryResult<FuelSummaryReportData> {
  const { from, to, userId, groupId, page, pageSize, sortBy, sortDesc } = options
  const client = useClient()
  return useFetch(
    () => ReportController.getFuelSummary({ ...options, client }),
    [from, to, userId, userIdsKeyOf(options.userIds), groupId, page, pageSize, sortBy, sortDesc, client],
    reportEnabled(options),
    options.pollInterval,
    true, // skeletonOnRefetch — reload page/sort/filter shows skeleton like init
  )
}

export function useFuelDetailReport(options: UseReportOptions): QueryResult<FuelDetailReportData> {
  const { from, to, userId, groupId, page, pageSize, sortBy, sortDesc } = options
  const client = useClient()
  return useFetch(
    () => ReportController.getFuelDetail({ ...options, client }),
    [from, to, userId, userIdsKeyOf(options.userIds), groupId, page, pageSize, sortBy, sortDesc, client],
    reportEnabled(options),
    options.pollInterval,
    true, // skeletonOnRefetch — reload page/sort/filter shows skeleton like init
  )
}

export function useActivityTimeReport(options: UseActivityTimeReportOptions): QueryResult<ActivityTimeReportData> {
  const { from, to, userId, groupId, page, pageSize } = options
  const client = useClient()
  return useFetch(
    () => ReportController.getActivityTime({ ...options, client }),
    [from, to, userId, groupId, page, pageSize, client],
    reportEnabled(options),
    options.pollInterval,
    true, // skeletonOnRefetch — reload page/sort/filter shows skeleton like init
  )
}

// ─── Daily team report (tính phía client) ─────────────────────────────────────

export interface UseDailyTeamReportOptions {
  /** Ngày báo cáo — thời điểm bất kỳ trong ngày (ms hoặc Date). Mặc định hôm nay. */
  date?: number | Date
  /** Chỉ tính các user này. Bỏ trống = mọi user tenant thấy được. */
  userIds?: string[]
  /** Key metadata làm tên hiển thị. Mặc định lấy của Provider. */
  nameKey?: string
  /** Key metadata làm team. Mặc định lấy của Provider. */
  teamKey?: string
  /** Chỉ tính các team này (`""` = chưa có team). Rỗng = mọi team. */
  teamFilter?: string[]
  /** Ngưỡng đánh giá (giờ bắt đầu muộn, dừng lâu…). */
  rules?: DailyReportRules
  /** Số request lịch sử chạy song song. Mặc định 4. */
  concurrency?: number
  /** Tính tối đa bao nhiêu người (mỗi người một request lịch sử). Mặc định 300. */
  maxMembers?: number
  /** Tra lịch sử theo id nào của member — giống `LiveMap.historyTrackBy`. */
  trackBy?: HistoryTrackBy
  enabled?: boolean
}

export interface DailyTeamReportResult {
  /** 00:00 giờ local của ngày báo cáo (ms). */
  date: number
  /** Một dòng mỗi nhân viên trong phạm vi (sau `teamFilter`, tối đa
   *  `maxMembers`). Dòng chưa tính xong có `status: 'pending'`. */
  rows: DailyMemberSummary[]
  /** Số liệu gộp của `rows` (dòng `pending` chỉ đếm vào `pending`). */
  totals: DailyTotals
  /** Mọi team trong danh sách nhân viên (trước `teamFilter`) kèm số người. */
  teams: TeamOption[]
  progress: { done: number; total: number }
  /** Số người bị bỏ qua vì vượt `maxMembers`. */
  truncated: number
  /** Đang tải danh sách nhân viên lần đầu. */
  isLoading: boolean
  /** Còn dòng đang tính. */
  isComputing: boolean
  /** Lỗi tải danh sách nhân viên. Lỗi lịch sử của từng người nằm ở dòng đó. */
  error: Error | null
  /** Bỏ kết quả đã tính của ngày đang xem và tính lại. */
  refetch: () => void
}

const DAILY_DEFAULT_CONCURRENCY = 4
const DAILY_DEFAULT_MAX_MEMBERS = 300
/** Tải đủ danh sách nhân viên để không sót người của team nào; số người thực sự
 *  được tính lịch sử vẫn do `maxMembers` giới hạn. */
const DAILY_FETCH_MAX_USERS = 10_000

function placeholderMember(userId: string): MemberStatus {
  return {
    userId,
    name: userId,
    groupName: null,
    status: 'signal_lost',
    statusLabel: '',
    lat: 0,
    lng: 0,
  }
}

/**
 * Tổng kết một ngày của cả đội, tính hoàn toàn phía client: lấy danh sách
 * nhân viên (`gps-tracking/users`) rồi gọi lịch sử GPS từng người trong ngày
 * (`gps-tracking/history`, `DataSource=raw`) với số request song song giới hạn,
 * và tính số liệu bằng `summarizeDay`. Kết quả về tới đâu hiện tới đó.
 *
 * Mỗi người tốn một request, nên hợp với quy mô một team (vài chục tới vài
 * trăm người). Kết quả được giữ theo ngày + người: đổi team hay quay lại ngày
 * đã xem không phải gọi lại.
 */
export function useDailyTeamReport(
  options: UseDailyTeamReportOptions = {},
): DailyTeamReportResult {
  const ctx = useOptionalFleetwork()
  const client = ctx?.client
  const nameKey = options.nameKey ?? ctx?.memberNameKey
  const teamKey = options.teamKey ?? ctx?.teamKey
  const enabled = options.enabled ?? true
  const concurrency = Math.max(1, options.concurrency ?? DAILY_DEFAULT_CONCURRENCY)
  const maxMembers = Math.max(1, options.maxMembers ?? DAILY_DEFAULT_MAX_MEMBERS)
  const trackBy = options.trackBy
  const today = useStableDefault(() => Date.now())
  const dayStart = startOfDayMs(options.date ?? today)
  const rulesKey = JSON.stringify(resolveDailyRules(options.rules))
  const userIdsKey = options.userIds?.join(',') ?? ''
  const teamFilterKey = options.teamFilter?.join('\u0001') ?? ''

  const membersQ = useMembers({
    nameKey,
    teamKey,
    userIds: options.userIds,
    maxUsers: DAILY_FETCH_MAX_USERS,
    enabled,
  })

  // User được yêu cầu (`userIds`) mà API không trả về (chưa từng gửi GPS) vẫn
  // có một dòng để quản lý thấy họ không có dữ liệu.
  const allMembers = useMemo(() => {
    const list = membersQ.data ?? []
    const ids = cleanIds(options.userIds)
    if (!ids) return list
    const have = new Set(list.map((m) => m.userId))
    const missing = ids.filter((id) => !have.has(id)).map(placeholderMember)
    return missing.length ? [...list, ...missing] : list
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [membersQ.data, userIdsKey])

  const teams = useMemo(() => buildTeamOptions(allMembers), [allMembers])
  const inTeam = useMemo(
    () => filterByTeams(allMembers, options.teamFilter),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allMembers, teamFilterKey],
  )
  const scoped = useMemo(() => inTeam.slice(0, maxMembers), [inTeam, maxMembers])
  const scopedKey = scoped.map((m) => m.userId).join(',')

  const keyOf = useCallback(
    (m: MemberStatus) => `${dayStart}|${trackBy ?? ''}|${rulesKey}|${m.userId}`,
    [dayStart, trackBy, rulesKey],
  )

  const [results, setResults] = useState<Map<string, DailyMemberSummary>>(() => new Map())
  const resultsRef = useRef(results)
  resultsRef.current = results
  const scopedRef = useRef(scoped)
  scopedRef.current = scoped
  const inflightRef = useRef(new Set<string>())
  const [version, setVersion] = useState(0)

  const membersReady = membersQ.data !== undefined
  useEffect(() => {
    if (!enabled || !membersReady) return
    let cancelled = false
    const rules = JSON.parse(rulesKey) as DailyReportRules
    const dayEnd = endOfDayMs(dayStart)
    const todo = scopedRef.current.filter((m) => {
      const k = keyOf(m)
      return !resultsRef.current.has(k) && !inflightRef.current.has(k)
    })
    let next = 0
    // Hết lượt (đổi ngày/team/…) thì worker ngừng lấy việc mới; request đang
    // chạy vẫn ghi kết quả vì khoá đã gồm ngày + người nên không lẫn.
    const worker = async () => {
      while (!cancelled && next < todo.length) {
        const m = todo[next++]
        const k = keyOf(m)
        const base = {
          userId: m.userId,
          name: m.name,
          team: m.groupName ?? null,
          date: dayStart,
          member: m,
        }
        inflightRef.current.add(k)
        let row: DailyMemberSummary
        try {
          const route = await LiveMapController.getHistoryComparison(
            historyTargetOf(m, trackBy),
            dayStart,
            dayEnd,
            { dataSource: 'raw', client },
          )
          row = { ...base, ...summarizeDay(route.points, route.routeSummary, dayStart, rules) }
        } catch (e) {
          row = emptyMemberSummary(base, 'error', e instanceof Error ? e.message : String(e))
        } finally {
          inflightRef.current.delete(k)
        }
        setResults((prev) => new Map(prev).set(k, row))
      }
    }
    for (let i = 0; i < Math.min(concurrency, todo.length); i++) void worker()
    return () => {
      cancelled = true
    }
  }, [enabled, membersReady, scopedKey, dayStart, rulesKey, trackBy, client, concurrency, version, keyOf])

  const rows = useMemo(
    () =>
      scoped.map(
        (m) =>
          results.get(keyOf(m)) ??
          emptyMemberSummary(
            { userId: m.userId, name: m.name, team: m.groupName ?? null, date: dayStart, member: m },
            'pending',
          ),
      ),
    [scoped, results, keyOf, dayStart],
  )
  const totals = useMemo(() => summarizeTotals(rows), [rows])
  const done = rows.length - totals.pending

  const refetchMembers = membersQ.refetch
  const refetch = useCallback(() => {
    const prefix = `${dayStart}|`
    setResults((prev) => {
      const next = new Map<string, DailyMemberSummary>()
      for (const [k, v] of prev) if (!k.startsWith(prefix)) next.set(k, v)
      return next
    })
    refetchMembers()
    setVersion((v) => v + 1)
  }, [dayStart, refetchMembers])

  return {
    date: dayStart,
    rows,
    totals,
    teams,
    progress: { done, total: rows.length },
    truncated: inTeam.length - scoped.length,
    isLoading: membersQ.isLoading || (enabled && !membersReady && !membersQ.error),
    isComputing: done < rows.length,
    error: membersQ.error,
    refetch,
  }
}
