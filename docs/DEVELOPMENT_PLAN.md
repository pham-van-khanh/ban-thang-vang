# Development Plan — Football Draft Sân 7

> Cập nhật: 2026-12-16 · Trạng thái hiện tại: **kết thúc Phase 1 + prototype Phase 2**, đang chờ xác nhận nghiệp vụ.

## Tổng quan tiến độ

| Phase | Nội dung | Trạng thái |
|---|---|---|
| 1 – Business Analysis | Phân tích yêu cầu, business rules, ngoại lệ, user flow, state machine | ✅ Xong. **Chờ xác nhận 13 vấn đề mở** |
| 2 – UI/UX Prototype | 6 màn hình, mock data, realtime đa tab, tung đồng xu, pick, sân bóng, responsive | ✅ Bản đầu. Chờ góp ý UI |
| 3 – Backend & Database | Supabase schema, RLS, RPC, Realtime, cron | ⏳ Bắt đầu sau khi chốt vấn đề mở |
| 4 – Integration | `SupabaseDraftService`, bỏ mock, hoàn thiện ngoại lệ, chia sẻ | ⏳ |
| 5 – Testing | RPC integration, E2E Playwright, concurrency, permission, expiration, responsive | ⏳ |
| 6 – Deployment | Vercel + Supabase production, env, README vận hành | ⏳ |

## Phase 1 – Business Analysis ✅

- [x] [BUSINESS_REQUIREMENTS.md](BUSINESS_REQUIREMENTS.md): mục tiêu, phạm vi, FR/NFR
- [x] [BUSINESS_RULES.md](BUSINESS_RULES.md): quy tắc có mã, phân loại Spec/Giả định/Đề xuất, 13 vấn đề mở
- [x] [WORKFLOW.md](WORKFLOW.md): user flow, state machine của phiên và của lượt, sequence diagram
- [ ] **Chủ dự án xác nhận BR-OPEN-01 → BR-OPEN-13** ← điều kiện để bắt đầu Phase 3

## Phase 2 – UI/UX Prototype ✅ (bản đầu)

- [x] Thiết kế hệ thống: [UI_UX_DESIGN.md](UI_UX_DESIGN.md), design token Tailwind v4
- [x] Domain engine thuần + 27 unit test
- [x] Mock server: localStorage làm DB, Web Locks làm row lock, BroadcastChannel làm realtime và presence
- [x] 6 màn hình, responsive desktop/mobile, Dev Panel
- [x] Kiểm tra E2E bằng Chrome headless (luồng đầy đủ, tranh chấp đồng thời, lượt bị chặn)
- [ ] Vòng góp ý UI với người dùng thật (1–2 buổi đá thử bằng prototype)
- [ ] Điều chỉnh prototype theo quyết định ở các vấn đề mở (ví dụ áp dụng quy tắc phòng ngừa BR-OPEN-01 C)

## Phase 3 – Backend & Database ✅ (16/12/2026, theo yêu cầu chủ dự án làm trước khi chốt BR-OPEN)

> Đã làm theo **đúng hành vi của prototype**: Admin xử lý lượt bị chặn bằng FREE_POSITION/SKIP_TURN, link đội trưởng gửi riêng.
> Khi chốt BR-OPEN, sửa **cả** `src/domain/draftEngine.ts` **và** RPC; test "đối chiếu với domain engine" sẽ báo nếu hai bên lệch nhau.

- [x] `supabase/migrations/20261216000001_init.sql`: enum, bảng, constraint, trigger hết hạn và realtime, RLS deny-all, 17 RPC
- [x] `supabase/migrations/20261216000002_cron_and_roster.sql`: pg_cron dọn dẹp hằng giờ, seed 23 thành viên
- [x] `src/services/supabase/supabase.integration.test.ts`: 9 test (TC-I-01..09) pass trên Supabase local
- [ ] ~~Rate limit `create_session`~~: không cần, vì chỉ Admin tạo được phiên (v0.2)

Kế hoạch ban đầu:


1. `supabase init`; dùng Supabase local (`supabase start`) để phát triển.
2. Migration theo [DATABASE_DESIGN.md](DATABASE_DESIGN.md): enum → bảng → index → trigger → RLS → seed formations.
3. RPC theo thứ tự: `create_session`, `get_session`, rồi `flip_coin`/`start_draft`, rồi `make_pick`, rồi phần còn lại.
4. Test RPC: chạy lại **toàn bộ kịch bản của `draftEngine.test.ts`** với RPC thật (đây là test chấp nhận) và bổ sung TC-P-*, TC-X-*.
5. Realtime: trigger broadcast; thử subscribe bằng `supabase-js`.
6. `pg_cron` dọn dẹp; rate limit `create_session`.

**Tiêu chí xong:** mọi TC-U chạy đúng trên RPC; TC-C-01, TC-C-03, TC-P-01..07, TC-X-01..05 pass trên Supabase local.

## Phase 4 – Integration ✅ phần chính

- [x] `SupabaseDraftService` (map `P0001` → `DraftError`), chọn bằng `VITE_DATA_SOURCE=supabase`, DevPanel tự ẩn
- [x] Realtime Broadcast `draft:{id}` + Presence `presence:{id}`; E2E nhiều browser context: người xem thấy lượt pick sau khoảng 0,5–0,7 giây
- [x] Sửa lỗi Modal bị panel khác đè lên (render qua portal)
- [ ] Xuất ảnh trên iOS/Android thật, retry có backoff, tách mock khỏi bundle production

Kế hoạch ban đầu:


1. `src/services/supabase/SupabaseDraftService.ts` implement `DraftService` (map lỗi `P0001` sang `DraftError`).
2. `VITE_DATA_SOURCE=supabase`; DevPanel tự ẩn (`devTools = null`).
3. Presence bằng Realtime Presence trên kênh `draft:{id}`.
4. Hoàn thiện: xuất ảnh trên iOS/Android, `Referrer-Policy`, xử lý lỗi mạng (retry có backoff cho `get_session`).
5. Xóa `src/services/mock` khỏi bundle production (dynamic import hoặc tree-shake theo env).

## Phase 5 – Testing (ước tính 2 ngày)

- `@playwright/test`: TC-E-*, TC-R-* (Chromium, WebKit, viewport mobile).
- Concurrency: script bắn song song `make_pick`; k6 cho 50 người xem.
- CI GitHub Actions: `typecheck`, `test`, `build`, Playwright trên Supabase local.

## Phase 6 – Deployment (ước tính 0,5 ngày) — hướng dẫn: [DEPLOYMENT.md](DEPLOYMENT.md)

- Supabase project production: chạy migration (`supabase db push`), bật `pg_cron`.
- Vercel: import repo, đặt env `VITE_DATA_SOURCE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; thêm header `Referrer-Policy: no-referrer`.
- Giữ project Supabase Free không bị tạm dừng: GitHub Action cron gọi `get_session('KEEPALIVE0')` mỗi ngày (bản thân lời gọi đã đủ tạo hoạt động; trả về `NOT_FOUND` không sao).
- README vận hành: cách xem log, cách xóa phiên thủ công, cách xoay key.

## Rủi ro

| Rủi ro | Ảnh hưởng | Giảm thiểu |
|---|---|---|
| Nghiệp vụ ngoại lệ chưa chốt | Phải sửa RPC | Chốt BR-OPEN trước Phase 3; logic nằm ở domain engine và RPC nên dễ sửa |
| Supabase Free tạm dừng project | Link không hoạt động trước trận | Keep-alive cron; tài liệu cách bật lại |
| Giới hạn Realtime gói Free | Mất đồng bộ khi đông người | Polling dự phòng 15 giây đã có sẵn |
| html-to-image không tương thích Safari | Không xuất được ảnh | Fallback "Sao chép danh sách"; test thiết bị thật ở Phase 5 |
| Đội trưởng offline làm Draft kẹt | Trải nghiệm kém | Tạo lại link đội trưởng; chốt BR-OPEN-08 |
