import * as React from 'react'
import { format } from 'date-fns'
import {
  ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Eye, FileSpreadsheet,
  RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { TableCell, TableRow } from '@/components/ui/table'
import { TeamFilter } from '@/components/livemap/MemberList'
import { useDailyTeamReport } from '@/hooks'
import {
  DAILY_FLAGS, resolveDailyRules, startOfDayMs, summarizeByTeam, summarizeTotals,
  type DailyDayStatus, type DailyFlag, type DailyMemberSummary,
  type DailyReportRules,
} from '@/lib/daily-summary'
import { createTranslator, type TFn } from '@/lib/i18n'
import type { HistoryTrackBy } from '@/lib/types'
import { cn } from '@/lib/utils'
import { buildXlsx, downloadBlob, type XlsxCell } from '@/lib/xlsx'
import { useFleetwork } from '@/provider/FleetworkProvider'
import { ReportEmptyRow, ReportShell, ReportTableSkeletonRows } from './shared'
import {
  IDX_C, IDX_H, NUM, ScrollTable, SortableHead, STRIPE, TH_R, toggleSort,
  type SortState,
} from './views'

// ── Props ─────────────────────────────────────────────────────────────────────

export interface DailyTeamReportProps {
  /** Ngày đang xem (controlled) — thời điểm bất kỳ trong ngày. */
  date?: number | Date
  /** Ngày mở đầu khi không dùng `date`. Mặc định hôm nay. */
  defaultDate?: number | Date
  /** Gọi khi người dùng đổi ngày (nhận 00:00 của ngày mới). */
  onDateChange?: (date: Date) => void
  /** Chỉ tính các user này. Bỏ trống = mọi user mà API key thấy được. */
  userIds?: string[]
  /** Key metadata làm tên hiển thị. Ghi đè `memberNameKey` của Provider. */
  memberNameKey?: string
  /** Key metadata làm team. Ghi đè `teamKey` của Provider. */
  teamKey?: string
  /** Chỉ tính các team này (controlled; `""` = chưa có team). */
  teamFilter?: string[]
  /** Gọi khi người dùng đổi team trên dropdown (mảng rỗng = mọi team). */
  onTeamFilterChange?: (teams: string[]) => void
  /** Hiện dropdown lọc team (khi có dữ liệu team). Default `true`. */
  showTeamFilter?: boolean
  /** Hiện nút xuất Excel. Default `true`. */
  showExport?: boolean
  /** Ngưỡng đánh giá: giờ bắt đầu muộn, dừng lâu, mất tín hiệu, đi ít… */
  rules?: DailyReportRules
  /** Số request lịch sử chạy song song. Default `4`. */
  concurrency?: number
  /** Tính tối đa bao nhiêu người. Default `300`. */
  maxMembers?: number
  /** Tra lịch sử theo id nào của member — giống `LiveMap.historyTrackBy`. */
  historyTrackBy?: HistoryTrackBy
  /** Có prop này thì mỗi dòng có nút "Xem lộ trình" gọi hàm này. */
  onUserClick?: (row: DailyMemberSummary) => void
  onBack?: () => void
  onError?: (error: Error) => void
  className?: string
  style?: React.CSSProperties
}

// ── Formatters ────────────────────────────────────────────────────────────────

const DASH = '—'

function fmtClock(ms: number | null): string {
  if (ms == null) return DASH
  return new Date(ms).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

function fmtMinutesOfDay(min: number | null): string {
  if (min == null) return DASH
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}

function fmtDuration(ms: number, t: TFn): string {
  const total = Math.round(ms / 60_000)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h > 0) return `${h}${t('unit.h')} ${String(m).padStart(2, '0')}${t('unit.m')}`
  return `${m}${t('unit.m')}`
}

const toMinutes = (ms: number) => Math.round(ms / 60_000)
const fill = (s: string, vars: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`))

// ── Styles ────────────────────────────────────────────────────────────────────

const STATUS_STYLE: Record<DailyDayStatus, string> = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  idle: 'bg-amber-50 text-amber-700 border-amber-200',
  no_data: 'bg-slate-50 text-slate-500 border-slate-200',
  error: 'bg-red-50 text-red-600 border-red-200',
  pending: 'bg-muted text-muted-foreground border-border',
}

const FLAG_STYLE: Record<DailyFlag, string> = {
  late_start: 'bg-orange-50 text-orange-700 border-orange-200',
  early_end: 'bg-orange-50 text-orange-700 border-orange-200',
  long_stop: 'bg-rose-50 text-rose-700 border-rose-200',
  long_signal_lost: 'bg-slate-100 text-slate-600 border-slate-300',
  low_distance: 'bg-amber-50 text-amber-700 border-amber-200',
}

const STATUS_RANK: Record<DailyDayStatus, number> = {
  active: 0, idle: 1, no_data: 2, error: 3, pending: 4,
}

type ViewFilter = 'all' | 'flagged' | 'idle' | 'no_data' | 'error'

const SORTERS: Record<string, (r: DailyMemberSummary) => number | string | null> = {
  name: (r) => r.name,
  team: (r) => r.team ?? '',
  status: (r) => STATUS_RANK[r.status],
  firstMoveAt: (r) => r.firstMoveAt,
  lastMoveAt: (r) => r.lastMoveAt,
  distanceKm: (r) => r.distanceKm,
  movingMs: (r) => r.movingMs,
  stoppedMs: (r) => r.stoppedMs,
  lostGpsMs: (r) => r.lostGpsMs,
  stops: (r) => r.stops.length,
  longestStopMs: (r) => r.longestStopMs,
  flags: (r) => r.flags.length,
}

/** Sắp xếp; dòng đang tính và giá trị trống luôn nằm cuối. */
function sortRows(rows: DailyMemberSummary[], sort: SortState): DailyMemberSummary[] {
  const get = SORTERS[sort.key] ?? SORTERS.distanceKm
  const dir = sort.desc ? -1 : 1
  return [...rows].sort((a, b) => {
    const pa = a.status === 'pending'
    const pb = b.status === 'pending'
    if (pa !== pb) return pa ? 1 : -1
    const va = get(a)
    const vb = get(b)
    if (va == null && vb == null) return 0
    if (va == null) return 1
    if (vb == null) return -1
    if (typeof va === 'string' || typeof vb === 'string') {
      return String(va).localeCompare(String(vb), 'vi', { numeric: true }) * dir
    }
    return (va - vb) * dir
  })
}

function flagHint(flag: DailyFlag, rules: Required<DailyReportRules>, t: TFn): string {
  const v =
    flag === 'late_start' ? rules.lateStartAfter
    : flag === 'early_end' ? rules.earlyEndBefore
    : flag === 'long_stop' ? rules.longStopMinutes
    : flag === 'long_signal_lost' ? rules.longSignalLostMinutes
    : rules.minDistanceKm
  return fill(t(`daily.flagHint.${flag}`), { v: v ?? '' })
}

// ── Excel ─────────────────────────────────────────────────────────────────────

export interface BuildDailyWorkbookOptions {
  /** Ngày báo cáo (bất kỳ thời điểm trong ngày). */
  date: number | Date
  /** Ngưỡng đã dùng để tính — ghi vào sheet Tổng quan. */
  rules?: DailyReportRules
  /** Bộ dịch cho tiêu đề cột. Mặc định tiếng Việt. */
  t?: TFn
}

/**
 * Dựng file Excel cho báo cáo ngày: Tổng quan, Theo team (khi có team),
 * Chi tiết, Điểm dừng. Thời lượng ghi bằng phút (số) để lọc / cộng trong
 * Excel. Bỏ qua dòng đang tính.
 */
export function buildDailyWorkbook(
  rows: DailyMemberSummary[],
  options: BuildDailyWorkbookOptions,
): Blob {
  const t = options.t ?? createTranslator('vi')
  const rules = resolveDailyRules(options.rules)
  const done = rows.filter((r) => r.status !== 'pending')
  const totals = summarizeTotals(done)
  const byTeam = summarizeByTeam(done)
  const hasTeams = done.some((r) => r.team != null)
  const teamLabel = (team: string | null) => team ?? t('team.none')
  const flagText = (flags: DailyFlag[]) => flags.map((f) => t(`daily.flag.${f}`)).join(', ')
  const off = t('daily.rule.off')

  const overview: XlsxCell[][] = [
    [t('daily.col.metric'), t('daily.col.value')],
    [t('daily.overview.date'), format(startOfDayMs(options.date), 'dd/MM/yyyy')],
    [t('daily.overview.members'), totals.members],
    [t('daily.status.active'), totals.active],
    [t('daily.status.idle'), totals.idle],
    [t('daily.status.no_data'), totals.noData],
    [t('daily.status.error'), totals.errors],
    [t('daily.overview.totalDistance'), totals.totalDistanceKm],
    [t('daily.overview.avgDistance'), totals.avgDistanceKm],
    [t('daily.overview.avgMoving'), toMinutes(totals.avgMovingMs)],
    [t('daily.kpi.start'), fmtMinutesOfDay(totals.avgStartMinutes)],
    [t('daily.kpi.flagged'), totals.flagged],
    ...DAILY_FLAGS.map((f): XlsxCell[] => [t(`daily.flag.${f}`), totals.flagCounts[f]]),
    [t('daily.rule.lateStart'), rules.lateStartAfter ?? off],
    [t('daily.rule.earlyEnd'), rules.earlyEndBefore ?? off],
    [t('daily.rule.longStop'), rules.longStopMinutes],
    [t('daily.rule.longLost'), rules.longSignalLostMinutes],
    [t('daily.rule.minDistance'), rules.minDistanceKm || off],
    [t('daily.rule.minStop'), rules.minStopMinutes],
    [t('daily.overview.exportedAt'), new Date().toLocaleString('vi-VN', { hour12: false })],
  ]

  const teamSheet: XlsxCell[][] = [
    [
      t('daily.col.team'), t('daily.overview.members'), t('daily.status.active'),
      t('daily.overview.totalDistance'), t('daily.overview.avgDistance'),
      t('daily.overview.avgMoving'), t('daily.col.avgStart'), t('daily.kpi.flagged'),
    ],
    ...byTeam.map(({ team, totals: x }): XlsxCell[] => [
      teamLabel(team), x.members, x.active, x.totalDistanceKm, x.avgDistanceKm,
      toMinutes(x.avgMovingMs), fmtMinutesOfDay(x.avgStartMinutes), x.flagged,
    ]),
  ]

  const min = (key: string) => fill(t('daily.col.minutes'), { label: t(key) })
  const detail: XlsxCell[][] = [
    [
      t('daily.col.employeeId'), t('reports.col.employee'), t('daily.col.team'),
      t('daily.col.status'), t('daily.col.start'), t('daily.col.end'),
      t('daily.col.distance'), min('daily.col.moving'), min('daily.col.stopped'),
      min('daily.col.lost'), t('daily.col.stops'), min('daily.col.longestStop'),
      t('daily.col.maxSpeed'), t('daily.col.points'), t('daily.col.flags'),
      t('daily.col.error'),
    ],
    ...done.map((r): XlsxCell[] => [
      r.userId, r.name, teamLabel(r.team), t(`daily.status.${r.status}`),
      r.firstMoveAt == null ? null : fmtClock(r.firstMoveAt),
      r.lastMoveAt == null ? null : fmtClock(r.lastMoveAt),
      r.distanceKm, toMinutes(r.movingMs), toMinutes(r.stoppedMs),
      toMinutes(r.lostGpsMs), r.stops.length, toMinutes(r.longestStopMs),
      r.maxSpeedKmh, r.pointCount, flagText(r.flags), r.error ?? null,
    ]),
  ]

  const stops: XlsxCell[][] = [
    [
      t('daily.col.employeeId'), t('reports.col.employee'), t('daily.col.team'),
      t('daily.col.start'), t('daily.col.end'), t('daily.col.duration'),
      t('daily.col.lat'), t('daily.col.lng'),
    ],
    ...done.flatMap((r) =>
      r.stops.map((s): XlsxCell[] => [
        r.userId, r.name, teamLabel(r.team), fmtClock(s.startAt), fmtClock(s.endAt),
        toMinutes(s.durationMs), s.lat, s.lng,
      ]),
    ),
  ]

  return buildXlsx([
    { name: t('daily.sheet.overview'), rows: overview },
    ...(hasTeams ? [{ name: t('daily.sheet.byTeam'), rows: teamSheet }] : []),
    { name: t('daily.sheet.detail'), rows: detail },
    { name: t('daily.sheet.stops'), rows: stops },
  ])
}

// ── Small pieces ──────────────────────────────────────────────────────────────

function Kpi({ label, value, sub, tone }: {
  label: string
  value: React.ReactNode
  sub?: React.ReactNode
  tone?: string
}) {
  return (
    <div className="min-w-0 rounded-xl border border-border/60 bg-card px-4 py-3">
      <p className="truncate text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className={cn('mt-1 text-xl font-semibold tabular-nums text-foreground', tone)}>{value}</p>
      {sub && <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  )
}

function StatusBadge({ status, t }: { status: DailyDayStatus; t: TFn }) {
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap', STATUS_STYLE[status])}>
      {status === 'pending' && <RefreshCw className="mr-1 h-3 w-3 animate-spin" />}
      {t(`daily.status.${status}`)}
    </span>
  )
}

function FlagChips({ flags, rules, t }: { flags: DailyFlag[]; rules: Required<DailyReportRules>; t: TFn }) {
  if (!flags.length) return <span className="text-muted-foreground">{DASH}</span>
  return (
    <div className="flex flex-wrap gap-1">
      {flags.map((f) => (
        <span
          key={f}
          title={flagHint(f, rules, t)}
          className={cn('inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap', FLAG_STYLE[f])}
        >
          {t(`daily.flag.${f}`)}
        </span>
      ))}
    </div>
  )
}

function RowDetail({ row, rules, t }: { row: DailyMemberSummary; rules: Required<DailyReportRules>; t: TFn }) {
  if (row.status === 'error') {
    return <p className="text-[12px] text-red-600">{row.error}</p>
  }
  if (row.status === 'no_data') {
    return <p className="text-[12px] text-muted-foreground">{t('daily.status.no_data')}</p>
  }
  return (
    // sticky + max-w: bảng chi tiết rất rộng, giữ phần này trong vùng nhìn thấy khi cuộn ngang
    <div className="sticky left-5 max-w-xl space-y-2 whitespace-normal text-[12px]">
      <p className="text-muted-foreground">
        {fill(t('daily.detail.gps'), {
          from: fmtClock(row.firstSeenAt),
          to: fmtClock(row.lastSeenAt),
          points: row.pointCount,
          speed: Math.round(row.maxSpeedKmh),
        })}
      </p>
      {row.flags.length > 0 && (
        <ul className="list-inside list-disc text-foreground">
          {row.flags.map((f) => <li key={f}>{flagHint(f, rules, t)}</li>)}
        </ul>
      )}
      <div>
        <p className="font-medium text-foreground">
          {fill(t(row.stops.length ? 'daily.detail.stops' : 'daily.detail.noStops'), { n: rules.minStopMinutes })}
        </p>
        {row.stops.length > 0 && (
          <ol className="mt-1 space-y-0.5">
            {row.stops.map((s) => (
              <li key={s.startAt} className="flex items-baseline gap-2 tabular-nums">
                <span className="font-medium text-foreground">{fmtClock(s.startAt)} – {fmtClock(s.endAt)}</span>
                <span className={cn(s.durationMs >= rules.longStopMinutes * 60_000 ? 'font-semibold text-rose-600' : 'text-muted-foreground')}>
                  {fmtDuration(s.durationMs, t)}
                </span>
                <span className="truncate text-[11px] text-muted-foreground">
                  {s.lat.toFixed(5)}, {s.lng.toFixed(5)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}

// ── Component ─────────────────────────────────────────────────────────────────

/**
 * Báo cáo tổng kết ngày cho quản lý: mỗi nhân viên một dòng với giờ bắt đầu /
 * kết thúc di chuyển, quãng đường, thời gian di chuyển / dừng / mất tín hiệu,
 * số lần dừng và các dấu hiệu cần chú ý; kèm số liệu gộp cả đội và theo team.
 * Tính hoàn toàn phía client từ lịch sử GPS (xem `useDailyTeamReport`).
 */
export function DailyTeamReport({
  date: dateProp,
  defaultDate,
  onDateChange,
  userIds,
  memberNameKey,
  teamKey,
  teamFilter: teamFilterProp,
  onTeamFilterChange,
  showTeamFilter = true,
  showExport = true,
  rules,
  concurrency,
  maxMembers,
  historyTrackBy,
  onUserClick,
  onBack,
  onError,
  className,
  style,
}: DailyTeamReportProps) {
  const { t } = useFleetwork()

  // Ngày: controlled qua `date`, không thì state nội bộ.
  const [innerDate, setInnerDate] = React.useState(() => startOfDayMs(defaultDate ?? Date.now()))
  const dayStart = dateProp != null ? startOfDayMs(dateProp) : innerDate
  const todayStart = startOfDayMs(Date.now())
  const setDay = (d: number | Date) => {
    const s = startOfDayMs(d)
    if (dateProp == null) setInnerDate(s)
    onDateChange?.(new Date(s))
  }
  const shiftDay = (delta: number) => {
    const d = new Date(dayStart)
    d.setDate(d.getDate() + delta)
    setDay(d)
  }

  // Team: controlled qua `teamFilter`, không thì state nội bộ.
  const [innerTeams, setInnerTeams] = React.useState<string[] | undefined>(undefined)
  const teamFilter = teamFilterProp ?? innerTeams
  const teamInteractive = teamFilterProp == null || !!onTeamFilterChange
  const setTeams = (teams: string[]) => {
    if (teamFilterProp == null) setInnerTeams(teams.length ? teams : undefined)
    onTeamFilterChange?.(teams)
  }

  const report = useDailyTeamReport({
    date: dayStart,
    userIds,
    nameKey: memberNameKey,
    teamKey,
    teamFilter,
    rules,
    concurrency,
    maxMembers,
    trackBy: historyTrackBy,
  })
  const { rows, totals, teams, progress, truncated, isLoading, isComputing, error, refetch } = report

  React.useEffect(() => {
    if (error && onError) onError(error)
  }, [error, onError])

  const resolvedRules = React.useMemo(() => resolveDailyRules(rules), [rules])
  const teamEnabled = teams.some((o) => o.team !== '')
  const byTeam = React.useMemo(
    () => (teamEnabled ? summarizeByTeam(rows) : []),
    [teamEnabled, rows],
  )

  const [view, setView] = React.useState<ViewFilter>('all')
  const [sort, setSort] = React.useState<SortState>({ key: 'distanceKm', desc: true })
  const [expanded, setExpanded] = React.useState<Set<string>>(() => new Set())
  const toggleExpanded = (userId: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) next.delete(userId)
      else next.add(userId)
      return next
    })

  const visible = React.useMemo(() => {
    const filtered = rows.filter((r) => {
      switch (view) {
        case 'flagged': return r.flags.length > 0
        case 'idle': return r.status === 'idle'
        case 'no_data': return r.status === 'no_data'
        case 'error': return r.status === 'error'
        default: return true
      }
    })
    return sortRows(filtered, sort)
  }, [rows, view, sort])

  const handleSort = React.useCallback((k: string) => setSort((p) => toggleSort(p, k)), [])

  const exportExcel = () => {
    const blob = buildDailyWorkbook(rows, { date: dayStart, rules, t })
    downloadBlob(blob, `daily-report_${format(dayStart, 'yyyyMMdd')}.xlsx`)
  }

  const topFlags = DAILY_FLAGS
    .filter((f) => totals.flagCounts[f] > 0)
    .sort((a, b) => totals.flagCounts[b] - totals.flagCounts[a])
    .slice(0, 2)
    .map((f) => `${totals.flagCounts[f]} ${t(`daily.flag.${f}`)}`)
    .join(' · ')

  const views: { v: ViewFilter; label: string; count: number }[] = [
    { v: 'all', label: t('daily.view.all'), count: rows.length },
    { v: 'flagged', label: t('daily.view.flagged'), count: totals.flagged },
    { v: 'idle', label: t('daily.view.idle'), count: totals.idle },
    { v: 'no_data', label: t('daily.view.noData'), count: totals.noData },
    ...(totals.errors ? [{ v: 'error' as const, label: t('daily.view.error'), count: totals.errors }] : []),
  ]

  // #, nhân viên, trạng thái, bắt đầu, kết thúc, km, di chuyển, dừng, mất
  // tín hiệu, số lần dừng, dừng lâu nhất, cần chú ý (+ team, + thao tác, + mũi tên)
  const COLS = 12 + (teamEnabled ? 1 : 0) + (onUserClick ? 1 : 0) + 1
  const isToday = dayStart === todayStart

  return (
    <div className={cn('w-full', className)} style={style}>
      <ReportShell
        loading={isComputing}
        title={t('reports.daily.title')}
        subtitle={t('reports.daily.subtitle')}
        onBack={onBack}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <Button
                variant="outline" size="icon" className="h-8 w-8"
                title={t('daily.prevDay')} aria-label={t('daily.prevDay')}
                onClick={() => shiftDay(-1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <DatePicker
                value={new Date(dayStart)}
                onChange={(d) => setDay(d)}
                maxDate={new Date()}
                className="h-8"
              />
              <Button
                variant="outline" size="icon" className="h-8 w-8"
                title={t('daily.nextDay')} aria-label={t('daily.nextDay')}
                disabled={dayStart >= todayStart}
                onClick={() => shiftDay(1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            {showTeamFilter && teamEnabled && (
              <TeamFilter
                teams={teams}
                value={teamFilter}
                onChange={teamInteractive ? setTeams : undefined}
                t={t}
                className="mt-0 h-8 w-[180px]"
              />
            )}
            <Button
              variant="outline" size="sm" className="h-8 gap-1.5 text-[12px]"
              onClick={refetch} disabled={isLoading}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', isComputing && 'animate-spin')} />
              {t('daily.refresh')}
            </Button>
            {showExport && (
              <Button
                variant="outline" size="sm" className="h-8 gap-1.5 text-[12px]"
                onClick={exportExcel} disabled={isComputing || !rows.length}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {t('daily.export')}
              </Button>
            )}
          </div>
        }
      >
        {/* Tiến độ */}
        {isComputing && (
          <div className="h-0.5 w-full bg-muted">
            <div
              className="h-full bg-primary transition-[width] duration-300"
              style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
            />
          </div>
        )}

        <div className="space-y-4 p-4 sm:p-5">
          {/* Thông báo */}
          {(error || isComputing || truncated > 0 || isToday) && (
            <div className="space-y-1 text-[12px]">
              {error && (
                <p className="text-red-600">
                  {t('common.error')}: {error.message}{' '}
                  <button type="button" className="underline" onClick={refetch}>{t('common.retry')}</button>
                </p>
              )}
              {isComputing && (
                <p className="text-muted-foreground">
                  {fill(t('daily.computing'), { done: progress.done, total: progress.total })}
                </p>
              )}
              {truncated > 0 && (
                <p className="text-amber-700">
                  {fill(t('daily.truncated'), { n: rows.length, total: rows.length + truncated })}
                </p>
              )}
              {isToday && !isComputing && <p className="text-muted-foreground">{t('daily.todayPartial')}</p>}
            </div>
          )}

          {/* KPI */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            <Kpi
              label={t('daily.kpi.working')}
              value={<>{totals.active}<span className="text-sm font-normal text-muted-foreground"> / {totals.members + totals.pending}</span></>}
              sub={fill(t('daily.kpi.workingSub'), { idle: totals.idle, noData: totals.noData })}
            />
            <Kpi
              label={t('daily.kpi.distance')}
              value={<>{totals.totalDistanceKm.toFixed(1)}<span className="text-sm font-normal text-muted-foreground"> km</span></>}
              sub={fill(t('daily.kpi.distanceSub'), { avg: totals.avgDistanceKm.toFixed(1) })}
            />
            <Kpi
              label={t('daily.kpi.moving')}
              value={totals.active ? fmtDuration(totals.avgMovingMs, t) : DASH}
              sub={fill(t('daily.kpi.movingSub'), { total: fmtDuration(totals.totalMovingMs, t) })}
            />
            <Kpi
              label={t('daily.kpi.start')}
              value={fmtMinutesOfDay(totals.avgStartMinutes)}
              sub={resolvedRules.lateStartAfter ? fill(t('daily.kpi.startSub'), { time: resolvedRules.lateStartAfter }) : undefined}
            />
            <Kpi
              label={t('daily.kpi.flagged')}
              value={totals.flagged}
              tone={totals.flagged ? 'text-rose-600' : undefined}
              sub={topFlags || t('daily.kpi.flaggedSub')}
            />
          </div>

          {/* Theo team */}
          {byTeam.length >= 2 && (
            <div className="overflow-hidden rounded-xl border border-border/60">
              <div className="flex items-baseline justify-between gap-2 border-b border-border/40 bg-muted/30 px-4 py-2">
                <p className="text-[13px] font-semibold text-foreground">{t('daily.byTeam')}</p>
                {teamInteractive && <p className="text-[11px] text-muted-foreground">{t('daily.byTeamHint')}</p>}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-border/40">
                      <th className="h-9 px-3 text-left text-[11px] font-semibold text-muted-foreground">{t('daily.col.team')}</th>
                      <th className={TH_R}>{t('daily.col.members')}</th>
                      <th className={TH_R}>{t('daily.col.distance')}</th>
                      <th className={TH_R}>{t('daily.col.avgDistance')}</th>
                      <th className={TH_R}>{t('daily.col.avgMoving')}</th>
                      <th className={TH_R}>{t('daily.col.avgStart')}</th>
                      <th className={TH_R}>{t('daily.kpi.flagged')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byTeam.map(({ team, totals: x }, i) => (
                      <tr
                        key={team ?? '__none__'}
                        className={cn('border-b border-border/30 last:border-0', STRIPE(i), teamInteractive && 'cursor-pointer hover:bg-muted/40')}
                        onClick={teamInteractive ? () => setTeams([team ?? '']) : undefined}
                      >
                        <td className={cn('whitespace-nowrap px-3 py-2 text-[13px] font-medium', !team && 'italic text-muted-foreground')}>
                          {team ?? t('team.none')}
                        </td>
                        <td className={cn(NUM, 'px-3')}>{x.active} / {x.members + x.pending}</td>
                        <td className={cn(NUM, 'px-3')}>{x.totalDistanceKm.toFixed(1)}</td>
                        <td className={cn(NUM, 'px-3')}>{x.avgDistanceKm.toFixed(1)}</td>
                        <td className={cn(NUM, 'px-3')}>{x.active ? fmtDuration(x.avgMovingMs, t) : DASH}</td>
                        <td className={cn(NUM, 'px-3')}>{fmtMinutesOfDay(x.avgStartMinutes)}</td>
                        <td className={cn(NUM, 'px-3', x.flagged > 0 && 'font-semibold text-rose-600')}>{x.flagged}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Lọc nhanh */}
          <div className="flex flex-wrap items-center gap-1.5">
            {views.map(({ v, label, count }) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={cn(
                  'flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors',
                  view === v
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-border/60 bg-background text-muted-foreground hover:bg-muted',
                )}
              >
                {label}
                <span className="tabular-nums font-semibold">{count}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Bảng chi tiết */}
        <div className="border-t border-border/40">
          <ScrollTable>
            <thead className="sticky top-0 z-20 border-b border-border/40 bg-card">
              <tr>
                <th className={IDX_H}>#</th>
                <SortableHead label={t('reports.col.employee')} sortKey="name" sort={sort} onSort={handleSort} right={false} className="min-w-[160px]" />
                {teamEnabled && (
                  <SortableHead label={t('daily.col.team')} sortKey="team" sort={sort} onSort={handleSort} right={false} />
                )}
                <SortableHead label={t('daily.col.status')} sortKey="status" sort={sort} onSort={handleSort} right={false} />
                <SortableHead label={t('daily.col.start')} sortKey="firstMoveAt" sort={sort} onSort={handleSort} />
                <SortableHead label={t('daily.col.end')} sortKey="lastMoveAt" sort={sort} onSort={handleSort} />
                <SortableHead label={t('daily.col.distance')} sortKey="distanceKm" sort={sort} onSort={handleSort} />
                <SortableHead label={t('daily.col.moving')} sortKey="movingMs" sort={sort} onSort={handleSort} />
                <SortableHead label={t('daily.col.stopped')} sortKey="stoppedMs" sort={sort} onSort={handleSort} />
                <SortableHead label={t('daily.col.lost')} sortKey="lostGpsMs" sort={sort} onSort={handleSort} />
                <SortableHead label={t('daily.col.stops')} sortKey="stops" sort={sort} onSort={handleSort} />
                <SortableHead label={t('daily.col.longestStop')} sortKey="longestStopMs" sort={sort} onSort={handleSort} />
                <SortableHead label={t('daily.col.flags')} sortKey="flags" sort={sort} onSort={handleSort} right={false} />
                {onUserClick && <th className={TH_R}>{t('reports.col.action')}</th>}
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <ReportTableSkeletonRows rows={8} cols={COLS} />
              ) : !visible.length ? (
                rows.length ? <ReportEmptyRow colSpan={COLS} /> : (
                  <TableRow>
                    <TableCell colSpan={COLS} className="h-24 text-center text-[13px] text-muted-foreground">
                      {t('daily.empty')}
                    </TableCell>
                  </TableRow>
                )
              ) : (
                visible.map((r, i) => {
                  const open = expanded.has(r.userId)
                  const pending = r.status === 'pending'
                  const cell = (v: React.ReactNode) =>
                    pending ? <span className="text-muted-foreground/50">{DASH}</span> : v
                  return (
                    <React.Fragment key={r.userId}>
                      <TableRow
                        className={cn('cursor-pointer border-border/30 hover:bg-muted/30', STRIPE(i), open && 'bg-muted/30')}
                        onClick={() => { if (!pending) toggleExpanded(r.userId) }}
                      >
                        <TableCell className={IDX_C}>{i + 1}</TableCell>
                        <TableCell className="text-[13px] font-medium">
                          <span className="block max-w-[220px] truncate" title={r.name}>{r.name}</span>
                        </TableCell>
                        {teamEnabled && (
                          <TableCell className={cn('text-[12px] whitespace-nowrap', !r.team && 'italic text-muted-foreground')}>
                            {r.team ?? t('team.none')}
                          </TableCell>
                        )}
                        <TableCell><StatusBadge status={r.status} t={t} /></TableCell>
                        <TableCell className={cn(NUM, r.flags.includes('late_start') && 'font-semibold text-orange-600')}>
                          {cell(fmtClock(r.firstMoveAt))}
                        </TableCell>
                        <TableCell className={cn(NUM, r.flags.includes('early_end') && 'font-semibold text-orange-600')}>
                          {cell(fmtClock(r.lastMoveAt))}
                        </TableCell>
                        <TableCell className={cn(NUM, r.flags.includes('low_distance') && 'font-semibold text-amber-600')}>
                          {cell(r.distanceKm.toFixed(1))}
                        </TableCell>
                        <TableCell className={NUM}>{cell(fmtDuration(r.movingMs, t))}</TableCell>
                        <TableCell className={NUM}>{cell(fmtDuration(r.stoppedMs, t))}</TableCell>
                        <TableCell className={cn(NUM, r.flags.includes('long_signal_lost') && 'font-semibold text-slate-700')}>
                          {cell(fmtDuration(r.lostGpsMs, t))}
                        </TableCell>
                        <TableCell className={NUM}>{cell(r.stops.length)}</TableCell>
                        <TableCell className={cn(NUM, r.flags.includes('long_stop') && 'font-semibold text-rose-600')}>
                          {cell(r.longestStopMs ? fmtDuration(r.longestStopMs, t) : DASH)}
                        </TableCell>
                        <TableCell>{cell(<FlagChips flags={r.flags} rules={resolvedRules} t={t} />)}</TableCell>
                        {onUserClick && (
                          <TableCell className="text-right">
                            <button
                              type="button"
                              title={t('daily.viewRoute')}
                              aria-label={t('daily.viewRoute')}
                              onClick={(e) => { e.stopPropagation(); onUserClick(r) }}
                              className="inline-flex items-center justify-center text-muted-foreground transition-colors hover:text-primary"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          </TableCell>
                        )}
                        <TableCell className="w-8 pr-3 text-muted-foreground">
                          {!pending && (open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />)}
                        </TableCell>
                      </TableRow>
                      {open && (
                        <TableRow className="border-border/30 bg-muted/20 hover:bg-muted/20">
                          <TableCell colSpan={COLS} className="px-5 py-3">
                            <RowDetail row={r} rules={resolvedRules} t={t} />
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
                  )
                })
              )}
            </tbody>
          </ScrollTable>
        </div>
      </ReportShell>
    </div>
  )
}
