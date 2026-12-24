/**
 * Tổng kết một ngày làm việc của từng nhân viên từ lịch sử GPS — tính hoàn
 * toàn phía client, không cần API báo cáo riêng.
 *
 * Đầu vào là kết quả `LiveMapController.getHistoryComparison` của một người
 * trong một ngày (`points` + `routeSummary`). Đầu ra là các con số quản lý cần
 * để coaching: giờ bắt đầu / kết thúc di chuyển, quãng đường, thời gian di
 * chuyển / dừng / mất tín hiệu, các điểm dừng và các cờ cần chú ý.
 *
 * Module thuần (không React, không gọi API) để test và tái dùng được.
 */
import type { GpsPoint, MemberStatus, RouteSummary } from './types'

/** Khoảng trống giữa hai điểm GPS dài hơn mức này coi là mất tín hiệu.
 *  Khi đứng yên, thiết bị chỉ gửi điểm khoảng 5 phút một lần (thực tế hơn 5
 *  phút vài giây), nên ngưỡng 5 phút sẽ cắt vụn mọi lần dừng. Mức 10 phút cho
 *  kết quả khớp `routeSummary` của backend trên dữ liệu thật. */
export const DAILY_GPS_LOST_MS = 10 * 60 * 1000

/** Quãng đường dưới mức này (km) coi như không di chuyển (nhiễu GPS). */
const IDLE_DISTANCE_KM = 0.05

/** Ngưỡng đánh giá một ngày làm việc. Field nào bỏ trống dùng mặc định. */
export interface DailyReportRules {
  /** Dừng ngắn hơn số phút này không tính là điểm dừng (đèn đỏ, kẹt xe).
   *  Mặc định `5`. */
  minStopMinutes?: number
  /** Bắt đầu di chuyển sau giờ này (`"HH:mm"`, giờ máy người xem) → cờ
   *  `late_start`. Mặc định `"09:00"`. Truyền `null` để tắt cờ. */
  lateStartAfter?: string | null
  /** Kết thúc di chuyển trước giờ này (`"HH:mm"`) → cờ `early_end`. Mặc định
   *  tắt (`null`) — nhân viên về văn phòng sớm vẫn có thể đang làm việc. */
  earlyEndBefore?: string | null
  /** Một điểm dừng kéo dài từ số phút này → cờ `long_stop`. Mặc định `60`. */
  longStopMinutes?: number
  /** Tổng thời gian mất tín hiệu từ số phút này → cờ `long_signal_lost`.
   *  Mặc định `30`. */
  longSignalLostMinutes?: number
  /** Có di chuyển nhưng tổng quãng đường dưới số km này → cờ `low_distance`.
   *  Mặc định `5`. `0` để tắt. */
  minDistanceKm?: number
}

export const DEFAULT_DAILY_RULES: Required<DailyReportRules> = {
  minStopMinutes: 5,
  lateStartAfter: '09:00',
  earlyEndBefore: null,
  longStopMinutes: 60,
  longSignalLostMinutes: 30,
  minDistanceKm: 5,
}

/**
 * Trạng thái cả ngày của một người:
 * - `active` — có di chuyển.
 * - `idle` — có tín hiệu GPS nhưng không di chuyển.
 * - `no_data` — không có điểm GPS nào trong ngày.
 * - `error` — gọi API lịch sử lỗi (xem `error`).
 * - `pending` — đang tính, chưa có kết quả.
 */
export type DailyDayStatus = 'active' | 'idle' | 'no_data' | 'error' | 'pending'

/** Các cờ cần chú ý khi coaching. */
export type DailyFlag =
  | 'late_start'
  | 'early_end'
  | 'long_stop'
  | 'long_signal_lost'
  | 'low_distance'

export const DAILY_FLAGS: DailyFlag[] = [
  'late_start',
  'early_end',
  'long_stop',
  'long_signal_lost',
  'low_distance',
]

/** Một lần dừng (tốc độ 0) đủ lâu, nằm giữa lúc bắt đầu và kết thúc di chuyển. */
export interface DailyStop {
  startAt: number
  endAt: number
  durationMs: number
  /** Toạ độ điểm đầu tiên của lần dừng. */
  lat: number
  lng: number
}

/** Các con số của một ngày, tính từ điểm GPS. */
export interface DailyDayMetrics {
  status: Exclude<DailyDayStatus, 'error' | 'pending'>
  /** Điểm GPS đầu / cuối trong ngày (ms). */
  firstSeenAt: number | null
  lastSeenAt: number | null
  /** Lúc bắt đầu / kết thúc di chuyển: điểm đầu / cuối có tốc độ > 0. */
  firstMoveAt: number | null
  lastMoveAt: number | null
  distanceKm: number
  movingMs: number
  stoppedMs: number
  lostGpsMs: number
  /** Các điểm dừng ≥ `minStopMinutes`, theo thứ tự thời gian. */
  stops: DailyStop[]
  longestStopMs: number
  maxSpeedKmh: number
  pointCount: number
  flags: DailyFlag[]
}

/** Một dòng báo cáo ngày: một nhân viên. */
export interface DailyMemberSummary extends Omit<DailyDayMetrics, 'status'> {
  userId: string
  name: string
  /** Team lấy từ metadata theo `teamKey` (`null` = chưa có team). */
  team: string | null
  /** 00:00 giờ local của ngày báo cáo (ms). */
  date: number
  status: DailyDayStatus
  /** Thông báo lỗi khi `status === 'error'`. */
  error?: string
  /** Member gốc (metadata, deviceId…) nếu có. */
  member?: MemberStatus
}

export function resolveDailyRules(
  rules?: DailyReportRules,
): Required<DailyReportRules> {
  const out = { ...DEFAULT_DAILY_RULES }
  if (!rules) return out
  for (const k of Object.keys(rules) as (keyof DailyReportRules)[]) {
    if (rules[k] !== undefined) (out as Record<string, unknown>)[k] = rules[k]
  }
  return out
}

/** 00:00 giờ local của ngày chứa `date`. */
export function startOfDayMs(date: number | Date): number {
  return new Date(date).setHours(0, 0, 0, 0)
}

/** 23:59:59.999 giờ local của ngày chứa `date`. */
export function endOfDayMs(date: number | Date): number {
  return new Date(date).setHours(23, 59, 59, 999)
}

/** `"HH:mm"` trong ngày `dayStart` → ms. Sai định dạng → `null`. */
export function timeOfDayMs(dayStart: number, hhmm: string | null | undefined): number | null {
  if (!hhmm) return null
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return new Date(dayStart).setHours(h, min, 0, 0)
}

function haversineKm(a: GpsPoint, b: GpsPoint): number {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)))
}

const isMoving = (p: GpsPoint) => (p.speed ?? 0) > 0

/**
 * Tính số liệu một ngày từ các điểm GPS.
 *
 * - Quãng đường và thời gian di chuyển / dừng / mất tín hiệu lấy từ
 *   `routeSummary` của backend khi có; không có thì tự tính từ điểm theo đúng
 *   quy ước của backend (khoảng trống > 10 phút là mất tín hiệu, không cộng vào
 *   quãng đường; một đoạn là "di chuyển" khi một trong hai đầu có tốc độ > 0).
 * - Điểm dừng là chuỗi điểm liên tiếp tốc độ 0, kéo dài tới lúc xe chạy lại;
 *   chỉ tính các lần dừng nằm giữa lúc bắt đầu và kết thúc di chuyển (bỏ đoạn
 *   đỗ ở nhà đầu / cuối ngày) và dài từ `minStopMinutes`.
 */
export function summarizeDay(
  points: GpsPoint[],
  routeSummary: RouteSummary | null | undefined,
  dayStart: number,
  rules?: DailyReportRules,
): DailyDayMetrics {
  const r = resolveDailyRules(rules)
  const pts = points
    .filter((p) => Number.isFinite(p.time))
    .slice()
    .sort((a, b) => a.time - b.time)

  if (pts.length === 0) {
    return {
      status: 'no_data',
      firstSeenAt: null,
      lastSeenAt: null,
      firstMoveAt: null,
      lastMoveAt: null,
      distanceKm: 0,
      movingMs: 0,
      stoppedMs: 0,
      lostGpsMs: 0,
      stops: [],
      longestStopMs: 0,
      maxSpeedKmh: 0,
      pointCount: 0,
      flags: [],
    }
  }

  let firstMoveAt: number | null = null
  let lastMoveAt: number | null = null
  let maxSpeedKmh = 0
  let distKm = 0
  let movingMs = 0
  let stoppedMs = 0
  let lostGpsMs = 0

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    if (isMoving(p)) {
      if (firstMoveAt == null) firstMoveAt = p.time
      lastMoveAt = p.time
    }
    if ((p.speed ?? 0) > maxSpeedKmh) maxSpeedKmh = p.speed
    if (i === 0) continue
    const prev = pts[i - 1]
    const dt = p.time - prev.time
    if (dt > DAILY_GPS_LOST_MS) {
      lostGpsMs += dt
      continue
    }
    distKm += haversineKm(prev, p)
    if (isMoving(prev) || isMoving(p)) movingMs += dt
    else stoppedMs += dt
  }

  if (routeSummary) {
    distKm = routeSummary.distanceMeters / 1000
    movingMs = routeSummary.movingDurationMs
    stoppedMs = routeSummary.stoppedDurationMs
    lostGpsMs = routeSummary.lostGpsDurationMs
  }

  // ── Điểm dừng ────────────────────────────────────────────────────────────
  const stops: DailyStop[] = []
  const minStopMs = r.minStopMinutes * 60_000
  if (firstMoveAt != null && lastMoveAt != null) {
    let i = 0
    while (i < pts.length) {
      if (isMoving(pts[i])) {
        i++
        continue
      }
      // Chuỗi điểm đứng yên liên tiếp, cắt khi gặp khoảng mất tín hiệu.
      const start = i
      while (
        i + 1 < pts.length &&
        !isMoving(pts[i + 1]) &&
        pts[i + 1].time - pts[i].time <= DAILY_GPS_LOST_MS
      ) {
        i++
      }
      const last = pts[i]
      const next = pts[i + 1]
      // Kết thúc dừng = lúc xe chạy lại (điểm kế tiếp), trừ khi giữa hai điểm
      // là khoảng mất tín hiệu thì chỉ tính tới điểm đứng yên cuối cùng.
      const endAt =
        next && next.time - last.time <= DAILY_GPS_LOST_MS ? next.time : last.time
      const startAt = pts[start].time
      if (
        startAt >= firstMoveAt &&
        endAt <= lastMoveAt &&
        endAt - startAt >= minStopMs
      ) {
        stops.push({
          startAt,
          endAt,
          durationMs: endAt - startAt,
          lat: pts[start].lat,
          lng: pts[start].lng,
        })
      }
      i++
    }
  }
  const longestStopMs = stops.reduce((m, s) => Math.max(m, s.durationMs), 0)

  const distanceKm = Math.round(distKm * 100) / 100
  const status: DailyDayMetrics['status'] =
    firstMoveAt == null || distanceKm < IDLE_DISTANCE_KM ? 'idle' : 'active'

  // ── Cờ ───────────────────────────────────────────────────────────────────
  const flags: DailyFlag[] = []
  if (status === 'active') {
    const late = timeOfDayMs(dayStart, r.lateStartAfter)
    if (late != null && firstMoveAt != null && firstMoveAt > late) flags.push('late_start')
    const early = timeOfDayMs(dayStart, r.earlyEndBefore)
    if (early != null && lastMoveAt != null && lastMoveAt < early) flags.push('early_end')
    if (longestStopMs >= r.longStopMinutes * 60_000) flags.push('long_stop')
  }
  if (lostGpsMs >= r.longSignalLostMinutes * 60_000) flags.push('long_signal_lost')
  if (status === 'active' && r.minDistanceKm > 0 && distanceKm < r.minDistanceKm) {
    flags.push('low_distance')
  }

  return {
    status,
    firstSeenAt: pts[0].time,
    lastSeenAt: pts[pts.length - 1].time,
    firstMoveAt,
    lastMoveAt,
    distanceKm,
    movingMs,
    stoppedMs,
    lostGpsMs,
    stops,
    longestStopMs,
    maxSpeedKmh,
    pointCount: pts.length,
    flags,
  }
}

/** Dòng rỗng cho một người (đang tính hoặc lỗi). */
export function emptyMemberSummary(
  base: Pick<DailyMemberSummary, 'userId' | 'name' | 'team' | 'date' | 'member'>,
  status: 'pending' | 'error',
  error?: string,
): DailyMemberSummary {
  return {
    ...base,
    status,
    error,
    firstSeenAt: null,
    lastSeenAt: null,
    firstMoveAt: null,
    lastMoveAt: null,
    distanceKm: 0,
    movingMs: 0,
    stoppedMs: 0,
    lostGpsMs: 0,
    stops: [],
    longestStopMs: 0,
    maxSpeedKmh: 0,
    pointCount: 0,
    flags: [],
  }
}

/** Số liệu gộp của một nhóm dòng (cả đội hoặc một team). */
export interface DailyTotals {
  /** Số dòng (không tính dòng đang tính). */
  members: number
  active: number
  idle: number
  noData: number
  errors: number
  /** Số người có ít nhất một cờ. */
  flagged: number
  /** Số người theo từng cờ. */
  flagCounts: Record<DailyFlag, number>
  totalDistanceKm: number
  totalMovingMs: number
  /** Trung bình trên số người `active`. */
  avgDistanceKm: number
  avgMovingMs: number
  /** Giờ bắt đầu di chuyển trung bình của người `active`, tính bằng phút từ
   *  00:00 (vd. `495` = 08:15). `null` khi không ai di chuyển. */
  avgStartMinutes: number | null
  /** Số dòng còn đang tính. */
  pending: number
}

/** Gộp số liệu các dòng. Dòng `pending` chỉ được đếm vào `pending`. */
export function summarizeTotals(rows: DailyMemberSummary[]): DailyTotals {
  const flagCounts = Object.fromEntries(DAILY_FLAGS.map((f) => [f, 0])) as Record<
    DailyFlag,
    number
  >
  const t: DailyTotals = {
    members: 0,
    active: 0,
    idle: 0,
    noData: 0,
    errors: 0,
    flagged: 0,
    flagCounts,
    totalDistanceKm: 0,
    totalMovingMs: 0,
    avgDistanceKm: 0,
    avgMovingMs: 0,
    avgStartMinutes: null,
    pending: 0,
  }
  let startSum = 0
  let startN = 0
  let activeDist = 0
  let activeMoving = 0
  for (const r of rows) {
    if (r.status === 'pending') {
      t.pending++
      continue
    }
    t.members++
    if (r.status === 'active') t.active++
    else if (r.status === 'idle') t.idle++
    else if (r.status === 'no_data') t.noData++
    else if (r.status === 'error') t.errors++
    if (r.flags.length) t.flagged++
    for (const f of r.flags) t.flagCounts[f]++
    t.totalDistanceKm += r.distanceKm
    t.totalMovingMs += r.movingMs
    if (r.status === 'active') {
      activeDist += r.distanceKm
      activeMoving += r.movingMs
      if (r.firstMoveAt != null) {
        const d = new Date(r.firstMoveAt)
        startSum += d.getHours() * 60 + d.getMinutes()
        startN++
      }
    }
  }
  t.totalDistanceKm = Math.round(t.totalDistanceKm * 100) / 100
  if (t.active) {
    t.avgDistanceKm = Math.round((activeDist / t.active) * 100) / 100
    t.avgMovingMs = Math.round(activeMoving / t.active)
  }
  if (startN) t.avgStartMinutes = Math.round(startSum / startN)
  return t
}

/** Số liệu gộp theo từng team, sắp a→z ("chưa có team" xuống cuối). */
export function summarizeByTeam(
  rows: DailyMemberSummary[],
): { team: string | null; totals: DailyTotals }[] {
  const groups = new Map<string, DailyMemberSummary[]>()
  for (const r of rows) {
    const k = r.team ?? ''
    const list = groups.get(k)
    if (list) list.push(r)
    else groups.set(k, [r])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => {
      if (!a) return 1
      if (!b) return -1
      return a.localeCompare(b, 'vi', { numeric: true })
    })
    .map(([team, list]) => ({ team: team || null, totals: summarizeTotals(list) }))
}
