import * as React from 'react'
import { ChevronDown, FileSpreadsheet, PanelLeftClose, PanelLeftOpen, Search, SignalZero, Users } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useFleetwork } from '@/provider/FleetworkProvider'
import { useMembers, type UseMembersOptions } from '@/hooks'
import { downloadMembersWorkbook } from '@/controllers/livemap/export'
import type { MemberStatus, MemberStatusKind } from '@/lib/types'
import type { TeamOption } from './teams'

const PAGE_SIZE = 50

const STATUS_DOT: Record<MemberStatusKind, string> = {
  moving:      'bg-emerald-500 shadow-[0_0_0_2px_rgba(16,185,129,0.2)]',
  stopped:     'bg-amber-400  shadow-[0_0_0_2px_rgba(251,191,36,0.2)]',
  signal_lost: 'bg-slate-400',
}

const STATUS_BADGE: Record<MemberStatusKind, string> = {
  moving:      'bg-emerald-50 text-emerald-700 border-emerald-200',
  stopped:     'bg-amber-50  text-amber-700  border-amber-200',
  signal_lost: 'bg-slate-50  text-slate-500  border-slate-200',
}

const STATUS_ORDER: Record<string, number> = { moving: 0, stopped: 1, signal_lost: 2 }

/** Thứ tự hiển thị của sidebar: đang chạy → dừng → mất tín hiệu, giữ thứ tự
 *  API trong cùng nhóm. Dùng chung với `autoOpenHistory` để "member đầu tiên"
 *  đúng là dòng đầu người dùng thấy. */
export function sortMembersForList(members: MemberStatus[]): MemberStatus[] {
  return [...members].sort(
    (a, b) => (STATUS_ORDER[a.status] ?? 3) - (STATUS_ORDER[b.status] ?? 3),
  )
}

function formatLastSeen(t: (key: string) => string, ts?: number): string {
  if (!ts) return ''
  const mins = Math.floor((Date.now() - ts) / 60_000)
  if (mins < 1) return t('time.justNow')
  if (mins < 60) return `${mins}${t('unit.m')}`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}${t('unit.h')}`
  return `${Math.floor(hrs / 24)}${t('unit.d')}`
}

/** Một dòng danh sách — React.memo để chỉ member thay đổi (hoặc đổi active)
 *  mới re-render, thay vì cả 3000 dòng mỗi lần list re-render. */
const MemberListItem = React.memo(function MemberListItem({
  member: m,
  isActive,
  onSelect,
  renderItem,
  t,
}: {
  member: MemberStatus
  isActive: boolean
  onSelect: (m: MemberStatus) => void
  renderItem?: (m: MemberStatus, def: React.ReactNode) => React.ReactNode
  t: (key: string) => string
}) {
  const initials = (m.name ?? m.userId).slice(0, 2).toUpperCase()
  const defaultItem = (
    <div className={cn(
      'group relative flex items-center gap-3 px-3.5 py-2.5 transition-colors',
      isActive
        ? 'bg-primary/8 border-l-2 border-l-primary'
        : 'hover:bg-muted/50 border-l-2 border-l-transparent'
    )}>
      <div className="relative shrink-0">
        <div className={cn(
          'flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-bold text-white',
          m.status === 'moving' ? 'bg-emerald-500'
            : m.status === 'stopped' ? 'bg-amber-400'
            : 'bg-slate-400'
        )}>
          {initials}
        </div>
        <span className={cn(
          'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-card',
          STATUS_DOT[m.status]
        )} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1.5">
          <span className="truncate text-[13px] font-medium text-foreground leading-none">
            {m.name ?? m.userId}
          </span>
          {m.status !== 'moving' && m.lastSeenAt && (
            <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
              {formatLastSeen(t, m.lastSeenAt)}
            </span>
          )}
        </div>
        <div className="mt-1 flex items-center gap-1.5">
          <Badge
            variant="outline"
            className={cn('h-4 px-1.5 text-[10px] font-normal rounded-full border', STATUS_BADGE[m.status])}
          >
            {m.status === 'moving' ? t('list.moving')
              : m.status === 'stopped' ? t('list.stopped')
              : t('list.lost')}
          </Badge>
          {m.speed != null && m.speed > 0 && (
            <span className="text-[10px] text-muted-foreground tabular-nums">{m.speed} km/h</span>
          )}
        </div>
        {/* Dòng riêng: chung dòng với nhãn trạng thái + tốc độ thì không đủ chỗ */}
        {m.groupName && (
          <p className="mt-1 truncate text-[10px] leading-none text-muted-foreground" title={m.groupName}>
            {m.groupName}
          </p>
        )}
        {m.lastAddress && (
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground/70">{m.lastAddress}</p>
        )}
      </div>
    </div>
  )
  const content = renderItem ? renderItem(m, defaultItem) : defaultItem
  return (
    <div
      onClick={() => onSelect(m)}
      className="cursor-pointer border-b border-border/30 last:border-0"
    >
      {content}
    </div>
  )
})

export interface MemberListProps extends UseMembersOptions {
  members?: MemberStatus[]
  isLoading?: boolean
  activeUserId?: string | null
  onItemClick?: (member: MemberStatus) => void
  collapseOnSelect?: boolean
  renderItem?: (member: MemberStatus, defaultRender: React.ReactNode) => React.ReactNode
  position?: 'left' | 'right'
  className?: string
  style?: React.CSSProperties
  /** Hiện nút xuất Excel trên header. Default `true`. */
  showExport?: boolean
  /** Danh sách ĐẦY ĐỦ (chưa lọc status) — nguồn cho export + số đếm trên chip.
   *  Mặc định dùng `members`. */
  exportAllMembers?: MemberStatus[]
  /** Bộ lọc status đang áp — nút Excel xuất đúng theo bộ lọc này (rỗng = tất cả). */
  exportStatuses?: MemberStatusKind[]
  /** Hiện hàng chip lọc theo trạng thái dưới ô tìm kiếm. Default `true`. */
  showStatusFilter?: boolean
  /** Bấm chip gọi hàm này với bộ lọc mới (mảng rỗng = bỏ lọc). Không truyền
   *  (chế độ controlled từ ngoài) thì chip chỉ hiển thị, không bấm được. */
  onStatusFilterChange?: (statuses: MemberStatusKind[]) => void
  /** Hiện dropdown lọc team (chỉ khi `teams` có phần tử). Default `true`. */
  showTeamFilter?: boolean
  /** Các team cho dropdown kèm số đếm. `team: ""` = chưa có team. */
  teams?: TeamOption[]
  /** Bộ lọc team đang áp (rỗng = mọi team). */
  teamFilter?: string[]
  /** Chọn team gọi hàm này (mảng rỗng = bỏ lọc). Không truyền thì dropdown
   *  chỉ hiển thị, không chọn được. */
  onTeamFilterChange?: (teams: string[]) => void
}

/** Ô tìm trong dropdown chỉ hiện khi nhiều team hơn ngưỡng này. */
const TEAM_SEARCH_MIN = 8

/** Dropdown chọn nhiều team (dùng ở sidebar LiveMap và báo cáo ngày). */
export function TeamFilter({
  teams,
  value,
  onChange,
  t,
  className,
}: {
  teams: TeamOption[]
  value?: string[]
  onChange?: (teams: string[]) => void
  t: (key: string) => string
  /** Class thêm cho nút mở dropdown. */
  className?: string
}) {
  const [query, setQuery] = React.useState('')
  const selected = React.useMemo(() => new Set(value ?? []), [value])
  const label = (team: string) => team || t('team.none')
  const q = query.trim().toLowerCase()
  const shown = q ? teams.filter((o) => label(o.team).toLowerCase().includes(q)) : teams
  const summary =
    selected.size === 0
      ? t('team.all')
      : selected.size === 1
        ? label([...selected][0])
        : t('team.selected').replace('{n}', String(selected.size))

  const toggle = (team: string) => {
    if (!onChange) return
    onChange(
      selected.has(team)
        ? [...selected].filter((x) => x !== team)
        : [...selected, team],
    )
  }

  return (
    <Popover onOpenChange={(open) => { if (!open) setQuery('') }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'mt-2 flex h-7 w-full items-center gap-1.5 rounded-lg border px-2 text-[11px] transition-colors',
            selected.size
              ? 'border-primary/40 bg-primary/5 text-primary'
              : 'border-input bg-background text-muted-foreground hover:bg-muted',
            className,
          )}
        >
          <Users className="h-3 w-3 shrink-0" />
          <span className="shrink-0 font-medium">{t('team.label')}:</span>
          <span className="min-w-0 flex-1 truncate text-left text-foreground">{summary}</span>
          <ChevronDown className="h-3 w-3 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[244px] p-0">
        {teams.length > TEAM_SEARCH_MIN && (
          <div className="border-b border-border/60 p-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('team.search')}
              className="h-7 w-full rounded-md border border-input bg-background px-2 text-[12px] outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
        )}
        <div className="max-h-64 overflow-y-auto py-1" style={{ scrollbarWidth: 'thin' }}>
          {shown.length === 0 ? (
            <p className="px-3 py-2 text-[12px] text-muted-foreground">{t('common.noData')}</p>
          ) : (
            shown.map((o) => (
              <label
                key={o.team || '__none__'}
                className={cn(
                  'flex items-center gap-2 px-3 py-1.5 text-[12px]',
                  onChange ? 'cursor-pointer hover:bg-muted' : 'cursor-default',
                )}
              >
                <Checkbox
                  checked={selected.has(o.team)}
                  disabled={!onChange}
                  onCheckedChange={() => toggle(o.team)}
                  className="h-3.5 w-3.5 [&_svg]:h-3 [&_svg]:w-3"
                />
                <span className={cn('min-w-0 flex-1 truncate', !o.team && 'italic text-muted-foreground')}>
                  {label(o.team)}
                </span>
                <span className="tabular-nums text-[11px] text-muted-foreground">{o.count}</span>
              </label>
            ))
          )}
        </div>
        {selected.size > 0 && onChange && (
          <div className="border-t border-border/60 p-1.5">
            <button
              type="button"
              onClick={() => onChange([])}
              className="w-full rounded-md px-2 py-1 text-left text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {t('team.clear')}
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

function MemberListInner({
  members: membersProp,
  isLoading: loadingProp,
  activeUserId,
  onItemClick,
  collapseOnSelect = false,
  renderItem,
  position = 'left',
  className,
  style,
  showExport = true,
  exportAllMembers,
  exportStatuses,
  showStatusFilter = true,
  onStatusFilterChange,
  showTeamFilter = true,
  teams,
  teamFilter,
  onTeamFilterChange,
  ...fetchOptions
}: MemberListProps) {
  const { t } = useFleetwork()
  const { data: apiMembers = [], isLoading: apiLoading } = useMembers(
    membersProp ? { ...fetchOptions, enabled: false } : fetchOptions
  )
  const members = membersProp ?? apiMembers
  const isLoading = loadingProp ?? (membersProp ? false : apiLoading)

  const [query, setQuery] = React.useState('')
  const [collapsed, setCollapsed] = React.useState(
    () => typeof window !== 'undefined' && window.innerWidth < 640
  )
  const [visibleCount, setVisibleCount] = React.useState(PAGE_SIZE)
  const sentinelRef = React.useRef<HTMLDivElement>(null)

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    const base = q ? members.filter((m) => (m.name ?? m.userId).toLowerCase().includes(q)) : members
    return sortMembersForList(base)
  }, [members, query])

  React.useEffect(() => { setVisibleCount(PAGE_SIZE) }, [query])

  React.useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) setVisibleCount(c => Math.min(c + PAGE_SIZE, filtered.length)) },
      { threshold: 0.1 }
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [filtered.length])

  const visible = filtered.slice(0, visibleCount)

  // Callback ổn định để MemberListItem (React.memo) không re-render vì closure mới.
  const handleSelect = React.useCallback(
    (m: MemberStatus) => {
      onItemClick?.(m)
      if (collapseOnSelect) setCollapsed(true)
    },
    [onItemClick, collapseOnSelect],
  )

  /* ── Collapsed pill ────────────────────────────────────────────────── */
  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className={cn(
          'absolute top-3 z-20 flex items-center gap-2 rounded-full border border-border/60 bg-card/95 px-3 py-2 text-[12px] font-semibold text-foreground shadow-md backdrop-blur-sm hover:bg-card transition-colors',
          position === 'left' ? 'left-3' : 'right-3',
          className
        )}
        style={style}
      >
        <Users className="h-3.5 w-3.5 text-muted-foreground" />
        <span>{members.length}</span>
        <PanelLeftOpen className={cn('h-3 w-3 text-muted-foreground', position === 'right' && 'rotate-180')} />
      </button>
    )
  }

  /* ── Full panel ────────────────────────────────────────────────────── */
  return (
    <div
      className={cn(
        'absolute top-3 z-20 flex flex-col overflow-hidden bg-card/95 backdrop-blur-md',
        'rounded-2xl border border-border/60 shadow-lg',
        'max-h-[calc(100%-24px)] w-[268px] max-sm:w-[calc(100%-24px)]',
        position === 'left' ? 'left-3' : 'right-3',
        className
      )}
      style={style}
    >
      {/* ── Header ─────────────────────────────────────────────────── */}
      <div className="shrink-0 px-4 pt-3.5 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-foreground">{t('list.title')}</span>
            <span className="inline-flex items-center justify-center rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
              {members.length}
            </span>
          </div>
          <div className="flex items-center gap-0.5">
            {showExport && (
              <button
                type="button"
                title={t('export.title')}
                // Xuất đúng theo bộ lọc status đang áp — không lọc = xuất hết.
                onClick={() => downloadMembersWorkbook(exportAllMembers ?? members, exportStatuses)}
                className="flex h-6 w-6 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="flex h-6 w-6 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <PanelLeftClose className={cn('h-3.5 w-3.5', position === 'right' && 'rotate-180')} />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="relative mt-2.5">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('list.search')}
            className={cn(
              'h-8 w-full rounded-lg border border-input bg-background pl-8 pr-3',
              'text-[12px] text-foreground placeholder:text-muted-foreground',
              'outline-none focus:ring-1 focus:ring-ring transition-shadow'
            )}
          />
        </div>

        {/* Status filter chips — bấm bật/tắt lọc, tất cả tắt = hiện hết.
            Số đếm lấy từ danh sách đầy đủ (chưa lọc). */}
        {showStatusFilter && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            {(
              [
                { s: 'moving', label: t('list.moving') },
                { s: 'stopped', label: t('list.stopped') },
                { s: 'signal_lost', label: t('list.lost') },
              ] as const
            ).map(({ s, label }) => {
              const all = exportAllMembers ?? members
              const count = all.filter((m) => m.status === s).length
              const active = !!exportStatuses?.includes(s)
              return (
                <button
                  key={s}
                  type="button"
                  disabled={!onStatusFilterChange}
                  onClick={() => {
                    if (!onStatusFilterChange) return
                    const prev = exportStatuses ?? []
                    onStatusFilterChange(
                      active ? prev.filter((x) => x !== s) : [...prev, s],
                    )
                  }}
                  className={cn(
                    'flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors',
                    active
                      ? 'border-primary/40 bg-primary/10 text-primary'
                      : 'border-border/60 bg-background text-muted-foreground',
                    onStatusFilterChange && 'hover:bg-muted cursor-pointer',
                  )}
                >
                  <span className={cn('h-1.5 w-1.5 rounded-full inline-block shrink-0', STATUS_DOT[s].split(' ')[0])} />
                  {label}
                  <span className="tabular-nums font-semibold">{count}</span>
                </button>
              )
            })}
          </div>
        )}

        {showTeamFilter && !!teams?.length && (
          <TeamFilter teams={teams} value={teamFilter} onChange={onTeamFilterChange} t={t} />
        )}
      </div>

      <Separator />

      {/* ── Body ───────────────────────────────────────────────────── */}
      {isLoading ? (
        <div className="p-3 space-y-1">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 px-2 py-2.5">
              <Skeleton className="h-8 w-8 rounded-full shrink-0" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-2.5 w-28" />
                <Skeleton className="h-2 w-36" />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
            <SignalZero className="h-5 w-5 text-muted-foreground/50" />
          </div>
          <span className="text-[12px] text-muted-foreground">{t('common.noData')}</span>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
          {visible.map((m) => (
            <MemberListItem
              key={m.userId}
              member={m}
              isActive={activeUserId === m.userId}
              onSelect={handleSelect}
              renderItem={renderItem}
              t={t}
            />
          ))}

          <div ref={sentinelRef} className="py-2 text-center">
            {visibleCount < filtered.length && (
              <span className="text-[11px] text-muted-foreground">
                {t('list.more').replace('{n}', String(filtered.length - visibleCount))}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** React.memo — bỏ qua re-render khi props ổn định (vd MapView re-render vì
 *  isFetching nhấp nháy mỗi poll, nhưng members/handlers không đổi). */
export const MemberList = React.memo(MemberListInner)
