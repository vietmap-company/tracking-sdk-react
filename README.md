# @vietmap/tracking-sdk-react

React SDK cho **GPS Tracking** — drop-in **Dashboard**, **LiveMap** và **Report** components với VietmapGL và shadcn/ui.

## Cài đặt

```bash
npm install @vietmap/tracking-sdk-react
# hoặc
pnpm add @vietmap/tracking-sdk-react
```

Import CSS:

```tsx
import "@vietmap/tracking-sdk-react/styles.css";
```

---

## Quick Start

```tsx
import {
  FleetworkProvider,
  Dashboard,
  LiveMap,
  Report,
} from "@vietmap/tracking-sdk-react";
import "@vietmap/tracking-sdk-react/styles.css";

export default function App() {
  return (
    <FleetworkProvider apiKey="YOUR_API_TOKEN">
      <Dashboard />
      <LiveMap
        apiKeyTilemap="YOUR_VIETMAP_TILE_KEY"
        height="600px"
        memberNameKey="userName"
      />
      <Report />
    </FleetworkProvider>
  );
}
```

---

## Provider

| Prop                      | Type                            | Mặc định                             | Mô tả                                  |
| ------------------------- | ------------------------------- | ------------------------------------ | -------------------------------------- |
| `apiKey`                  | `string`                        | —                                    | API token (gửi qua header `X-API-Key`) |
| `baseUrl`                 | `string`                        | `"https://app.fleetwork.vn/api/v1"` | Base URL của API server                |
| `locale`                  | `"vi" \| "en"`                  | `"vi"`                               | Ngôn ngữ giao diện                     |
| `theme`                   | `ThemeConfig`                   | —                                    | Tuỳ chỉnh CSS variables (xem Theming)  |
| `memberNameKey`           | `string`                        | —                                    | Key trong `metaData` của row dùng làm tên hiển thị (LiveMap + Dashboard MemberReport + Report tables) |
| `teamKey`                 | `string`                        | —                                    | Key trong `metadata` của member dùng làm **team** — bật bộ lọc team trên LiveMap và nhóm theo team ở báo cáo "Tổng kết ngày" |
| `onAuthError`             | `(event) => void`               | —                                    | Callback khi backend trả 401/403       |
| `disableAuthErrorOverlay` | `boolean`                       | `false`                              | Tắt overlay mặc định                   |
| `renderAuthError`         | `(event, dismiss) => ReactNode` | —                                    | Render overlay riêng                   |

> `baseUrl` và `locale` là optional — chỉ truyền khi cần override mặc định.  
> `apiKeyTilemap` truyền trực tiếp vào prop của `<LiveMap>`, không qua Provider.

### Tên hiển thị từ `metaData` (memberNameKey)

Backend trả mỗi row user có field `metaData` chứa các thuộc tính tuỳ ý (object hoặc JSON string). Đặt `memberNameKey` ở Provider để tất cả LiveMap markers, Dashboard MemberReport, Report tables đồng nhất hiển thị tên từ field đó.

```tsx
<FleetworkProvider apiKey="..." memberNameKey="userName">
  <Dashboard />          {/* MemberReport hiện metaData.userName */}
  <LiveMap apiKeyTilemap="..." />  {/* Marker name từ metaData.userName */}
  <Report />             {/* Trip / Fuel tables hiện metaData.userName */}
</FleetworkProvider>
```

Override per-component vẫn ưu tiên Provider:
```tsx
<LiveMap apiKeyTilemap="..." memberNameKey="driverCode" />
```

Fallback chain mỗi row: `resolveMemberName(metaData, key)` → `row.name` (nếu có) → `row.userId`. Helper export sẵn `resolveMemberName` cho consumer dùng ngoài (custom render, etc.).

### Team từ `metadata` (teamKey)

Backend chưa có khái niệm team. Cách làm không cần backend: app trên thiết bị gửi tên team trong `metadata` của mỗi điểm GPS (vd. `{"fullName": "...", "teamName": "Team HCM 1"}`), rồi khai báo key đó cho SDK. Với Flutter SDK, gắn bằng `setMetadata`.

```tsx
<FleetworkProvider apiKey="..." memberNameKey="fullName" teamKey="teamName">
  <LiveMap apiKeyTilemap="..." />   {/* sidebar có dropdown lọc team */}
  <Report />                        {/* "Tổng kết ngày" nhóm số liệu theo team */}
</FleetworkProvider>
```

- `MemberStatus.groupName` mang tên team (đã trim). Member thiếu key rơi vào nhóm **"Chưa có team"** — giá trị `""` trong `teamFilter`.
- Team lấy từ metadata **mới nhất** của member: đổi team trên app thì lần gửi GPS kế tiếp mới cập nhật.
- Mỗi component có prop `teamKey` riêng để ghi đè Provider.
- Không dùng team thì không cần làm gì: không member nào có tên team thì dropdown, cột và bảng team trên màn hình tự ẩn.

> **Bảo mật:** lọc team chỉ là lọc hiển thị phía trình duyệt, **không phải phân quyền**. API key là của cả tenant, nên ai có key vẫn gọi được dữ liệu của mọi nhân viên. Cần giới hạn quản lý chỉ thấy team mình thì backend phải cấp key/token theo phạm vi, hoặc app host chỉ truyền `userIds` của team đó.

### Auth error handling (401 / 403)

SDK tự động bắt response 401/403 từ backend và **hiện overlay block UI** với message **đúng** từ backend (không tự biên text). User đóng overlay bằng nút × / Esc / click backdrop, hoặc nhấn "Tải lại trang" (chỉ hiện với 401).

Backend response được parse theo priority: `message` → `status` → `detail` → `error` → `errors[0]`. Ví dụ payload:

```json
{
  "error": "unauthorized",
  "message": "Invalid API key",
  "status": "Invalid - API Key Not Found",
  "errors": ["API key not found in database"]
}
```

sẽ hiển thị `"Invalid API key"` (vì `message` priority cao nhất — đây là field human-readable, `error` thường là code slug). Nếu muốn ưu tiên field khác hoặc hiện tổ hợp, dùng `renderAuthError` để tự render từ `event.payload`.

```tsx
// Mặc định — overlay tự bật, vẫn nhận callback song song
<FleetworkProvider
  apiKey="..."
  onAuthError={(event) => {
    // event: { status: 401|403, message, url, method, payload }
    if (event.status === 401) {
      // custom logic
    }
  }}
>

// Tắt overlay nếu muốn tự handle hoàn toàn
<FleetworkProvider apiKey="..." disableAuthErrorOverlay onAuthError={...}>

// Render overlay tuỳ chỉnh
<FleetworkProvider
  apiKey="..."
  renderAuthError={(event, dismiss) => (
    <MyCustomDialog message={event.message} onClose={dismiss} />
  )}
>
```

**`AuthErrorEvent`**

| Field     | Type         | Mô tả                                                                       |
| --------- | ------------ | --------------------------------------------------------------------------- |
| `status`  | `401 \| 403` | HTTP status                                                                 |
| `message` | `string`     | Message từ backend (`message`/`error`/`detail`), fallback localized default |
| `url`     | `string?`    | URL request gây lỗi                                                         |
| `method`  | `string?`    | HTTP method (`GET`, `POST`, ...)                                            |
| `payload` | `unknown?`   | Raw response body từ server                                                 |

> Multiple errors trong khoảng 800ms được debounce — overlay chỉ refresh chậm hơn, tránh flicker khi nhiều request fail liên tiếp.

---

## Components

### `<Dashboard />`

Dashboard tổng hợp với 5 widgets. Mỗi widget có thể dùng độc lập.

| Widget            | Mô tả                                                     |
| ----------------- | --------------------------------------------------------- |
| `SummaryCards`    | Tổng quãng đường / thời gian / chi phí nhiên liệu hôm nay |
| `MemberReport`    | Bảng nhân viên với phân trang và badge trạng thái         |
| `ActivityHeatmap` | Heatmap giờ hoạt động (T2–CN × 0–23h)                     |
| `FuelTracking`    | Biểu đồ quãng đường vs tiêu thụ nhiên liệu                |
| `MonthlyExpenses` | Biểu đồ chi phí phân loại theo tháng                      |

```tsx
import { Dashboard, SummaryCards, MemberReport } from "@vietmap/tracking-sdk-react"

<Dashboard pollInterval={30_000} />
<Dashboard userIds={["u1", "u2"]} />  {/* lọc toàn bộ dashboard theo tập user */}

// Mọi widget cũng nhận `userIds` khi dùng độc lập:
<SummaryCards userIds={["u1", "u2"]} />
<MemberReport pageSize={20} userIds={["u1", "u2"]} />
```

**`DashboardProps`**

| Prop                  | Type      | Mặc định | Mô tả                |
| --------------------- | --------- | -------- | -------------------- |
| `date`                | `number`   | hôm nay  | Timestamp ms         |
| `pollInterval`        | `number`   | `30000`  | Tự động refresh (ms) |
| `userIds`             | `string[]` | —        | Lọc **toàn bộ dashboard** (mọi widget) theo tập user (API lọc server-side); bỏ trống = tất cả |
| `showSummaryCards`    | `boolean`  | `true`   | Hiện/ẩn widget       |
| `showMemberReport`    | `boolean` | `true`   | Hiện/ẩn widget       |
| `showActivityHeatmap` | `boolean` | `true`   | Hiện/ẩn widget       |
| `showFuelTracking`    | `boolean` | `true`   | Hiện/ẩn widget       |
| `showMonthlyExpenses` | `boolean` | `true`   | Hiện/ẩn widget       |

---

### `<LiveMap />`

Bản đồ fleet real-time dùng VietmapGL (CDN loader) với GPU-accelerated clustering.

**Tính năng:**

- Tự động poll vị trí nhân viên (`pollInterval`, mặc định 10 giây)
- GeoJSON clustering — render 3000+ marker, zoom để mở cluster
- Marker kiểu avatar — **2 chữ cái đầu tên** trong circle + **label tên (pill trắng)** bên dưới, tự giãn theo độ dài tên; marker đè nhau thì chữ/label của marker bị đè tự ẩn
- Marker được chọn: glow + ring mảnh cùng màu trạng thái, label luôn hiển thị
- Spiderfy — click nhiều marker trùng toạ độ sẽ fan out để chọn riêng từng người
- Sidebar nhân viên — collapsible pill, infinite scroll, sắp xếp moving → stopped → mất tín hiệu, tìm kiếm
- Tile switcher: terrain / light / dark / satellite
- Click marker → popup → **Xem lộ trình** → animated playback với route overlay
- History panel: thống kê quãng đường + thời gian, timeline bar, danh sách điểm theo nhóm, date picker
- Khi đang xem lịch sử, chọn nhân viên khác sẽ tự tải lại lịch sử của người đó
- Route **map matching** — tuyến lịch sử vẽ theo từng segment (không có đường "chim bay"), chọn nguồn qua prop `dataSource` (`raw` / `both` / `merged`); mode `both`/`raw` có thêm nút `RAW` trên thanh playback để chồng GPS gốc (cam nét đứt) lên tuyến đã làm mượt
- Lọc theo `userIds` — chỉ tải/hiển thị một tập user cụ thể (API lọc server-side)
- Lọc theo **status** (`moving` / `stopped` / `signal_lost`) — qua prop `statusFilter` hoặc gọi imperative `ref.setStatusFilter(...)`
- **Tuỳ chỉnh màu tuyến lịch sử** — prop `routeColors?: { traveled?, remaining?, raw? }` (mặc định xanh `#3b82f6` / xám `#888888` / cam `#ff7f0e`); đổi giá trị khi đang xem sẽ vẽ lại ngay, giữ nguyên vị trí playback
- **Lọc theo status ngay trên sidebar** — hàng chip 3 trạng thái kèm số đếm, bấm bật/tắt lọc (áp lên marker + danh sách + export); ẩn qua `showStatusFilter={false}`. Dùng chung bộ lọc với prop `statusFilter`/`ref.setStatusFilter` (controlled thì chip chỉ hiển thị)
- **Lọc theo team** — có `teamKey` (Provider hoặc prop) và có member mang tên team thì sidebar có dropdown chọn nhiều team kèm số người, ô tìm khi nhiều team; lọc áp lên marker + danh sách + export. Ẩn qua `showTeamFilter={false}`. Xem [Team từ `metadata`](#team-từ-metadata-teamkey)
- **Xuất Excel danh sách nhân viên** — nút Export trên sidebar (ẩn qua prop `showExport={false}`), 1 click xuất **đúng theo bộ lọc status đang áp** (không lọc = xuất hết). File 2 sheet ("Tổng quan" + "Chi tiết"), sinh **client-side không cần thư viện ngoài**

```tsx
<LiveMap
  apiKeyTilemap="..."
  routeColors={{ traveled: "#16a34a", remaining: "#cbd5e1", raw: "#ef4444" }}
/>
```
- `ref` API: `flyTo`, `fitBounds`, `focusMember`, `getMembers`, `getMap`, `setStatusFilter`, `getStatusFilter`
- Bảng lộ trình: `autoOpenHistory` tự mở member đầu tiên, `onViewHistory` thay hành động "Xem lộ trình", `onHistoryLoad` trả dữ liệu lịch sử đã tải

```tsx
import { useRef } from "react"
import { LiveMap, type LiveMapRef } from "@vietmap/tracking-sdk-react"

const mapRef = useRef<LiveMapRef>(null)

<LiveMap
  ref={mapRef}
  apiKeyTilemap="YOUR_VIETMAP_KEY"
  height="600px"
  center={[106.63, 10.82]}
  zoom={11}
  defaultTile="terrain"
  pollInterval={10_000}
  maxUsers={3000}
  clusterRadius={50}
  clusterMaxZoom={14}
  memberNameKey="userName"
  showList
  onMarkerClick={(m) => console.log(m.name)}
  onMapReady={(map) => console.log("zoom:", map.getZoom())}
/>
```

**`LiveMapProps`**

| Prop                | Type                        | Mặc định        | Mô tả                                      |
| ------------------- | --------------------------- | --------------- | ------------------------------------------ |
| `apiKeyTilemap`     | `string`                    | —               | VietMap tile key _(bắt buộc)_              |
| `height`            | `string`                    | `"100dvh"`      | Chiều cao container                        |
| `center`            | `[lng, lat]`                | `[106.6, 10.8]` | Toạ độ trung tâm bản đồ                    |
| `zoom`              | `number`                    | `11`            | Mức zoom ban đầu                           |
| `defaultTile`       | `TileType`                  | `"terrain"`     | Loại tile mặc định                         |
| `pollInterval`      | `number`                    | `10000`         | Chu kỳ refresh vị trí (ms)                 |
| `maxUsers`          | `number`                    | `3000`          | Số nhân viên tối đa mỗi lần poll (chỉ áp dụng khi không lọc `userIds`). Đội đông hơn mức này thì tăng lên, nếu không bản đồ và bộ lọc team sẽ thiếu người |
| `userIds`           | `string[]`                  | —               | Chỉ tải/hiển thị các user này. API lọc server-side; bỏ trống = tất cả |
| `statusFilter`      | `MemberStatusKind[]`        | —               | Chỉ hiện member có các status này (`moving`/`stopped`/`signal_lost`). Bỏ trống = tất cả. Controlled — khi set sẽ thắng `setStatusFilter` của ref |
| `dataSource`        | `HistoryDataSource \| null` | —               | Loại tuyến panel lịch sử yêu cầu (`raw`/`both`/`merged`); bỏ trống/`null` = để backend tự chọn. Xem [Controllers](#lịch-sử-hành-trình--datasource) |
| `historyTrackBy`    | `"user" \| "device" \| "vehicle"` | — (ưu tiên) | Click member thì tra lịch sử theo id nào của member đó. Không set = theo ưu tiên `userId` > `vehicleId` > `deviceId` (id đầu tiên có giá trị); set tường minh = dùng đúng id đó, không fallback (thiếu → tuyến rỗng). Đổi giá trị sẽ fetch lại tuyến, giữ nguyên ngày |
| `showTransitionMarkers` | `boolean`               | `false`         | Hiện marker 🔄 ở ranh giới các segment lịch sử (hover xem time-gap). Mặc định ẩn |
| `autoFit`           | `boolean`                   | `true`          | Tự fit viewport vào tất cả member ở lần tải đầu. Chỉ fit 1 lần và dừng ngay khi người dùng pan/zoom → poll không đè view. `false` để tắt hẳn, giữ `center`/`zoom` |
| `clusterRadius`     | `number`                    | `50`            | Bán kính cluster (px)                      |
| `clusterMaxZoom`    | `number`                    | `14`            | Mức zoom tắt cluster                       |
| `memberNameKey`     | `string`                    | —               | Key trong `metadata` dùng làm tên hiển thị |
| `teamKey`           | `string`                    | — (Provider)    | Key trong `metadata` dùng làm team → `groupName`, dropdown lọc team, tên team trên dòng sidebar |
| `teamFilter`        | `string[]`                  | —               | Chỉ hiện member thuộc các team này (`""` = chưa có team). Controlled — thắng `ref.setTeamFilter` |
| `onTeamFilterChange` | `(teams: string[]) => void` | —              | Người dùng đổi team trên dropdown (mảng rỗng = bỏ lọc). Dùng kèm `teamFilter` để dropdown vẫn bấm được ở chế độ controlled |
| `showTeamFilter`    | `boolean`                   | `true`          | Hiện dropdown lọc team. Tự ẩn khi không member nào có tên team (`groupName`) |
| `members`           | `MemberStatus[]`            | —               | Override data (tắt API polling)            |
| `showList`          | `boolean`                   | `true`          | Hiện sidebar nhân viên                     |
| `onMarkerClick`     | `(m) => void \| boolean`    | —               | Return `false` để chặn popup mặc định      |
| `onMemberClick`     | `(m) => void \| boolean`    | —               | Click item trên sidebar                    |
| `onMapClick`        | `([lng, lat]) => void`      | —               | Click nền bản đồ                           |
| `onMapReady`        | `(map) => void`             | —               | Fires sau khi bản đồ load xong             |
| `autoOpenHistory`   | `boolean`                   | `false`         | Tự mở bảng lộ trình của member **đứng đầu sidebar** (sau khi áp `userIds`/`statusFilter`) ngay khi dữ liệu tải lần đầu. Chỉ mở một lần |
| `onViewHistory`     | `(m, openDefault) => void`  | —               | **Thay hẳn** hành động "Xem lộ trình" (nút trên popup, đổi member khi đang xem, `autoOpenHistory`): SDK không tự mở bảng lộ trình nữa. Gọi `openDefault()` để vẫn mở bảng mặc định |
| `onHistoryLoad`     | `(e: HistoryLoadEvent) => void` | —           | Gọi mỗi khi bảng lộ trình tải xong (mở, đổi ngày, đổi `dataSource`/`historyTrackBy`) — nhận object lịch sử đầy đủ |
| `renderMarkerPopup` | `(m) => ReactNode`          | —               | Tuỳ chỉnh nội dung popup                   |
| `renderMemberItem`  | `(m, default) => ReactNode` | —               | Tuỳ chỉnh hàng sidebar                     |

**`LiveMapRef` (imperative API)**

```tsx
mapRef.current?.flyTo([106.63, 10.82], 14);
mapRef.current?.fitBounds([
  [102, 8],
  [110, 23],
]);
mapRef.current?.focusMember("user-123"); // Bay đến + mở popup
mapRef.current?.getMembers(); // MemberStatus[] (đã áp status filter)
mapRef.current?.getMap(); // MapInstance
mapRef.current?.setStatusFilter(["moving"]); // Lọc; [] hoặc undefined = xoá lọc
mapRef.current?.getStatusFilter(); // MemberStatusKind[] | undefined
mapRef.current?.setTeamFilter(["Team HCM 1"]); // Lọc team; [] hoặc undefined = xoá lọc
mapRef.current?.getTeamFilter(); // string[] | undefined
mapRef.current?.getTeams(); // [{ team: "Team HCM 1", count: 12 }, { team: "", count: 3 }]
```

**Lọc theo nhóm user (`userIds`)**

Mặc định LiveMap tải toàn bộ fleet. Truyền `userIds` để chỉ tải/hiển thị một tập user — API lọc server-side nên không kéo về thừa data:

```tsx
// Chỉ hiện 3 user này; bỏ trống/`undefined` -> hiện tất cả như cũ
<LiveMap apiKeyTilemap="..." userIds={["driver-01", "driver-02", "driver-03"]} />
```

**Lọc theo status**

Chỉ hiện member theo trạng thái. Filter áp lên **cả marker lẫn sidebar** và `getMembers()`. Hai cách dùng:

```tsx
// 1) Controlled — qua prop (component cha giữ state)
<LiveMap apiKeyTilemap="..." statusFilter={["moving", "stopped"]} />

// 2) Imperative — component tự gọi filter qua ref (bỏ prop để ở chế độ uncontrolled)
const mapRef = useRef<LiveMapRef>(null)
<LiveMap ref={mapRef} apiKeyTilemap="..." />
mapRef.current?.setStatusFilter(["signal_lost"]) // chỉ hiện mất tín hiệu
mapRef.current?.setStatusFilter([])              // xoá lọc
```

> Khi truyền prop `statusFilter`, nó **thắng** `setStatusFilter` của ref (controlled). Bỏ prop thì ref điều khiển (uncontrolled). Status hợp lệ: `"moving"`, `"stopped"`, `"signal_lost"`.

**Lọc theo team**

Cần `teamKey` (ở Provider hoặc prop) — xem [Team từ `metadata`](#team-từ-metadata-teamkey). Lọc áp lên marker, sidebar, `getMembers()` và nút Excel, kết hợp được với lọc status (số đếm trên chip status tính theo team đang chọn và ngược lại).

```tsx
// 1) Mặc định — dropdown trên sidebar, SDK tự giữ state
<LiveMap apiKeyTilemap="..." teamKey="teamName" />

// 2) Controlled — app giữ state (vd. đồng bộ lên URL)
const [teams, setTeams] = useState<string[]>([])
<LiveMap apiKeyTilemap="..." teamKey="teamName" teamFilter={teams} onTeamFilterChange={setTeams} />

// 3) Khoá cứng một team, ẩn dropdown
<LiveMap apiKeyTilemap="..." teamKey="teamName" teamFilter={["Team HCM 1"]} showTeamFilter={false} />

// 4) Tự dựng UI lọc bên ngoài
mapRef.current?.getTeams()                    // danh sách team + số người
mapRef.current?.setTeamFilter(["Team HCM 1"]) // chỉ khi không dùng prop teamFilter
```

> `teamFilter` không có `onTeamFilterChange` thì dropdown chỉ hiển thị (giống chip status khi controlled).

**Bảng lộ trình — tự mở, thay hành động "Xem lộ trình" & lấy dữ liệu**

```tsx
import { LiveMap, type HistoryLoadEvent } from "@vietmap/tracking-sdk-react"

<LiveMap
  apiKeyTilemap="..."
  userIds={["driver-01"]}   // lọc danh sách nhân viên (server-side)
  autoOpenHistory           // vào trang là mở luôn lộ trình của member đầu sidebar
  onHistoryLoad={(e: HistoryLoadEvent) => {
    if (e.error) return console.error(e.error)
    // e.route: { points, rawPoints, enrichedPoints, enrichedSegments, routeSummary, dataSource, enriched }
    saveRoute(e.member.userId, e.from, e.to, e.route)
  }}
/>
```

**Thay hành động "Xem lộ trình" — `onViewHistory(member, openDefault)`**

Truyền `onViewHistory` thì hành động "Xem lộ trình" **do bạn quyết định**: SDK **không** tự mở bảng lộ trình nữa mà gọi hàm này. Muốn vẫn mở bảng mặc định của SDK thì gọi `openDefault()`.

```tsx
// 1) Thay hẳn — mở trang / modal lộ trình riêng, bảng của SDK không mở
<LiveMap apiKeyTilemap="..." onViewHistory={(m) => navigate(`/routes/${m.userId}`)} />

// 2) Làm thêm việc rồi vẫn mở bảng lộ trình của SDK
<LiveMap
  apiKeyTilemap="..."
  onViewHistory={(m, openDefault) => {
    analytics.track("view_route", { userId: m.userId })
    openDefault()
  }}
/>

// 3) Tuỳ member — xe thuê ngoài mở trang riêng, còn lại dùng bảng SDK
<LiveMap
  apiKeyTilemap="..."
  onViewHistory={(m, openDefault) =>
    m.metadata?.partner ? window.open(`/partner/${m.userId}`) : openDefault()
  }
/>
```

- Áp cho **mọi đường mở** bảng lộ trình: nút "Xem lộ trình" trên popup, bấm member khác khi đang xem lộ trình, và `autoOpenHistory` (vào trang sẽ gọi `onViewHistory` cho member đầu sidebar thay vì tự mở).
- `openDefault()` gọi được bất cứ lúc nào (kể cả sau `await`, sau khi người dùng xác nhận dialog…).
- Không truyền `onViewHistory` → hành vi mặc định: bấm "Xem lộ trình" là mở bảng lộ trình bên phải.
- `onHistoryLoad` chạy **sau** mỗi lần bảng tải xong — đúng dữ liệu đang hiển thị, không gọi API lần nữa. `e.date` / `e.from` / `e.to` là ngày đang xem; `e.route` là kết quả của `LiveMapController.getHistoryComparison` (`null` khi lỗi, kèm `e.error`).
- Muốn lấy lịch sử **không qua LiveMap** (trang riêng, export, script…) dùng thẳng controller / hook — xem [Lịch sử hành trình](#lịch-sử-hành-trình--datasource).

---

### `<Report />`

Hub báo cáo — màn hình chính với 4 thẻ, điều hướng vào từng loại.

| Báo cáo       | Mô tả                                                                    |
| ------------- | ------------------------------------------------------------------------ |
| Tổng kết ngày | Mỗi nhân viên một dòng: giờ bắt đầu / kết thúc, quãng đường, dừng, mất tín hiệu, dấu hiệu cần chú ý — xem [`<DailyTeamReport />`](#dailyteamreport-) |
| Hành trình    | Bảng tổng hợp per-user → click 1 user mở **chi tiết hành trình** của user đó |
| Nhiên liệu    | Bảng tổng hợp per-user → click 1 user mở **chi tiết nhiên liệu** của user đó |
| Giờ hoạt động | Số nhân viên hoạt động theo giờ                                          |

**Drill-down theo user:** Hành trình & Nhiên liệu hiển thị **bảng Tổng hợp**; cột cuối "Thao tác" có nút **Xem chi tiết** (👁, click cả dòng cũng được) → mở **trang chi tiết riêng** của user đó (phân trang/sort/đổi khoảng ngày + nút quay lại, ẩn cột nhân viên). _(Trước đây dùng 2 tab Tổng hợp/Chi tiết — đã thay bằng drill-down.)_

Tất cả bảng: header có thể sort, sticky header + sticky hàng tổng, scroll ngang/dọc, `DateRangePicker` 2 tháng với nút xác nhận.

```tsx
<Report from={Date.now() - 30 * 86_400_000} to={Date.now()} />

// userIds: chỉ lấy một tập user cho mọi báo cáo (API lọc server-side)
<Report from={from} to={to} userIds={["u1", "u2"]} />
```

**`ReportProps`**: `from?`, `to?`, `userIds?`, `dailyRules?` (ngưỡng của "Tổng kết ngày"), `className?`, `style?`, `onError?`.

Dùng từng sub-report độc lập:

```tsx
import {
  TripSummaryReport,
  TripDetailReport,
  FuelSummaryReport,
  FuelDetailReport,
  ActivityTimeReport,
} from "@vietmap/tracking-sdk-react";

// Summary: range, onRangeChange, onBack, onError, pageSize, userIds, onUserClick
<TripSummaryReport
  range={{ from, to }}
  onRangeChange={setRange}
  onUserClick={(userId, name) => openDetail(userId, name)}
/>;

// Detail: thêm userId + userName để drill-down 1 user
// (ẩn cột nhân viên, lọc theo userId, tên hiện ở tiêu đề)
<TripDetailReport
  range={{ from, to }}
  onRangeChange={setRange}
  userId="u1"
  userName="Nguyễn Văn A"
/>;
```

---

### `<DailyTeamReport />`

Báo cáo **tổng kết ngày** cho quản lý xem và coaching: chọn ngày, xem cả đội đi làm thế nào. **Không cần API báo cáo riêng** — SDK lấy danh sách nhân viên rồi gọi lịch sử GPS từng người trong ngày (`gps-tracking/history`, `DataSource=raw`) và tự tính.

Màn hình gồm:

- **Thanh công cụ** — chọn ngày (‹ ngày trước / ngày sau ›), lọc team, **Tính lại**, **Xuất Excel**.
- **5 ô số liệu** — số người có di chuyển / tổng, tổng quãng đường (+ trung bình mỗi người), thời gian di chuyển trung bình, giờ bắt đầu trung bình, số người **cần chú ý**.
- **Theo team** (khi có ≥ 2 team) — số liệu gộp từng team; bấm một team để chỉ xem team đó.
- **Lọc nhanh** — Tất cả · Cần chú ý · Không di chuyển · Không có dữ liệu.
- **Bảng chi tiết** — mỗi người một dòng, sort được; bấm dòng để mở danh sách các lần dừng (giờ, thời lượng, toạ độ).

```tsx
import { DailyTeamReport } from "@vietmap/tracking-sdk-react"

<FleetworkProvider apiKey="..." memberNameKey="fullName" teamKey="teamName">
  <DailyTeamReport
    rules={{ lateStartAfter: "08:30", longStopMinutes: 45 }}
    onUserClick={(row) => navigate(`/livemap?user=${row.userId}&date=${row.date}`)}
  />
</FleetworkProvider>
```

**Cách tính mỗi dòng**

| Cột | Cách tính |
| --- | --- |
| Trạng thái | **Có di chuyển** (có điểm tốc độ > 0) · **Không di chuyển** (có GPS nhưng đứng yên) · **Không có dữ liệu** (không có điểm GPS nào) · **Lỗi** (gọi API lỗi) |
| Bắt đầu / Kết thúc | Điểm GPS đầu / cuối trong ngày có tốc độ > 0 |
| Quãng đường, Di chuyển, Dừng, Mất tín hiệu | Lấy từ `routeSummary` của backend (giống bảng lộ trình LiveMap); thiếu thì tự tính từ điểm. Khoảng trống > 10 phút giữa hai điểm là mất tín hiệu, không cộng vào quãng đường |
| Số lần dừng, Dừng lâu nhất | Chuỗi điểm tốc độ 0 liên tiếp, kéo tới lúc xe chạy lại; chỉ tính lần dừng **giữa** giờ bắt đầu và kết thúc (bỏ đoạn đỗ ở nhà) và dài từ `minStopMinutes` |
| Cần chú ý | Các dấu hiệu theo `rules` bên dưới |

**`rules` — ngưỡng đánh giá** (field nào bỏ trống dùng mặc định)

| Field | Mặc định | Dấu hiệu |
| --- | --- | --- |
| `lateStartAfter` | `"09:00"` | **Bắt đầu muộn** — bắt đầu di chuyển sau giờ này (`null` = tắt) |
| `earlyEndBefore` | `null` (tắt) | **Kết thúc sớm** — kết thúc di chuyển trước giờ này |
| `longStopMinutes` | `60` | **Dừng lâu** — có lần dừng từ số phút này |
| `longSignalLostMinutes` | `30` | **Mất tín hiệu lâu** — tổng mất tín hiệu từ số phút này |
| `minDistanceKm` | `5` | **Đi ít** — có di chuyển nhưng tổng quãng đường dưới mức này (`0` = tắt) |
| `minStopMinutes` | `5` | Lần dừng ngắn hơn không được tính (đèn đỏ, kẹt xe) |

**Props**

| Prop | Type | Mặc định | Mô tả |
| --- | --- | --- | --- |
| `date` / `defaultDate` / `onDateChange` | `number \| Date` / `(d: Date) => void` | hôm nay | Ngày đang xem — controlled qua `date`, hoặc chỉ đặt ngày mở đầu |
| `userIds` | `string[]` | — | Chỉ tính các user này; user không có trong `gps-tracking/users` vẫn có dòng "Không có dữ liệu" |
| `memberNameKey` / `teamKey` | `string` | Provider | Ghi đè key tên / team |
| `teamFilter` / `onTeamFilterChange` / `showTeamFilter` | | | Giống LiveMap |
| `rules` | `DailyReportRules` | xem trên | Ngưỡng đánh giá |
| `concurrency` | `number` | `4` | Số request lịch sử chạy song song |
| `maxMembers` | `number` | `300` | Tính tối đa bao nhiêu người — vượt thì báo và gợi ý chọn team |
| `historyTrackBy` | `"user" \| "device" \| "vehicle"` | ưu tiên | Tra lịch sử theo id nào — giống LiveMap |
| `onUserClick` | `(row) => void` | — | Có prop này thì mỗi dòng có nút **Xem lộ trình** |
| `showExport` | `boolean` | `true` | Nút Xuất Excel |
| `onBack`, `onError`, `className`, `style` | | | |

**Excel** — các sheet: *Tổng quan* (số liệu gộp + ngưỡng đã dùng), *Theo team* (chỉ có khi có dữ liệu team), *Chi tiết* (mỗi người một dòng, thời lượng tính bằng phút), *Điểm dừng*. Dùng `buildDailyWorkbook(rows, { date, rules })` để tự xuất.

> **Chi phí:** mỗi nhân viên tốn **một request lịch sử** mỗi ngày xem, chạy 4 request song song. Hợp với quy mô một team (vài chục tới vài trăm người); số liệu về tới đâu hiện tới đó, kết quả được giữ theo ngày nên đổi team hay quay lại ngày đã xem không gọi lại. Với cả nghìn người nên chọn team trước. Hôm nay chưa hết ngày nên số liệu tính tới lúc tải — bấm **Tính lại** để cập nhật.

**Tự dựng UI** — dùng hook hoặc hàm tính thuần:

```tsx
const { rows, totals, teams, progress, isComputing, refetch } = useDailyTeamReport({
  date: Date.now(), teamFilter: ["Team HCM 1"], rules: { lateStartAfter: "08:30" },
})

// Hoặc tự gọi API rồi tính
import { LiveMapController, summarizeDay, summarizeTotals } from "@vietmap/tracking-sdk-react"
const route = await LiveMapController.getHistoryComparison({ userId }, dayStart, dayEnd, { dataSource: "raw" })
const metrics = summarizeDay(route.points, route.routeSummary, dayStart, { lateStartAfter: "08:30" })
```

---

## Hooks

Tất cả hooks cần `FleetworkProvider` trong tree. Trả về `{ data, isLoading, isFetching, error, refetch }`.

> Không dùng TanStack Query — hooks thuần `useState/useEffect`.

- **`isLoading`** — chỉ `true` ở lần tải đầu (chưa có data) → hiện skeleton. Có delay 150ms để tránh nháy với response nhanh.
- **`isFetching`** — `true` **mỗi khi có request đang chạy**, kể cả refetch nền (đổi trang/sort/filter/khoảng ngày) khi data cũ vẫn hiển thị. Dùng cho spinner/thanh loading.
- Các **report** giữ data cũ khi refetch nhưng vẫn hiện skeleton lại giống lần tải đầu mỗi khi đổi trang/sort/filter (để rõ là đang tải lại). Các hook polling (map/dashboard) thì không, tránh nháy skeleton mỗi nhịp poll.

```tsx
// Dashboard
const { data } = useSummaryCards({ date?, userIds?, pollInterval? })
const { data } = useMemberReport({ date?, page?, pageSize?, status?, userIds? })
const { data } = useActivityHeatmap({ from?, to?, metric?, userId?, userIds? })
const { data } = useFuelTracking({ from?, to?, groupBy?, userId?, userIds? })
const { data } = useMonthlyExpenses({ from?, to?, currency?, userIds? })

// LiveMap
const { data } = useMembers({ pollInterval?, nameKey?, teamKey?, maxUsers?, userIds? })
const { data } = useMember(userId)
const { data } = useHistoryRoute({ userId, startTime, endTime })

// Report
// userId? (1 user, drill-down) hoặc userIds? (nhiều user, summary lọc server-side)
const { data } = useTripSummaryReport({ from, to, page?, pageSize?, sortBy?, sortDesc?, userId?, userIds? })
const { data } = useTripDetailReport({ from, to, page?, pageSize?, sortBy?, sortDesc?, userId? })
const { data } = useFuelSummaryReport({ from, to, page?, pageSize?, sortBy?, sortDesc?, userId?, userIds? })
const { data } = useFuelDetailReport({ from, to, page?, pageSize?, sortBy?, sortDesc?, userId? })
const { data } = useActivityTimeReport({ from, to, page?, pageSize? })

// Tổng kết ngày (tính phía client) — trả về shape riêng, không phải { data }
const { rows, totals, teams, progress, truncated, isLoading, isComputing, error, refetch } =
  useDailyTeamReport({ date?, userIds?, nameKey?, teamKey?, teamFilter?, rules?, concurrency?, maxMembers?, trackBy? })
```

---

## Controllers (framework-agnostic)

Dùng ngoài React — Zustand, Redux, Node.js scripts, hoặc bất kỳ context nào.

```ts
import {
  initFleetwork,
  DashboardController,
  LiveMapController,
  ReportController,
} from "@vietmap/tracking-sdk-react";

initFleetwork({ apiKey: "...", baseUrl: "..." });

const summary = await DashboardController.getSummaryCards();
const members = await LiveMapController.getMembers({ pageSize: 3000 });
const some = await LiveMapController.getMembers({ userIds: ["u1", "u2"] }); // lọc server-side
const report = await DashboardController.getMemberReport(Date.now(), { userIds: ["u1", "u2"] });
const history = await LiveMapController.getHistoryRoute(userId, from, to);
const trips = await ReportController.getTripSummary({ from, to, userIds: ["u1", "u2"] });
const fuel = await ReportController.getFuelSummary({ from, to });
const userTrips = await ReportController.getTripDetail({ from, to, userId: "u1" }); // chi tiết 1 user
```

> **POST + `userIds`:** Toàn bộ `DashboardController.*` và `LiveMapController.getMembers`, `ReportController.getTripSummary`/`getFuelSummary` gọi bản **POST** (body) của API. Truyền `userIds` (mảng) để backend lọc nhiều user server-side; vượt **1000** id sẽ tự tách nhiều call rồi gộp. Báo cáo **chi tiết** (`getTripDetail`/`getFuelDetail`), `getActivityTime`, history/latest vẫn **GET**; chi tiết lọc **1 user** qua `userId`.

### Xuất Excel — `exportMembers` / `downloadMembersExport`

Xuất danh sách nhân viên ra file `.xlsx` 2 sheet (**Tổng quan**: tổng số + đếm theo trạng thái + thời điểm xuất; **Chi tiết**: STT, User ID, Họ tên, Nhóm, Trạng thái, Tốc độ, lat/lng, Lần cuối nhận tín hiệu, Số giờ mất tín hiệu). File được sinh **client-side, không thêm dependency**.

```ts
import { LiveMapController } from "@vietmap/tracking-sdk-react";

// Tải thẳng file về máy (browser)
await LiveMapController.downloadMembersExport();                              // tất cả
await LiveMapController.downloadMembersExport({ statuses: ["signal_lost"] }); // theo trạng thái
await LiveMapController.downloadMembersExport({
  statuses: ["moving", "stopped"],
  userIds: ["u1", "u2"],          // lọc server-side như getMembers
  fileName: "bao-cao.xlsx",
});

// Hoặc lấy Blob để tự xử lý (upload, gửi mail, ...)
const blob = await LiveMapController.exportMembers({ statuses: ["signal_lost"] });
```

Helper cấp thấp cũng được export: `buildMembersWorkbook(members, statuses?)` dựng Blob từ mảng `MemberStatus` có sẵn (không fetch), và `buildXlsx(sheets)` / `downloadBlob(blob, fileName)` để tự dựng file Excel bất kỳ.

### `HttpService` — gọi endpoint tuỳ chỉnh

Dùng client đã có sẵn API key + error handling (401/403 tự phát auth event) để gọi endpoint riêng:

```ts
import { HttpService } from "@vietmap/tracking-sdk-react";

const data = await HttpService.get<MyType>("my/endpoint", { from, to });
const created = await HttpService.post<MyType>("my/endpoint", { name: "..." });
```

Cả 4 method `get/post/put/delete` trả thẳng `data`; lỗi đã được interceptor normalize thành `SdkError` (`message` dễ đọc + `status`). Tham số cuối (optional) nhận `AxiosInstance` riêng nếu không muốn dùng global client.

### Lịch sử hành trình — `dataSource`

`getHistoryComparison()` và `getHistoryRoute()` nhận option `dataSource` để chọn tuyến mà backend dựng.

| `dataSource` | Backend làm gì | `points` lấy từ | Field đi kèm |
| --- | --- | --- | --- |
| bỏ trống / `null` | **Mặc định.** Không gửi `DataSource`. Ưu tiên enriched; khoảng thời gian nào chưa map-matching thì tự fallback sang raw | `enrichedSegments` (flatten), fallback `trackingData` | `enrichedSegments` (khi có) |
| `"raw"` | Bỏ qua map-matching hoàn toàn (không query enriched) | `trackingData` (GPS gốc) | `rawPoints` |
| `"both"` | Query cả hai nguồn, trả song song để client tự đối chiếu | `enrichedSegments` (flatten) | `rawPoints` + `enrichedPoints` + `enrichedSegments` |
| `"merged"` | Lấy enriched làm xương sống, chèn raw vào các đoạn matcher không match được | `trackingData` (tuyến đã ghép) | `routeSummary` |

```ts
import { LiveMapController } from "@vietmap/tracking-sdk-react";

// Mặc định — backend tự quyết enriched hay raw
const auto = await LiveMapController.getHistoryComparison(userId, from, to);
auto.dataSource; // null

// GPS gốc, không map-matching — nhẹ nhất
const raw = await LiveMapController.getHistoryComparison(userId, from, to, {
  dataSource: "raw",
});

// Đối chiếu: vẽ enriched liền nét, raw nét đứt chồng lên
const cmp = await LiveMapController.getHistoryComparison(userId, from, to, {
  dataSource: "both",
});
cmp.enrichedSegments?.forEach((seg) => drawPolyline(seg));  // vẽ từng segment riêng
if (cmp.rawPoints) drawDashed(cmp.rawPoints);

// Một tuyến liền mạch, không bị hở ở chỗ matcher fail
const merged = await LiveMapController.getHistoryComparison(userId, from, to, {
  dataSource: "merged",
});
drawPolyline(merged.points);

// getHistoryRoute() = getHistoryComparison().points
const points = await LiveMapController.getHistoryRoute(userId, from, to, {
  dataSource: "merged",
});
```

Kết quả trả về luôn có field `dataSource` echo lại mode đã dùng (`null` khi để backend tự chọn), nên khi truyền mode động bạn không cần tự theo dõi.

**Vì sao `points` lấy từ nguồn khác nhau:** với `"both"` và mode mặc định, `enrichedSegments` là tuyến chuẩn và mỗi segment phải vẽ thành **một polyline riêng** — nối chúng lại sẽ sinh đường chim bay ở chỗ matcher cắt. Với `"merged"` thì ngược lại: `trackingData` đã là tuyến ghép hoàn chỉnh, nếu lại flatten `enrichedSegments` sẽ mất đúng những điểm raw vừa chèn vào và hở lại như cũ.

> `rawPoints` được chuẩn hoá: ở mode `"raw"` backend trả GPS gốc trong `trackingData` và bỏ trống `rawData`, nhưng SDK vẫn set `rawPoints` để bạn đọc tuyến raw ở cùng một field bất kể mode.

#### Chọn mode từ component `<LiveMap />`

Prop `dataSource` được truyền thẳng xuống panel lịch sử; đổi prop sẽ tự fetch lại tuyến, giữ nguyên ngày đang chọn.

```tsx
<LiveMap apiKeyTilemap={key} dataSource="merged" />
```

> Chỉ `"both"` và `"raw"` trả về tuyến raw, nên nút bật/tắt **overlay raw nét đứt** trong LiveMap sẽ tự ẩn ở mode `"merged"` và ở mode mặc định khi backend dựng được enriched.

Xem [`src/example/pages/PageLiveMap.tsx`](src/example/pages/PageLiveMap.tsx) để có ví dụ cho người dùng bấm chọn 4 mode ngay trên UI.

### Lịch sử hành trình — lọc theo `deviceId` / `vehicleId`

`gps-tracking/history` lọc theo `UserId` / `DeviceId` / `VehicleId`. Tham số đầu (`target`) nhận **một `userId` dạng chuỗi**, hoặc **một object** khi cần lọc theo device/vehicle. Object có kiểu `HistoryTarget` — phải có **đúng MỘT** trong ba id: thiếu id (`{}`) **hoặc** truyền từ hai id trở lên đều bị **TypeScript báo lỗi ngay tại chỗ gọi**.

> ⚠️ **Vì sao ép đúng một id?** Backend **không** lọc giao nhau (AND): nếu gửi nhiều id, nó chỉ dùng một cái theo thứ tự ưu tiên **`UserId` > `VehicleId` > `DeviceId`** rồi bỏ qua phần còn lại — kể cả khi id ưu tiên cao không khớp gì (sẽ trả về rỗng). (Đã kiểm chứng trực tiếp trên API staging.) Nên type chặn luôn ở compile-time để không ai rơi vào bẫy.

```ts
// Theo user (dạng chuỗi cho gọn)
await LiveMapController.getHistoryComparison(userId, from, to);

// Chỉ theo thiết bị
await LiveMapController.getHistoryComparison({ deviceId: "device-001" }, from, to);

// Chỉ theo phương tiện, kèm mode tuyến
await LiveMapController.getHistoryRoute({ vehicleId: "vehicle-007" }, from, to, {
  dataSource: "merged",
});

// ❌ TypeScript báo lỗi — truyền 2 id (chỉ được đúng một)
await LiveMapController.getHistoryComparison({ userId, deviceId: "device-001" }, from, to);

// ❌ TypeScript báo lỗi — không có id nào
await LiveMapController.getHistoryComparison({}, from, to);
```

Hook `useHistoryRoute` nhận `userId` / `deviceId` / `vehicleId` (nullable, để tiện gate theo state) và tự **tắt fetch** khi cả ba đều trống. Chỉ nên set **một** id — nếu lỡ set nhiều, hook gửi một cái theo ưu tiên `userId` > `vehicleId` > `deviceId` và cảnh báo ở môi trường dev:

```tsx
const { data } = useHistoryRoute({ deviceId, startTime, endTime });
```

#### Chọn chiều tra lịch sử từ `<LiveMap />`

`<LiveMap>` là map nhiều member — click một member để xem tuyến. Prop `historyTrackBy` chọn **tra theo id nào của chính member đó**:

- **không set** (mặc định) → theo chuỗi ưu tiên `userId` > `vehicleId` > `deviceId`, lấy id đầu tiên có giá trị
- `"user"` / `"device"` / `"vehicle"` → dùng **đúng** id đó của member, **không** fallback

Chỉ gửi **đúng một id** — khớp cách backend lọc lịch sử. Khi set `trackBy` tường minh thì lựa chọn được tôn trọng tuyệt đối: nếu member không có id đó thì tuyến trả về rỗng (không âm thầm nhảy sang id khác). Chuỗi ưu tiên chỉ dùng cho trường hợp **không set**.

```tsx
<LiveMap apiKeyTilemap={key} historyTrackBy="vehicle" />
```

#### Segment: gộp trùng index & vẽ theo segment

`enrichedSegments` trả về có thể chứa nhiều entry cùng một `segmentIndex` (backend cắt một segment logic thành nhiều mảnh). SDK gộp chúng lại trước khi vẽ bằng helper thuần được export:

```ts
import { mergeSegmentsByIndex } from "@vietmap/tracking-sdk-react";

// EnrichedSegment[] -> EnrichedSegment[] (mỗi segmentIndex = 1 polyline)
const merged = mergeSegmentsByIndex(res.enrichedSegments);
```

Gộp theo index, nối điểm theo **thứ tự mảng** (không sort theo thời gian, tránh zigzag). Các segment sau gộp được vẽ thành các polyline riêng (cắt tại ranh giới nên không có đường "chim bay") nhưng **cùng một màu**.

**Marker chuyển tiếp 🔄** giữa hai segment (hover hiện time-gap — khoảng trống thời gian đó là lý do matcher cắt đoạn) **mặc định ẩn**; bật bằng prop `showTransitionMarkers` trên `<LiveMap>`:

```tsx
<LiveMap apiKeyTilemap="..." showTransitionMarkers />
```

---

## Hiệu năng

SDK được tối ưu sẵn cho fleet lớn + polling liên tục:

- **Poll không re-render khi dữ liệu không đổi** — hook tự so sánh payload; đội xe đứng yên / dashboard không đổi thì nhịp poll không kích hoạt lại sort danh sách, dựng GeoJSON, hay vẽ lại chart.
- **Danh sách nhân viên** memo hoá từng dòng (`React.memo`) + infinite-scroll, mượt với hàng nghìn member.
- **Biểu đồ Dashboard lazy-load `recharts`** — thư viện chart chỉ tải khi biểu đồ thực sự mount. Nếu app chỉ dùng `LiveMap` / `Report`, **recharts không vào bundle**.

Bản đồ (VietmapGL) cũng nạp động từ CDN, không phình bundle của consumer.

---

## Theming

Design tokens của SDK là bộ **shadcn slate (oklch)**, hỗ trợ sẵn light + dark.

### Dark mode

Class-based: app chỉ cần toggle class `.dark` trên `<html>` là toàn bộ SDK components (bảng, chart, popup, overlay) tự đổi theo — không cần cấu hình gì thêm:

```ts
document.documentElement.classList.toggle("dark");
```

### Tuỳ chỉnh qua prop `theme`

Tuỳ chỉnh CSS variables qua prop `theme` của `FleetworkProvider`:

```tsx
<FleetworkProvider
  theme={{
    colors: {
      primary:          "#2563eb",
      background:       "#0f172a",
      text:             "#f1f5f9",
      border:           "#1e293b",
      destructive:      "#ef4444",
      statusMoving:     "#10b981",
      statusStopped:    "#f59e0b",
      statusSignalLost: "#94a3b8",
    },
    borderRadius: 8,
    fontFamily: "Inter, sans-serif",
  }}
>
```

**`ThemeConfig`**

| Field                     | CSS variable           | Mô tả                          |
| ------------------------- | ---------------------- | ------------------------------ |
| `colors.primary`          | `--primary`            | Màu chính (button, focus ring) |
| `colors.background`       | `--background`         | Màu nền trang                  |
| `colors.text`             | `--foreground`         | Màu chữ chính                  |
| `colors.border`           | `--border`             | Màu viền                       |
| `colors.destructive`      | `--destructive`        | Màu lỗi / xoá                  |
| `colors.statusMoving`     | `--status-moving`      | Màu chấm "đang di chuyển"      |
| `colors.statusStopped`    | `--status-stopped`     | Màu chấm "dừng"                |
| `colors.statusSignalLost` | `--status-signal-lost` | Màu chấm "mất tín hiệu"        |
| `borderRadius`            | `--radius`             | Border radius (px)             |
| `fontFamily`              | `--dc-font`            | Font chữ                       |

---

## License

MIT © VietMap
