export type Locale = 'vi' | 'en'
export type TileType = 'light' | 'dark' | 'terrain' | 'satellite'

export interface ThemeConfig {
  /**
   * Built-in color preset applied to the SDK root. `slate` (default) is the
   * shadcn slate palette; `vercel` is a monochrome black/white palette.
   * Per-token overrides in `colors` still win over the preset.
   */
  preset?: 'slate' | 'vercel'
  colors?: {
    primary?: string
    destructive?: string
    background?: string
    text?: string
    border?: string
    statusMoving?: string
    statusStopped?: string
    statusSignalLost?: string
  }
  borderRadius?: number
  fontFamily?: string
}

export interface FleetworkConfig {
  /** API key / Bearer token for backend requests */
  apiKey: string
  baseUrl?: string
  locale?: Locale
  theme?: ThemeConfig
  /**
   * Default key in each row's `metaData` to use as the displayed user name
   * across LiveMap, Dashboard tables, and Report tables. Per-component
   * overrides (e.g. `<LiveMap memberNameKey="...">`) take precedence.
   */
  memberNameKey?: string
  /**
   * Key trong `metadata` của member dùng làm **team** (vd. `"teamName"`). Có
   * key này thì `MemberStatus.groupName` lấy từ metadata, LiveMap hiện bộ lọc
   * team và `DailyTeamReport` gom số liệu theo team. Component nào cũng có prop
   * `teamKey` riêng để ghi đè.
   */
  teamKey?: string
}

export type MemberStatusKind = 'moving' | 'stopped' | 'signal_lost'

export interface SummaryCardsData {
  date: number
  activeUsers: { active: number; total: number }
  totalDistance: { value: number; unit: string }
  totalTravelTime: { totalSeconds: number; formatted: string }
  totalFuelCost: { value: number; currency: string; formatted: string }
  generatedAt: number
}

export interface MemberRow {
  userId: string
  distance: { value: number; unit: string }
  travelTime: { totalSeconds: number; formatted: string }
  fuel: {
    consumedLiters: number
    costVnd: number
    costFormatted: string
    efficiencyKmPerL: number
  }
  status: MemberStatusKind
  statusLabel: string
  lastLocation: {
    lat: number
    lng: number
    address: string | null
    speed: number
    time: number
    /**
     * Stringified JSON map of arbitrary attributes (e.g.
     * `{"userName":"...","userAvatar":"..."}`). Use `resolveMemberName` to
     * extract a display name via `memberNameKey`.
     */
    metadata?: string | null
  } | null
  lastSeenAt: number | null
}

export interface MemberReportData {
  date: number
  summary: { total: number; moving: number; stopped: number; signalLost: number }
  users: MemberRow[]
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number }
}

export interface ActivityHeatmapCell {
  /** May arrive as 'Mon', 'monday', 'T2', or absent — use `date` as fallback. */
  dayOfWeek?: string | number | null
  /** Bucket timestamp (ms). Source of truth for day/hour mapping. */
  date: number
  /** 0..23 in local time. May be missing — derive from `date`. */
  hour?: number
  value: number
  label?: string
}

export interface ActivityHeatmapData {
  from: number
  to: number
  metric: 'distance' | 'points'
  resolution: 'hour'
  cells: ActivityHeatmapCell[]
  maxValue: number
  minValue: number
  totalCells: number
}

export type FuelGroupBy = 'day' | 'week' | 'month'

export interface FuelTrackingData {
  from: number
  to: number
  groupBy: FuelGroupBy
  fuelEfficiency: { value: number; unit: string; trend: string }
  series: {
    period: string
    label: string
    distanceKm: number
    fuelLiters: number
    efficiencyKmPerL: number
  }[]
  totals: { totalDistanceKm: number; totalFuelLiters: number; avgEfficiencyKmPerL: number }
}

export interface MonthlyExpensesData {
  from: number
  to: number
  currency: string
  months: {
    month: number
    label: string
    costs: { fuel: number; maintenance: number; insurance: number; other: number; total: number }
  }[]
  totals: { fuel: number; maintenance: number; insurance: number; other: number; grandTotal: number }
  categories: { key: string; label: string; color: string }[]
}

export interface MemberStatus {
  userId: string
  name: string
  avatarUrl?: string | null
  groupName?: string | null
  status: MemberStatusKind
  statusLabel: string
  lat: number
  lng: number
  speed?: number
  lastSeenAt?: number
  lastAddress?: string
  /** Mã trạng thái số từ backend (1=moving, 2=stopped, 0/khác=signal_lost). */
  statusCode?: number
  /** Hướng di chuyển (độ) từ vị trí cuối. */
  heading?: number
  deviceId?: string | null
  vehicleId?: string | null
  /** Toàn bộ metadata đã parse của user (fullName, id, buTitleLevel, …).
   *  Dùng cho export Excel để map ra cột (Họ tên, Mã NV, Cấp bậc…). */
  metadata?: Record<string, string>
}

export interface GpsPoint {
  time: number
  status?: number
  lat: number
  lng: number
  speed: number
  heading: number
  userId?: string | null
  vehicleId?: string | null
  deviceId?: string | null
  /**
   * Compact binary blob (msgpack/base64) shipped by the device — usually
   * unused by consumers, kept for forward compat.
   */
  data?: string | null
  /**
   * Arbitrary key/value attributes from the device. The shape is
   * polymorphic across endpoints:
   * - `/gps-tracking/users` returns it as a JSON string (`"{...}"`).
   * - `/gps-tracking/latest/users/:id` and `/gps-tracking/history` return
   *   it pre-parsed as an object.
   *
   * `resolveMemberName` and `parseMeta` accept both shapes.
   */
  metadata?: string | Record<string, unknown> | null
}

export interface GpsUserRow {
  id: string
  userId?: string | null
  vehicleId?: string | null
  deviceId?: string | null
  status: MemberStatusKind
  statusCode?: number
  lastSeenAt: number
  lastLocation: GpsPoint | null
}

export interface GpsUsersResponse {
  users: GpsUserRow[]
  totalCount: number
  page: number
  pageSize: number
  totalPages: number
  hasNextPage: boolean
  hasPreviousPage: boolean
}

/** One continuous map-matched polyline segment. Draw each as a separate polyline to avoid bird-flight lines at gaps. */
export interface EnrichedSegment {
  segmentIndex: number
  points: GpsPoint[]
}

export interface RouteSummary {
  /** Total distance actually traveled (metres). Does NOT include lost-GPS gaps. */
  distanceMeters: number
  /** Time moving (speed > 0 on at least one endpoint), ms. */
  movingDurationMs: number
  /** Time stopped but GPS still active, ms. */
  stoppedDurationMs: number
  /** Time with no GPS signal — NOT included in the other three fields. */
  lostGpsDurationMs: number
}

/**
 * Which track the backend should build for a history request.
 *
 * - `raw` — skip map-matching entirely; `trackingData` is the untouched GPS trace.
 * - `both` — return the enriched route in `trackingData` plus `rawData` and
 *   `enrichedData` side by side, so the caller can draw a comparison overlay.
 * - `merged` — enriched route as the backbone, with raw points spliced into the
 *   gaps the matcher could not match; `trackingData` is one unbroken track.
 *
 * Pass `null` (or omit it) to send no `DataSource` at all — the backend then
 * prefers the enriched route and falls back to raw when the requested window
 * has not been map-matched yet.
 */
export type HistoryDataSource = 'raw' | 'both' | 'merged'

/**
 * "Lấy lịch sử của ai / thiết bị nào / xe nào" — chỉ định **đúng MỘT** trong ba
 * id (`userId` **hoặc** `deviceId` **hoặc** `vehicleId`). TypeScript báo lỗi ngay
 * nếu truyền `{}` (thiếu id) hoặc truyền từ hai id trở lên.
 *
 * Cố tình chỉ cho một id vì backend **không** lọc giao nhau (AND): gửi nhiều id
 * thì nó chỉ dùng một cái theo ưu tiên `userId` > `vehicleId` > `deviceId` và bỏ
 * qua phần còn lại (kể cả khi id ưu tiên cao không khớp gì → trả rỗng). Ép một id
 * để không ai rơi vào bẫy đó.
 */
export type HistoryTarget =
  | { userId: string; deviceId?: never; vehicleId?: never }
  | { deviceId: string; userId?: never; vehicleId?: never }
  | { vehicleId: string; userId?: never; deviceId?: never }

/**
 * Chiều tra lịch sử của một member: dùng `userId`, `deviceId` hay `vehicleId`
 * của member đó làm khóa query. Set giá trị nào thì dùng đúng id đó (không
 * fallback). Không set = đi theo chuỗi ưu tiên `userId` > `vehicleId` >
 * `deviceId` (lấy id đầu tiên có giá trị).
 */
export type HistoryTrackBy = 'user' | 'device' | 'vehicle'

export interface HistoryRouteResponse {
  /**
   * The primary track. Its meaning depends on the requested `DataSource`:
   * raw GPS (`raw`), the map-matched route (`both`), or the gap-filled
   * merge of the two (`merged`).
   */
  trackingData: GpsPoint[]
  totalCount: number
  page: number
  pageSize: number | null
  totalPages: number
  hasNextPage: boolean
  hasPreviousPage: boolean
  /** True when the backend map-matched / smoothed the route. */
  enriched?: boolean | null
  /**
   * Only present when `enriched=true`. Each element is one continuous
   * map-matched segment — draw each as a **separate** polyline to avoid
   * bird-flight lines where the matcher cut a gap.
   */
  enrichedSegments?: EnrichedSegment[] | null
  /** Raw GPS track — only populated when `DataSource=both` is requested. */
  rawData?: GpsPoint[] | null
  /** Map-matched track — only populated when `DataSource=both` is requested. */
  enrichedData?: GpsPoint[] | null
  /** Always returned regardless of DataSource. Computed server-side; prefer over client-side calculations. */
  routeSummary?: RouteSummary | null
}

/**
 * Normalised result of a history request — exposes raw and enriched tracks
 * separately so the caller can draw both for comparison.
 */
export interface HistoryRoute {
  /**
   * Flat point list used for playback / timeline / marker. Built from
   * `enrichedSegments` under `both` and under the backend default, and from
   * `trackingData` under `raw` and `merged` — splitting a merged track back
   * into segments would reintroduce the very gaps the merge closed.
   */
  points: GpsPoint[]
  /** Raw GPS track, sorted by time. `null` when the backend didn't return it. */
  rawPoints: GpsPoint[] | null
  /** Map-matched track, sorted by time. `null` when not enriched. */
  enrichedPoints: GpsPoint[] | null
  /**
   * Segments to draw as separate polylines (avoid bird-flight). `null` when
   * the backend didn't return segment data.
   */
  enrichedSegments: GpsPoint[][] | null
  /** Whether the backend reported the route as enriched. */
  enriched: boolean
  /** Server-computed summary — distance, moving/stopped/lostGps durations. */
  routeSummary: RouteSummary | null
  /**
   * The `DataSource` this result was built from. `null` when none was sent and
   * the backend picked (enriched, falling back to raw).
   */
  dataSource: HistoryDataSource | null
}

export interface SdkError extends Error {
  status?: number
}

export interface AuthErrorEvent {
  /** HTTP status — 401 or 403. */
  status: 401 | 403
  /** Backend message if present, otherwise a localized default. */
  message: string
  /** Request URL that triggered the error (when available). */
  url?: string
  /** HTTP method (when available). */
  method?: string
  /** Raw response payload from the server, if any. */
  payload?: unknown
}

export interface ReportPagination {
  page: number; pageSize: number; totalItems: number; totalPages: number
}

export interface DurationValue { totalSeconds: number; formatted: string }
export interface LocationPoint { lat: number; lng: number; address: string | null }

export interface TripSummaryRow {
  userId: string; totalDistanceKm: number; travelTime: DurationValue
  stopTime: DurationValue; maxSpeedKmh: number; minSpeedKmh: number; tripDays: number
  metaData?: unknown | null
}
export interface TripSummaryReportData {
  reportType: 'trip_summary'; from: number; to: number
  users: TripSummaryRow[]; pagination: ReportPagination; generatedAt: number
}

export interface TripDetailRow {
  date: number; userId: string; startTime: number; endTime: number
  distanceKm: number; travelTime: DurationValue; stopTime: DurationValue
  maxSpeedKmh: number; minSpeedKmh: number
  startLocation: LocationPoint | null; endLocation: LocationPoint | null
  metaData?: unknown | null
}
export interface TripDetailReportData {
  reportType: 'trip_detail'; trips: TripDetailRow[]; pagination: ReportPagination; generatedAt: number
}

export interface FuelSummaryRow {
  userId: string; distanceKm: number; travelTime: DurationValue
  fuelStandardLiters: number; totalCostVnd: number; totalCostFormatted: string
  metaData?: unknown | null
}
export interface FuelReportTotals { distanceKm: number; fuelStandardLiters: number; totalCostVnd: number; totalCostFormatted: string }
export interface FuelSummaryReportData {
  reportType: 'fuel_summary'; fuelConfig: { efficiencyLper100km: number; pricePerLiterVnd: number }
  users: FuelSummaryRow[]; totals: FuelReportTotals; pagination: ReportPagination; generatedAt: number
}

export interface FuelDetailRow {
  date: number; userId: string; startTime: number; endTime: number; distanceKm: number
  travelTime: DurationValue; fuelStandardLiters: number; fuelPricePerLiterVnd: number
  totalCostVnd: number; totalCostFormatted: string; metaData?: unknown | null
}
export interface FuelDetailReportData {
  reportType: 'fuel_detail'; trips: FuelDetailRow[]; totals: FuelReportTotals
  pagination: ReportPagination; generatedAt: number
}

export interface ActivityTimeRow {
  date: number; hour: number; activeUserCount: number; inactiveUserCount: number; totalDistanceKm: number
}
export interface ActivityTimeReportData {
  reportType: 'activity_time'; totalUsers: number; rows: ActivityTimeRow[]
  totals: { totalDistanceKm: number }; pagination: ReportPagination; generatedAt: number
}
