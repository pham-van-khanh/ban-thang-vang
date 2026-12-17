# Architecture — Football Draft Sân 7

> Phiên bản: 0.1 · Cập nhật: 2026-12-16

## 1. Tổng quan

Hệ thống gồm **SPA tĩnh + Backend-as-a-Service**, không có server riêng cần duy trì.

```mermaid
flowchart LR
  subgraph Client["Trình duyệt (React SPA trên Vercel CDN)"]
    UI[Pages & Features] --> ST[Zustand store]
    ST --> SVC[[DraftService interface]]
    SVC -.Phase 1-2.-> MOCK[MockDraftService<br/>localStorage + Web Locks + BroadcastChannel]
    SVC -.Phase 3+.-> SB[SupabaseDraftService<br/>supabase-js, anon key]
  end
  subgraph Supabase
    RPC[PostgreSQL RPC<br/>SECURITY DEFINER] --> PG[(Postgres<br/>RLS: deny-all)]
    PG -- trigger --> RT[Realtime Broadcast<br/>topic draft:{session_id}]
    CRON[pg_cron hourly] --> PG
    PRES[Realtime Presence]
  end
  SB -- rpc() --> RPC
  RT -- 'changed' {version} --> SB
  SB <-- track/sync --> PRES
```

### Nguyên tắc thiết kế

| # | Nguyên tắc | Hệ quả |
|---|---|---|
| 1 | **Server là nguồn sự thật** (BR-TECH-01) | Client không tự áp dụng pick. Mọi thay đổi đều đi theo vòng: RPC → tín hiệu → tải lại snapshot. |
| 2 | **Logic nghiệp vụ dạng hàm thuần, dùng chung** | `src/domain/draftEngine.ts` vừa phục vụ UI vừa làm đặc tả cho RPC SQL. Test domain đồng thời là test chấp nhận cho RPC. |
| 3 | **UI chỉ phụ thuộc vào interface** | `DraftService` có 2 implementation (mock, supabase). Đổi backend không phải sửa UI. |
| 4 | **Signal + refetch** cho realtime | Tin realtime chỉ mang `version`, không mang dữ liệu. Client luôn đọc snapshot qua RPC đã kiểm quyền và hạn phiên, nên không lộ dữ liệu qua kênh realtime và không cần xử lý merge. |
| 5 | **Deny-all + RPC** | Bảng không cho `anon` đọc hay ghi. Mọi truy cập đi qua function có kiểm tra token, nên RLS đơn giản và khó sai. |

## 2. Lựa chọn công nghệ

| Thành phần | Chọn | Lý do / ghi chú |
|---|---|---|
| UI | React 19 + TypeScript | Theo spec |
| Build | Vite | Theo spec. Dev server nhanh, build tĩnh |
| Styling | Tailwind CSS v4 | Theo spec. Design token đặt trong `@theme` (`src/index.css`) |
| UI components | Phong cách shadcn/ui (cva + tailwind-merge), viết tay trong `src/components/ui` | Giữ ít dependency. Khi cần component phức tạp (Select, Popover…) thì thêm bằng `npx shadcn add` |
| Animation | Motion (`motion/react`) | Theo spec. Tôn trọng `prefers-reduced-motion` qua `MotionConfig` |
| Icons | lucide-react | Theo spec |
| State | Zustand | Theo spec. Một store cho phiên đang mở, một store cho toast |
| Routing | react-router v7 | Cần có thêm (spec không nêu) |
| Export ảnh | html-to-image | Chụp DOM thành PNG; trên mobile chia sẻ qua Web Share API |
| Backend | Supabase (Postgres, RPC, Realtime, pg_cron) | Theo spec |
| Auth | **Token trong link** (không dùng Supabase Auth) | Spec yêu cầu người xem không đăng nhập; Admin và đội trưởng cũng chỉ cần link. Token hash bằng SHA-256 |
| Hosting | Vercel (static) | `vercel.json` rewrite SPA |
| Test | Vitest (unit); Playwright (E2E, Phase 5) | |

## 3. Cấu trúc source code

```
.
├── docs/                         # Tài liệu dự án (file này và các file khác)
├── public/                       # favicon
├── src/
│   ├── main.tsx                  # Bootstrap React + MotionConfig
│   ├── index.css                 # Tailwind v4 + design tokens + utilities (panel, hud-label…)
│   ├── app/App.tsx               # Router: / (xem), /s/:code, /admin, /admin/new, /admin/s/:code
│   ├── domain/                   # ⭐ Nghiệp vụ thuần – không import React/IO
│   │   ├── types.ts              #   Kiểu dữ liệu: Player, DraftSnapshot, TurnRecord…
│   │   ├── formations.ts         #   Sơ đồ có sẵn, nhãn vị trí
│   │   ├── draftEngine.ts        #   getTurnState, applyPick, resolveBlockedTurn, lineupIssues…
│   │   ├── setup.ts              #   validateSetup, parseQuickImport
│   │   ├── errors.ts             #   DraftError + mã lỗi (khớp mã lỗi RPC)
│   │   └── *.test.ts             #   Unit test = đặc tả nghiệp vụ
│   ├── services/
│   │   ├── draftService.ts       # Interface DraftService (hợp đồng UI ↔ backend)
│   │   ├── index.ts              # Chọn implementation theo VITE_DATA_SOURCE
│   │   └── mock/                 # Mock server (Phase 1–2) + seed data
│   ├── store/                    # Zustand: sessionStore (snapshot, pending, run()), toastStore
│   ├── hooks/                    # useSessionConnection (realtime + recovery), usePresence, useServerNow
│   ├── lib/                      # utils (cn…), crypto, time, links, credentials
│   ├── components/
│   │   ├── ui/                   # Button, Input, Badge, Avatar, Modal, Toaster (kiểu shadcn)
│   │   └── layout/               # AppHeader, Countdown
│   ├── features/                 # Theo màn hình nghiệp vụ
│   │   ├── setup/                # Screen 02 – SetupForm, PlayerSection, Teams/Formation
│   │   ├── waiting/              # Screen 03 – WaitingRoom, CoinFlip, ShareLinks
│   │   ├── draft/                # Screen 04 – DraftRoom, Pitch, PlayerPool, TurnBanner…
│   │   ├── result/               # Screen 05 – ResultView (xuất ảnh)
│   │   └── dev/                  # DevPanel (chỉ ở chế độ mock)
│   └── pages/                    # PublicPages (/, /s/:code), AdminPages (/admin…), SessionScreen (dispatcher), Expired
├── supabase/                     # (Phase 3) migrations/, functions/
├── vercel.json                   # SPA rewrite
└── .env.example
```

**Quy tắc phụ thuộc:** `pages → features → components/hooks/store → services → domain`. `domain` không import gì ngoài chính nó.

## 4. Mô hình dữ liệu phía client

Client chỉ giữ **một snapshot** (`DraftSnapshot`, xem `src/domain/types.ts`) cùng với `viewer` (vai trò) và `serverNow`. Mọi thông tin hiển thị (đội hình, lượt, slot trống, cảnh báo) đều được **suy ra** từ snapshot bằng hàm thuần (`buildRoster`, `getTurnState`, `teamView`…). Một phiên có khoảng 30 cầu thủ, nên snapshot nhỏ hơn 10 KB và việc tải lại toàn bộ mỗi lần thay đổi là chấp nhận được.

## 5. Hợp đồng API (RPC)

Mỗi method của `DraftService` tương ứng với một Postgres function. Tham số `p_token` là token trong link. Chi tiết SQL ở [DATABASE_DESIGN.md §6](DATABASE_DESIGN.md#6-rpc-functions).

| Method | RPC | Quyền | Trạng thái hợp lệ |
|---|---|---|---|
| verifyAdmin / getRoster / saveRoster / listSessions | `verify_admin`, `get_roster`, `save_roster`, `list_sessions` | Admin (mã CLB) | — |
| getCurrentSessionCode | `get_current_session()` | Công khai | Phiên đang diễn ra mới nhất; không có thì trận đã xong gần nhất (BR-HS-01) |
| listMatches | `list_matches()` | Công khai | Các phiên COMPLETED |
| getPlayerStats | `get_player_stats()` | Công khai | Trận COMPLETED đã có kết quả (BR-ST) |
| deleteSession | `delete_session(p_code, p_token)` | Admin | Mọi trạng thái (BR-HS-04) |
| createSession | `create_session(p_key, p_payload jsonb)` | Admin (mã CLB) | — |
| getSession | `get_session(p_code, p_token)` | Mọi vai trò | Chưa hết hạn, **hoặc** COMPLETED (sau 48h token đội trưởng thành người xem) |
| updateSetup | `update_setup(p_code, p_token, p_payload)` | Admin | CREATED |
| openWaitingRoom | `open_waiting_room(p_code, p_token)` | Admin | CREATED |
| reopenSetup | `reopen_setup(p_code, p_token)` | Admin | WAITING, chưa tung |
| rotateCaptainLinks | `rotate_captain_links(p_code, p_token)` | Admin | Còn hạn |
| getCaptainLinks | `get_captain_links(p_code, p_token)` → `{HOME, AWAY}` hoặc null | Admin | Còn hạn (BR-RL-10) |
| flipCoin | `flip_coin(p_code, p_token)` | Admin | WAITING, chưa tung |
| startDraft | `start_draft(p_code, p_token)` | Admin | WAITING, đã tung |
| makePick | `make_pick(p_code, p_token, p_player_id, p_position, p_expected_turn_no)` | Captain đúng lượt | DRAFTING |
| resolveBlocked | `resolve_blocked(p_code, p_token, p_resolution, p_expected_turn_no)` | Admin | DRAFTING, lượt bị chặn |
| resetDraft | `reset_draft(p_code, p_token)` | Admin | DRAFTING / COMPLETED |
| endDraft | `end_draft(p_code, p_token)` | Admin | DRAFTING |
| setMatchResult | `set_match_result(p_code, p_token, p_result)` — `HOME` / `AWAY` / `DRAW` / null | Admin | COMPLETED (kể cả sau 48h) |
| listComments | `list_comments(p_code)` | Công khai | Chưa hết hạn, hoặc COMPLETED |
| postComment | `post_comment(p_code, p_token, p_author_name, p_body)` | Mọi người (token chỉ để gắn nhãn) | Chưa hết hạn |
| deleteComment | `delete_comment(p_code, p_token, p_comment_id)` | Admin | — |

**Mã lỗi** (RPC `RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='<CODE>'`, client map sang `DraftError`):
`NOT_FOUND, SESSION_EXPIRED, FORBIDDEN, INVALID_STATE, NOT_YOUR_TURN, STALE_TURN, PLAYER_NOT_FOUND, PLAYER_IS_CAPTAIN, PLAYER_ALREADY_PICKED, POSITION_NOT_PLAYABLE, POSITION_MISMATCH, TURN_NOT_BLOCKED, INVALID_SETUP`.

**Xác thực (v0.2):** Admin dùng **một mã chung của CLB** (hash trong `club_settings`) cho mọi RPC Admin; đội trưởng dùng token riêng mỗi phiên (`session_access`). **Rate limit:** *chưa làm.* Mã Admin sinh bằng `npm run admin-key` dài 32 ký tự ngẫu nhiên (192 bit), nên dò mã là không khả thi. Chỉ cần thêm rate limit theo IP nếu cho phép dùng mã ngắn.

**Cài đặt (Phase 3–4):** `supabase/migrations/*.sql` và `src/services/supabase/supabaseDraftService.ts`. Hàm nội bộ nằm ở schema `app` (không expose qua API). Hàm `public.*` là `SECURITY DEFINER` với `search_path=''`, và chỉ 17 RPC trên được `GRANT EXECUTE` cho `anon`.

## 6. Realtime

| Kênh | Cơ chế | Nội dung |
|---|---|---|
| `draft:{session_id}` – event `changed` | **Broadcast** do trigger `AFTER UPDATE ON draft_sessions` gửi bằng `realtime.send(...)` | `{ version }` – không có dữ liệu nghiệp vụ |
| `comments:{session_id}` – event `changed` | **Broadcast** do trigger trên `session_comments` (thêm/xóa) | `{}` – client gọi lại `list_comments` |
| `presence:{session_id}` | **Presence** (kênh riêng) – client `track({ role, side })` | Trạng thái online của Admin và đội trưởng, số người xem |

- `session_id` (UUID) chỉ có được sau khi gọi `get_session` với `code` đúng, nên topic không đoán được.
- Presence do client tự khai báo, nên về lý thuyết có thể giả mạo "đội trưởng online". Rủi ro thấp vì đây chỉ là chỉ báo và không cấp quyền gì. Phương án chặt chẽ hơn nếu cần: RPC `heartbeat(token)` ghi `last_seen_at` vào `session_access`.
- Mock (Phase 1): `BroadcastChannel('fd-mock-realtime')` và `BroadcastChannel('fd-mock-presence')` giả lập đúng hành vi trên giữa các tab.

## 7. Bảo mật

| Mối đe dọa | Biện pháp |
|---|---|
| Giả mạo đội trưởng hoặc Admin | Token 192 bit ngẫu nhiên. Server chỉ lưu SHA-256. So khớp hash trong RPC |
| Lộ token qua log hoặc Referer | Token nằm trong URL **fragment** `#k=` (trình duyệt không gửi fragment lên server). `Referrer-Policy: no-referrer` (vercel.json) |
| Người xem ghi dữ liệu | Không có quyền trên bảng; RPC ghi đều yêu cầu mã Admin hoặc token đội trưởng |
| Đoán mã Admin | Mã ≥ 6 ký tự (khuyến nghị ≥ 16 ký tự ngẫu nhiên khi triển khai), chỉ lưu hash; `npm run admin-key` sinh mã 32 ký tự ngẫu nhiên; `/admin#k=` bị xóa khỏi thanh địa chỉ ngay khi đọc |
| Link đội trưởng bị gửi vào nhóm | Tạo lại link (thu hồi ngay); phương án "nhận ghế + Admin duyệt" chờ chốt (BR-OPEN-12) |
| Đọc dữ liệu phiên khác | Không có SELECT trực tiếp. `get_session` cần `code` (khoảng 50 bit). Không có API liệt kê phiên |
| Pick ngoài lượt / sai vị trí / double pick | Kiểm tra trong RPC + `FOR UPDATE` + unique constraint (xem DATABASE_DESIGN §5) |
| Lộ service-role key | Frontend chỉ có `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY`. Service-role chỉ dùng trong CI hoặc dashboard |
| XSS qua tên cầu thủ | React tự escape. Không dùng `dangerouslySetInnerHTML`. Avatar URL chỉ render qua `<img src>` |
| Spam tạo phiên | Chỉ Admin tạo được phiên (v0.2); giới hạn ≤ 60 cầu thủ mỗi phiên |

## 8. Triển khai & chi phí

| Dịch vụ | Gói | Ghi chú (cần kiểm tra lại giới hạn hiện hành khi triển khai) |
|---|---|---|
| Vercel | Hobby (miễn phí) | Static SPA, `vercel.json` rewrite về `index.html` |
| Supabase | Free | Database nhỏ (mỗi phiên vài chục KB, tự xóa sau 49 giờ). Realtime đủ cho nhóm nhỏ. **Project Free bị tạm dừng sau một thời gian không hoạt động.** Có thể dùng GitHub Action cron gọi một RPC nhẹ hằng ngày để giữ project hoạt động, hoặc chấp nhận bật lại thủ công |

Biến môi trường (Vercel): `VITE_DATA_SOURCE=supabase`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Các bước chi tiết: [DEPLOYMENT.md](DEPLOYMENT.md).

## 9. Quyết định kiến trúc (ADR tóm tắt)

| # | Quyết định | Phương án đã cân nhắc | Lý do |
|---|---|---|---|
| ADR-1 | RPC SECURITY DEFINER thay vì RLS theo từng bảng | RLS + JWT custom claims; Edge Functions | Token không phải user Supabase. Một transaction SQL vừa khóa dòng vừa kiểm tra, nên nhanh và không bị cold start như Edge Function |
| ADR-2 | Broadcast "signal + refetch" thay vì `postgres_changes` | `postgres_changes` trên bảng | `postgres_changes` cần SELECT policy cho anon, tức là mở bảng. Signal nhỏ, không lộ dữ liệu |
| ADR-3 | Snapshot JSON đầy đủ cho mỗi lần đọc | Đọc từng bảng / delta | Dữ liệu nhỏ, logic client đơn giản, khó lệch trạng thái |
| ADR-4 | `expires_at` do **trigger** đặt bằng `created_at + 48h` và chặn sửa `created_at` | Generated column (Postgres không cho dùng vì `timestamptz + interval` không IMMUTABLE); cột tự do | Bảo đảm ở tầng DB rằng không thể gia hạn (BR-LC-02) |
| ADR-5 | `EXPIRED` là trạng thái suy ra | Cron cập nhật status | Không phụ thuộc độ trễ của cron; RPC kiểm tra `now()` |
| ADR-6 | Mock server trong trình duyệt cho Phase 1–2 | json-server; MSW | Không cần chạy thêm process. Demo được realtime đa tab và tranh chấp đồng thời (Web Locks) |
