import type { MemberStatus } from "@/lib/types";

/**
 * Một lựa chọn trong bộ lọc team. `team` là giá trị `groupName` của member;
 * chuỗi rỗng `""` là nhóm member **chưa có team** (metadata thiếu key).
 */
export interface TeamOption {
  team: string;
  /** Số member của team sau khi áp các bộ lọc khác (status…). */
  count: number;
}

const teamValue = (m: MemberStatus): string => m.groupName ?? "";

/** Lọc member theo danh sách team. Rỗng / `undefined` = không lọc. */
export function filterByTeams(
  members: MemberStatus[],
  teams?: string[],
): MemberStatus[] {
  if (!teams?.length) return members;
  const allowed = new Set(teams);
  return members.filter((m) => allowed.has(teamValue(m)));
}

/**
 * Danh sách team cho dropdown: tên team lấy từ `all` (để team không còn ai sau
 * khi lọc status vẫn hiện, số đếm 0), số đếm lấy từ `scoped`. Sắp xếp a→z theo
 * tiếng Việt, nhóm "chưa có team" xuống cuối.
 */
export function buildTeamOptions(
  all: MemberStatus[],
  scoped: MemberStatus[] = all,
): TeamOption[] {
  const counts = new Map<string, number>();
  for (const m of all) counts.set(teamValue(m), 0);
  for (const m of scoped) {
    const k = teamValue(m);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([team, count]) => ({ team, count }))
    .sort((a, b) => {
      if (!a.team) return 1;
      if (!b.team) return -1;
      return a.team.localeCompare(b.team, "vi", { numeric: true });
    });
}
