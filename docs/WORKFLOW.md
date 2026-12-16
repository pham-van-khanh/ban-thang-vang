# Workflow — User Flow & Draft State Machine

> Phiên bản: 0.2 · Cập nhật: 2026-12-16 · Mã quy tắc tham chiếu [BUSINESS_RULES.md](BUSINESS_RULES.md)

## 1. Luồng tổng quan

```mermaid
flowchart LR
  AD[/admin<br/>mã Admin/] --> DB[Bảng điều khiển<br/>phiên + danh sách đội]
  DB -->|Tạo phiên| S[Screen 02 Setup<br/>tick người tham gia từ danh sách đội]
  H["/ (mọi người)<br/>chỉ xem phiên mới nhất"] --> R{Trạng thái phiên}
  C["/s/code#k=token<br/>đội trưởng"] --> R
  S -->|Tạo phiên Draft<br/>status=CREATED| SE[Setup – chỉnh sửa<br/>+ link chia sẻ]
  SE -->|Mở phòng chờ| W[Screen 03<br/>Waiting Room]
  W -->|Chỉnh sửa<br/>chưa tung đồng xu| SE
  W -->|Tung đồng xu → Bắt đầu| D[Screen 04<br/>Draft Room]
  D -->|Hết cầu thủ / Admin kết thúc| RS[Screen 05<br/>Result]
  D -->|Reset| W
  RS -->|Reset| W
  R --> W & D & RS
  R -->|Hết hạn / không tồn tại| X[Screen 06<br/>Expired]
  W & D & RS -. đồng hồ về 0 .-> X
```

Các route: `/` (chỉ xem phiên mới nhất), `/s/{code}` (xem; có `#k=` token đội trưởng thì pick được), `/admin`, `/admin/new`, `/admin/s/{code}` (cần mã Admin). Màn hình được chọn theo `status` của phiên và `role` của người xem:

| status \ role | Admin | Captain | Spectator |
|---|---|---|---|
| CREATED | Setup (chỉnh sửa) + link | Waiting Room ("Admin đang thiết lập") | Như Captain |
| WAITING | Waiting Room + nút Tung đồng xu / Bắt đầu / Chỉnh sửa | Waiting Room | Waiting Room |
| DRAFTING | Draft Room + điều khiển Admin | Draft Room (pick khi đến lượt) | Draft Room (chỉ xem) |
| COMPLETED | Result + Reset | Result | Result |
| EXPIRED / không tồn tại | Expired | Expired | Expired |

## 2. State machine của phiên

```mermaid
stateDiagram-v2
  [*] --> CREATED: create_session
  CREATED --> CREATED: update_setup
  CREATED --> WAITING: open_waiting_room\n(setup hợp lệ)
  WAITING --> CREATED: reopen_setup\n(chỉ khi chưa tung đồng xu)
  WAITING --> WAITING: flip_coin (1 lần)
  WAITING --> DRAFTING: start_draft\n(đã tung đồng xu)
  DRAFTING --> DRAFTING: make_pick / resolve_blocked
  DRAFTING --> COMPLETED: hết cầu thủ (tự động)\nhoặc end_draft
  DRAFTING --> WAITING: reset_draft
  COMPLETED --> WAITING: reset_draft
  CREATED --> EXPIRED: now ≥ expires_at
  WAITING --> EXPIRED: now ≥ expires_at
  DRAFTING --> EXPIRED: now ≥ expires_at
  COMPLETED --> EXPIRED: now ≥ expires_at
  EXPIRED --> [*]: cron xóa (sau 1 giờ)
```

- `EXPIRED` là **trạng thái suy ra** từ `now() ≥ expires_at`. Mọi RPC đều kiểm tra điều kiện này trước tiên, nên không cần job cập nhật cột `status`. Cột `status` trong DB chỉ chứa 4 giá trị còn lại.
- Thao tác hợp lệ cho từng trạng thái:

| Thao tác | CREATED | WAITING | DRAFTING | COMPLETED |
|---|:-:|:-:|:-:|:-:|
| update_setup | ✅ | — | — | — |
| open_waiting_room | ✅ | — | — | — |
| reopen_setup | — | ✅ (chưa tung) | — | — |
| flip_coin | — | ✅ (1 lần) | — | — |
| start_draft | — | ✅ (đã tung) | — | — |
| make_pick | — | — | ✅ | — |
| resolve_blocked | — | — | ✅ (khi bị chặn) | — |
| end_draft | — | — | ✅ | — |
| reset_draft | — | — | ✅ | ✅ |
| rotate_captain_links | ✅ | ✅ | ✅ | ✅ |

## 3. State machine của lượt pick (trong DRAFTING)

```mermaid
stateDiagram-v2
  direction LR
  [*] --> LeaderTurn
  LeaderTurn: Lượt lẻ – A tự chọn vị trí P
  FollowerTurn: Lượt chẵn – B bắt buộc pick vị trí P
  Blocked: Bị chặn – B không còn ai đá được P
  FreeTurn: B được chọn tự do (Admin cho phép)
  LeaderTurn --> FollowerTurn: A pick (X, P)
  LeaderTurn --> Done: hết cầu thủ
  FollowerTurn --> LeaderTurn: B pick (Y, P)
  FollowerTurn --> Done: hết cầu thủ
  FollowerTurn --> Blocked: eligible(P) = ∅ và còn cầu thủ
  Blocked --> FreeTurn: Admin – FREE_POSITION
  Blocked --> LeaderTurn: Admin – SKIP_TURN (ghi lượt SKIP)
  FreeTurn --> LeaderTurn: B pick (Y, bất kỳ)
  FreeTurn --> Done: hết cầu thủ
  Done --> [*]: status = COMPLETED
```

Công thức (khớp với `src/domain/draftEngine.ts › getTurnState`):

```
turnNo           = số bản ghi lượt (PICK + SKIP) + 1
pairNo           = ceil(turnNo / 2)
isLeader         = turnNo lẻ
side             = isLeader ? coin_winner : đội còn lại
requiredPosition = isLeader || freePositionTurnNo = turnNo ? null : turns[turnNo-2].position
blocked          = requiredPosition ≠ null ∧ available ≠ ∅ ∧ không ai trong available đá được requiredPosition
squadRole(P)     = starters(side, P) (tính cả đội trưởng) < slots[P] ? STARTER : SUB
```

## 4. Quy trình xác nhận pick (12 bước theo spec)

```mermaid
sequenceDiagram
  autonumber
  actor C as Đội trưởng (đang có lượt)
  participant UI as Draft Room (client)
  participant RPC as RPC make_pick (Postgres)
  participant DB as Tables
  participant RT as Supabase Realtime
  actor O as Người khác (Admin / Captain / Spectator)

  Note over UI: (1) Quyền & (2) lượt đã biết từ snapshot<br/>→ chỉ đội có lượt thấy nút xác nhận
  C->>UI: (3) Chọn vị trí (A) / vị trí bị khóa sẵn (B)
  UI-->>C: (4) Danh sách cầu thủ đá được vị trí đó
  C->>UI: (5) Chọn cầu thủ – xem trước Chính thức/Dự bị, cảnh báo BR-PK-09
  C->>UI: (6) "Khóa lựa chọn" (nút bị khóa khi đang gửi)
  UI->>RPC: make_pick(code, token, player, position, expectedTurnNo)
  RPC->>DB: BEGIN; SELECT … FROM draft_sessions WHERE code=… FOR UPDATE
  RPC->>RPC: (7) Kiểm tra: hạn phiên → token → DRAFTING → expectedTurnNo → đúng lượt<br/>→ cầu thủ hợp lệ → vị trí đăng ký → vị trí bắt buộc
  alt Không hợp lệ
    RPC-->>UI: lỗi (NOT_YOUR_TURN, STALE_TURN, POSITION_MISMATCH…)
    UI-->>C: Toast lỗi + tải lại snapshot
  else Hợp lệ
    RPC->>DB: (8) INSERT draft_picks (unique session+player, session+turn)
    RPC->>DB: (9) INSERT team_members (STARTER/SUB)
    RPC->>DB: (10) lịch sử = draft_picks
    RPC->>DB: (11) UPDATE draft_sessions: next_turn_no+1, version+1, [status=COMPLETED]
    RPC->>RT: trigger → realtime.send('draft:{id}', 'changed', {version})
    RPC-->>UI: OK; COMMIT
    RT-->>O: (12) tín hiệu 'changed'
    O->>RPC: get_session(code, token) → snapshot mới
    UI->>RPC: get_session → snapshot mới (hiệu ứng "Locked in")
  end
```

## 5. Tạo phiên & chia sẻ link

```mermaid
sequenceDiagram
  actor A as Admin
  participant UI
  participant RPC
  A->>UI: /admin – nhập mã Admin (hoặc mở /admin#k=…)
  UI->>RPC: verify_admin(key) → get_roster(key)
  A->>UI: Tên trận, tick người tham gia từ danh sách đội (+ khách), sơ đồ, đội, đội trưởng
  UI->>UI: validateSetup() – hiển thị lỗi/cảnh báo ngay
  A->>UI: Tạo phiên Draft
  UI->>RPC: create_session(key, payload)
  RPC->>RPC: validate lại; sinh code + 2 token đội trưởng; lưu SHA-256(token)
  RPC-->>UI: {code, captain_tokens, expires_at}
  UI->>UI: Cache link đội trưởng (localStorage) → /admin/s/{code}
  A->>A: Gửi "/" vào nhóm chat; gửi RIÊNG link cho từng đội trưởng
```

## 6. Tung đồng xu

1. Admin bấm **Tung đồng xu**, gọi RPC `flip_coin`. Server sinh bit ngẫu nhiên (`gen_random_bytes`), ghi `coin_winner` và `coin_flipped_at`, tăng `version`.
2. Mọi client nhận tín hiệu và tải lại snapshot. Nếu `serverNow - coin_flipped_at < 15s` và tab chưa xem thì chạy animation 2,6 giây rồi hiện người thắng; các trường hợp khác hiện kết quả tĩnh.
3. Reload trang không đổi kết quả, vì kết quả là dữ liệu trên server (BR-RD-03).

## 7. Khôi phục kết nối & reload

| Sự kiện | Hành vi client |
|---|---|
| Mở hoặc reload trang | `get_session` lấy snapshot đầy đủ, rồi subscribe realtime và presence |
| Nhận tín hiệu `changed` | Tải lại snapshot. Bỏ qua response cũ (`version` nhỏ hơn bản đang có) |
| Tab ẩn rồi hiện lại (`visibilitychange`) | Tải lại snapshot |
| `offline` / `online` | Hiện badge "Mất kết nối"; khi có mạng thì tải lại snapshot |
| Realtime rớt mà không báo lỗi | Polling dự phòng mỗi 15 giây |
| Pick bị từ chối `STALE_TURN` | Toast "Lượt đã thay đổi", xóa lựa chọn, tải lại |
| Đồng hồ về 0 | Hiện ngay màn Expired và gọi lại server để xác nhận |

## 8. Hết hạn & dọn dẹp

```mermaid
flowchart LR
  T0[created_at] -->|+48h| E[expires_at]
  E -->|mọi RPC| X[SESSION_EXPIRED]
  E -->|+1h| C[pg_cron hourly:<br/>DELETE draft_sessions<br/>ON DELETE CASCADE]
  C --> NF[NOT_FOUND]
```
