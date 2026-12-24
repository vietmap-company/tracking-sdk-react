import { useState } from "react";

export interface TeamKeyProps {
  /** Key trong `metadata` của nhân viên đang dùng làm team. Rỗng = không dùng team. */
  teamKey: string;
  onTeamKeyChange: (key: string) => void;
}

/**
 * Ô nhập `teamKey` dùng chung cho trang LiveMap và Report. Chỉ áp dụng khi bấm
 * nút / Enter, vì đổi `teamKey` làm SDK tải lại danh sách nhân viên.
 */
export function TeamKeyField({ teamKey, onTeamKeyChange }: TeamKeyProps) {
  const [draft, setDraft] = useState(teamKey);

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onTeamKeyChange(draft.trim());
      }}
    >
      <label
        htmlFor="teamKey"
        className="text-xs font-medium text-muted-foreground"
      >
        teamKey:
      </label>
      <input
        id="teamKey"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Để trống = không dùng team"
        className="w-52 text-xs border border-border rounded px-2 py-1 bg-background font-mono"
      />
      <button
        type="submit"
        disabled={draft.trim() === teamKey}
        className="text-xs px-2 py-1 rounded border border-border bg-muted hover:bg-muted/70 disabled:opacity-50"
      >
        Áp dụng
      </button>
    </form>
  );
}
