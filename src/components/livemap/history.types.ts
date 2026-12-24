import type { GpsPoint } from '@/lib/types'

/** Khoảng trống giữa hai điểm GPS dài hơn mức này coi là mất tín hiệu.
 *  Khi đứng yên, thiết bị gửi điểm hơn 5 phút một lần, nên ngưỡng 5 phút biến
 *  mỗi lần gửi thành một dòng "mất tín hiệu". Giữ bằng `DAILY_GPS_LOST_MS`. */
export const GPS_LOST_MS = 10 * 60 * 1000

export interface Segment {
  type: 'moving' | 'stopped' | 'lostGps'
  startTs: number
  endTs: number
  durationMs: number
}

export interface MoveGroup {
  type: 'moving'
  idx: number
  pt: GpsPoint
}

export interface StopGroup {
  type: 'stopped'
  startIdx: number
  endIdx: number
  pts: GpsPoint[]
  durationMs: number
}

export interface LostGroup {
  type: 'lostGps'
  startTs: number
  endTs: number
  durationMs: number
}

export type HistoryGroup = MoveGroup | StopGroup | LostGroup
