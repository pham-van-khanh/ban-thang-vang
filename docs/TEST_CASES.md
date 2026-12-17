# Test Cases — Football Draft Sân 7

> Phiên bản: 0.1 · Cập nhật: 2026-12-16
>
> **Trạng thái:** ✅ Automated (chạy bằng `npm test`) · 🧪 Đã kiểm tra trên prototype (E2E bằng Chrome headless, chưa đưa vào repo) · ⏳ Planned (theo phase).
> **Loại:** U = Unit · I = Integration (RPC thật) · E = End-to-end · C = Concurrency · P = Permission · X = Expiration · R = Responsive.

## 1. Domain — Draft Engine (`src/domain/draftEngine.test.ts`)

| ID | BR | Loại | Kịch bản | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|---|
| TC-U-01 | PK-01 | U | Đội AWAY thắng tung đồng xu, pick 2 lượt | Lượt 1 AWAY (pick trước), lượt 2 HOME (vị trí bắt buộc), lượt 3 AWAY (cặp 2) | ✅ |
| TC-U-02 | PK-01 | U | HOME pick khi đang là lượt AWAY | `NOT_YOUR_TURN` | ✅ |
| TC-U-03 | PK-06 | U | Gửi `expectedTurnNo` cũ | `STALE_TURN` | ✅ |
| TC-U-04 | LC-01 | U | Pick khi phiên đang WAITING | `INVALID_STATE` | ✅ |
| TC-U-05 | PK-03 | U | A pick DF, B pick MF | `POSITION_MISMATCH`; B pick DF thì OK | ✅ |
| TC-U-06 | PK-02 | U | A chọn lại vị trí FW của cặp trước | OK | ✅ |
| TC-U-07 | PK-04 | U | Pick cầu thủ GK ở vị trí FW | `POSITION_NOT_PLAYABLE` | ✅ |
| TC-U-08 | PL-04 | U | Cầu thủ DF/MF đã được pick ở DF, đội kia pick người này ở MF | `PLAYER_ALREADY_PICKED`; không còn trong danh sách available | ✅ |
| TC-U-09 | CP-04 | U | Pick đội trưởng | `PLAYER_IS_CAPTAIN`; đội trưởng không có trong available | ✅ |
| TC-U-10 | PK-07 | U | Pick ID không tồn tại | `PLAYER_NOT_FOUND` | ✅ |
| TC-U-11 | CP-03 | U | Đội trưởng MF trong sơ đồ 2-3-1 | Còn 2 slot MF, pick MF vẫn vào STARTER | ✅ |
| TC-U-12 | SQ-03 | U | Pick GK thứ 2 cho cùng một đội | `SUB` | ✅ |
| TC-U-13 | PK-09 | U | A định pick GK cuối cùng | `wouldBlockFollower = true`; với DF còn người thì `false` | ✅ |
| TC-U-14 | EX-01 | U | B không còn ai đá GK | `blocked = true`; pick vị trí khác bị `POSITION_MISMATCH` (không tự bỏ qua quy tắc) | ✅ |
| TC-U-15 | EX-01 | U | Admin `FREE_POSITION` | B pick được vị trí bất kỳ, `positionRule = FREE_BY_ADMIN`, lượt sau về A | ✅ |
| TC-U-16 | EX-01 | U | Admin `SKIP_TURN` | Ghi lượt SKIP (actor ADMIN), lượt 3 thuộc A | ✅ |
| TC-U-17 | EX-01 | U | Xử lý ngoại lệ khi lượt không bị chặn | `TURN_NOT_BLOCKED` | ✅ |
| TC-U-18 | END-01, EX-02 | U | 3 cầu thủ (số lẻ) | Tự COMPLETED/ALL_PICKED; A có nhiều hơn 1 người | ✅ |
| TC-U-19 | EX-04 | U | Không ai được pick | `lineupIssues`: mỗi đội thiếu 4 vị trí; MF 1/3 | ✅ |
| TC-U-20 | TECH-01 | U | Sau một lần pick | `version` tăng 1 | ✅ |

### 1b. v0.3 — chế độ pick & 50/50 (`draftEngine.test.ts`)

| ID | BR | Loại | Kịch bản | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|---|
| TC-U-30 | PM-02 | U | Chế độ tự do: đội trước pick GK, đội sau pick FW | Không có vị trí bắt buộc; mọi lượt ghi `FREE` | ✅ |
| TC-U-31 | PM-02 | U | Chế độ tự do, pick người GK duy nhất | Không cảnh báo chặn, lượt sau không bị chặn, `resolveBlocked` → `TURN_NOT_BLOCKED` | ✅ |
| TC-U-32 | PM-02, PK-04, SQ-03 | U | Chế độ tự do, pick sai vị trí đăng ký / vượt slot | `POSITION_NOT_PLAYABLE`; chính thức/dự bị tính như cũ | ✅ |
| TC-U-33 | FF-01 | U | Người 50/50 trong danh sách pick / bị pick | Không có trong danh sách; pick → `PLAYER_ALREADY_PICKED` | ✅ |
| TC-U-34 | FF-02 | U | Quay 5 người 50/50 với hai kết quả random đầu khác nhau | Chia 3–2 hoặc 2–3 theo đội được quay đầu; không trùng người | ✅ |
| TC-U-35 | FF-03 | U | 4 người 50/50 (GK/DF, GK, DF, DF) cùng về một đội | GK chính thức → GK dự bị → DF chính thức ×2 | ✅ |
| TC-U-36 | FF-02 | U | Bắt đầu pick có người 50/50 | DRAFTING, người 50/50 chiếm slot trước, lượt pick bắt đầu từ 1 | ✅ |
| TC-U-37 | FF-02, END-01 | U | Chỉ có người 50/50 ngoài đội trưởng | Hoàn thành ngay sau khi quay | ✅ |
| TC-U-38 | FF-01 | U | Đội trưởng nằm trong 50/50; chỉ có người 50/50; số 50/50 lẻ (`setup.test.ts`) | Lỗi; hợp lệ; cảnh báo | ✅ |

### 1c. v0.4 — kết quả trận, lịch sử, % thắng (`history.test.ts`)

| ID | BR | Loại | Kịch bản | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|---|
| TC-U-40 | ST-01, ST-02 | U | 5 trận: HOME thắng ×3, hòa, AWAY thắng | Đội trưởng HOME 5 trận 3-1-1 = 60%; người vào đội nhờ 50/50 cũng được tính; người được pick tính theo đội của mình | ✅ |
| TC-U-41 | ST-02, ST-03 | U | Có trận chưa có kết quả, phiên chưa xong, khách mời, thành viên đã bị xóa khỏi danh sách | Không tính các trường hợp này | ✅ |
| TC-U-42 | ST-03 | U | Thành viên đổi tên; danh sách rỗng | Thống kê giữ theo ID, tên mới; không có trận → bảng rỗng | ✅ |
| TC-U-43 | ST-04 | U | Xếp hạng khi % bằng nhau; 0 trận; 2/3 | Đá nhiều hơn đứng trước; 0%; "67%" | ✅ |
| TC-U-44 | MR-01..03 | U | Ghi / đổi / xóa kết quả; ghi lại giá trị cũ | `version` tăng; không đổi thì không tăng version | ✅ |
| TC-U-45 | MR-02 | U | Ghi kết quả khi đang pick; giá trị lạ | `INVALID_STATE`; `INVALID_INPUT` | ✅ |
| TC-U-46 | LC-07 | U | Trận xong quá 48h; phiên chờ quá 48h | Trận xong vẫn xem được; phiên chưa xong thì không | ✅ |
| TC-U-47 | HS-01 | U | "/" khi có / không có phiên đang diễn ra; phiên đang diễn ra cũ hơn trận đã xong | Ưu tiên phiên đang diễn ra; không có thì trận xong gần nhất; chỉ có phiên hết hạn → không có gì | ✅ |
| TC-U-48 | HS-02 | U | Danh sách trận | Chỉ phiên COMPLETED, mới nhất trước | ✅ |

## 2. Domain — Setup (`src/domain/setup.test.ts`)

| ID | BR | Kịch bản | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|
| TC-U-21 | — | Setup hợp lệ 14 người | Không có lỗi | ✅ |
| TC-U-22 | CP-01 | Thiếu tên trận, trùng đội trưởng, trùng màu | ≥ 3 lỗi | ✅ |
| TC-U-23 | CP-02 | Đội trưởng chỉ đá GK nhưng được gán MF | Lỗi | ✅ |
| TC-U-24 | FM-03 | Custom tổng 8; custom 2 GK | Lỗi "đúng 7", lỗi "1 thủ môn" | ✅ |
| TC-U-25 | EX-02 | 5 người để pick | Cảnh báo số lẻ và chưa đủ người, **không** có lỗi | ✅ |
| TC-U-26 | PL-07 | Nhập nhanh nhiều định dạng (`\|`, `-`, `:`, không dấu phân cách, số thứ tự, biệt danh, TM/HV/TV/TĐ, tên kết thúc bằng "Đ") | Parse đúng | ✅ |
| TC-U-27 | PL-07 | Dòng thiếu vị trí hoặc vị trí lạ | Vẫn thêm cầu thủ, kèm cảnh báo | ✅ |

## 3. End-to-end (prototype, đã chạy thủ công bằng script Playwright)

| ID | Kịch bản | Kết quả | Trạng thái |
|---|---|---|---|
| TC-E-01 | Home → Tạo phiên → Điền dữ liệu mẫu → Tạo → Mở phòng chờ | Có link; trạng thái WAITING | 🧪 |
| TC-E-02 | 4 tab (Admin, 2 Captain, Spectator) mở cùng phiên | Presence: 2 đội trưởng "Đã vào phòng" | 🧪 |
| TC-E-03 | Admin tung đồng xu | Mọi tab thấy cùng đội thắng; reload thì kết quả không đổi | 🧪 |
| TC-E-04 | Captain có lượt: tab DF → chọn thẻ → Khóa lựa chọn | Splash hiện ở tất cả các tab; tab đối ứng khóa sẵn DF | 🧪 |
| TC-E-05 | Bot pick đến hết | COMPLETED; Result hiện 2 sân, dự bị, 16 lượt | 🧪 |
| TC-E-06 | Dev: "Hết hạn ngay" | Admin và người xem đều chuyển sang Screen 06 | 🧪 |
| TC-E-07 | Lượt bị chặn → Admin "Cho … chọn tự do" | Đội đối ứng thấy chip "Admin cho phép", pick được vị trí khác | 🧪 |
| TC-E-08 | Xuất ảnh / Sao chép danh sách | Tải về PNG; clipboard có text | ⏳ (cần kiểm tra trên thiết bị thật: iOS Safari, Android Chrome) |
| TC-E-09 | Admin Reset trong lúc DRAFTING | Về WAITING, giữ kết quả tung đồng xu, `expires_at` không đổi | ⏳ |
| TC-E-10 | Admin "Chỉnh sửa thiết lập" sau khi đã tung đồng xu | Nút bị ẩn; RPC trả `INVALID_STATE` | ⏳ |

## 3b. Danh sách đội & phân quyền theo đường dẫn (v0.2)

| ID | Kịch bản | Kết quả | Trạng thái |
|---|---|---|---|
| TC-E-11 | Lần đầu vào `/admin` (prototype) → đặt mã Admin | Vào Bảng điều khiển; danh sách đội có 23 thành viên seed sẵn | 🧪 |
| TC-E-12 | Tạo phiên: Chọn tất cả từ danh sách đội, chọn 2 đội trưởng | Phiên có 23 người; cảnh báo "GK: cần 2, chỉ có 1" và "số lẻ (21)" | 🧪 |
| TC-E-13 | Mở `/` trên chính trình duyệt đã đăng nhập Admin | Badge "Người xem", không có nút điều khiển | 🧪 |
| TC-E-14 | `/` khi không có phiên còn hạn | "Chưa có phiên Draft nào" | 🧪 |
| TC-E-15 | Đội pick trước chọn GK duy nhất (Thanh Chu) | Cảnh báo trước khi khóa; đội kia bị chặn ngay lượt 2 (BR-OPEN-13) | 🧪 |
| TC-E-16 | Sửa vị trí một người trong phiên | Danh sách đội không đổi (BR-RO-03) | ⏳ |
| TC-P-09 | `/admin#k=` sai mã | Báo lỗi, quay về form đăng nhập; mã bị xóa khỏi thanh địa chỉ | ⏳ |
| TC-P-10 | Gọi `create_session` / `save_roster` không có mã Admin | `FORBIDDEN` | ⏳ I |

## 4. Concurrency

| ID | Kịch bản | Kết quả mong đợi | Trạng thái |
|---|---|---|---|
| TC-C-01 | Captain gửi 2 request pick (2 cầu thủ khác nhau) cùng lúc từ 2 tab, cùng `expectedTurnNo` | 1 `OK`, 1 `STALE_TURN`; DB có đúng 1 lượt | 🧪 (mock, Web Locks) / ⏳ I (RPC) |
| TC-C-02 | Double-click nút "Khóa lựa chọn" | Chỉ gửi 1 request (nút disable khi `pending`) | 🧪 |
| TC-C-03 | 2 đội trưởng cùng pick một cầu thủ (bằng cách giả lập lượt) | Unique `(session_id, player_id)` chặn | ⏳ I |
| TC-C-04 | 50 client `get_session` đồng thời trong lúc pick | Không ai đọc được trạng thái lỗi (snapshot nhất quán); p95 < 300ms | ⏳ I (k6) |
| TC-C-05 | Admin Reset đúng lúc Captain pick | Hai thao tác chạy tuần tự; thao tác sau nhận `STALE_TURN` hoặc `INVALID_STATE` | ⏳ I |

## 5. Permission

| ID | Kịch bản | Kết quả mong đợi | Trạng thái |
|---|---|---|---|
| TC-P-01 | Token giả gọi `make_pick` | `FORBIDDEN` | 🧪 |
| TC-P-02 | Spectator (không token) gọi mọi RPC ghi | `FORBIDDEN` | ⏳ I |
| TC-P-03 | Captain gọi `flip_coin`, `reset_draft`, `end_draft` | `FORBIDDEN` | ⏳ I |
| TC-P-04 | Captain HOME pick trong lượt AWAY | `NOT_YOUR_TURN` | ✅ U / ⏳ I |
| TC-P-05 | Dùng anon key `select * from draft_sessions` (REST) | 0 dòng hoặc lỗi quyền (RLS deny-all) | ⏳ I |
| TC-P-06 | `get_session` không bao giờ trả `token_hash` | Response JSON không có khóa token nào | ⏳ I |
| TC-P-07 | Token đội trưởng cũ sau khi rotate | Thành Spectator | ⏳ I |
| TC-P-08 | Bundle production không chứa service-role key | `grep` trong `dist/` không thấy | ⏳ (CI) |

## 6. Expiration

| ID | Kịch bản | Kết quả mong đợi | Trạng thái |
|---|---|---|---|
| TC-X-01 | `expires_at` = `created_at` + 48h | Đúng tới từng giây; UPDATE `created_at` bị chặn | ⏳ I |
| TC-X-02 | Reset, hoàn thành, reload | `expires_at` không đổi | ⏳ I |
| TC-X-03 | Gọi RPC lúc `now ≥ expires_at` | `SESSION_EXPIRED` | ⏳ I |
| TC-X-04 | Client đang ở Draft Room khi đồng hồ về 0 | Chuyển ngay sang Screen 06 | 🧪 |
| TC-X-05 | Cron chạy với phiên hết hạn hơn 1 giờ | Dòng bị xóa, cascade hết bảng con; formation custom mồ côi bị xóa | ⏳ I |
| TC-X-06 | Đồng hồ máy client lệch 10 phút | Countdown vẫn đúng theo giờ server | ⏳ E |

## 7. Responsive & UX

| ID | Thiết bị | Kiểm tra | Trạng thái |
|---|---|---|---|
| TC-R-01 | 1440×900 | Draft Room 3 cột; không có scroll ngang | 🧪 |
| TC-R-02 | 390×844 (iPhone 14) | Tab Đội 1/Chọn/Đội 2/Lịch sử; ConfirmBar dính đáy và không bị che | 🧪 |
| TC-R-03 | 360×640 (Android nhỏ) | Thẻ 2 cột không vỡ chữ; header không xuống dòng | ⏳ |
| TC-R-04 | iOS Safari | Safe-area; xuất ảnh mở Share Sheet | ⏳ |
| TC-R-05 | Bàn phím | Tab qua thẻ cầu thủ, Enter để chọn, Esc đóng modal | ⏳ |
| TC-R-06 | `prefers-reduced-motion` | Không có animation xoay/splash kéo dài | ⏳ |

## 7b. Integration — Supabase thật (`src/services/supabase/supabase.integration.test.ts`)

Chạy bằng `npm run test:integration` trên Supabase local. Kết quả 16/12/2026: **9/9 pass**; test ngẫu nhiên TC-I-07 đã chạy lặp 14 lần, đều pass.

| ID | Kịch bản | Bao phủ | Trạng thái |
|---|---|---|---|
| TC-I-01 | anon `select`/`insert` trực tiếp 6 bảng → `42501` | BR-SEC, TC-P-* | ✅ |
| TC-I-02 | Mã Admin đúng/sai/rỗng; `get_roster`, `list_sessions` sai mã → FORBIDDEN | BR-RL-02 | ✅ |
| TC-I-03 | Thiết lập sai bị server từ chối (INVALID_SETUP) | BR-PL, BR-CP | ✅ |
| TC-I-04 | Vai trò theo token; đội trưởng không gọi được RPC Admin; Admin không pick thay; NOT_YOUR_TURN, STALE_TURN, PLAYER_IS_CAPTAIN, POSITION_NOT_PLAYABLE, PLAYER_NOT_FOUND; tung xu 1 lần; đổi link thì token cũ mất quyền | BR-RL, BR-PK, BR-RD-03 | ✅ |
| TC-I-05 | 5 request pick song song cùng lượt → đúng 1 OK, 4 STALE_TURN, DB có 1 lượt | TC-C-01, TC-C-03 | ✅ |
| TC-I-06 | Thủ môn duy nhất bị pick → lượt sau bị chặn; POSITION_MISMATCH; chỉ Admin xử lý được; FREE_POSITION → `FREE_BY_ADMIN` | BR-EX-01 | ✅ |
| TC-I-07 | Trận ngẫu nhiên 21 người: **mỗi lượt server trả về phải khớp 100% domain engine** (bên, vị trí, chính thức/dự bị, quy tắc, SKIP, trạng thái); reset giữ đồng xu và hạn phiên | Toàn bộ BR-PK/SQ/EX, BR-LC-05 | ✅ |
| TC-I-08 | Realtime: subscribe `draft:{id}` → nhận `changed` khi Admin thao tác | BR-TECH | ✅ |
| TC-I-09 | Phiên quá 48h → SESSION_EXPIRED mọi thao tác; không còn hiện ở "/"; `list_sessions` báo EXPIRED; `purge_expired` xóa hẳn | BR-LC-02/03 | ✅ |
| TC-I-10 | TC-I-07 chạy **4 tổ hợp**: theo vị trí / tự do × có / không 50/50. Kiểm tra thêm: server quay đúng người 50/50, chia xen kẽ, vị trí khớp `placeLottery` của engine; không pick được người 50/50; reset xóa kết quả quay, bắt đầu lại thì quay lại. Đã chạy lặp 8 lần (32 trận), đều pass. | BR-PM, BR-FF | ✅ |
| TC-I-11 | Bình luận: người xem / đội trưởng / Admin / token giả → nhãn đúng do server gắn; server tự chuẩn hóa và kiểm tra độ dài; gửi dồn → `RATE_LIMITED`; đội trưởng xóa → FORBIDDEN, Admin xóa được; nhận tín hiệu realtime `comments:{id}` | BR-CM | ✅ |
| TC-I-12 | Nâng cấp DB đang có phiên pick dở (2 migration cũ) lên v0.3: phiên cũ tự thành "theo vị trí", pick tiếp và bình luận bình thường | — | ✅ (thủ công, 17/12) |
| TC-I-13 | v0.4 trọn vòng: ghi kết quả khi đang pick → INVALID_STATE; đội trưởng ghi → FORBIDDEN; giá trị lạ → INVALID_INPUT; 3 trận thắng/hòa/thua, đổi và xóa kết quả; `list_matches` đúng thứ tự; **`get_player_stats` khớp 100% `computePlayerStats` của engine** (tính lại từ toàn bộ trận); khách không có trong bảng; reset bỏ kết quả. Tua giờ quá 48h: trận xong vẫn xem được, token đội trưởng thành người xem, reset / bình luận → SESSION_EXPIRED, đọc bình luận được, Admin vẫn sửa kết quả; `purge_expired` giữ trận xong, xóa hash IP, xóa phiên chưa xong. Admin xóa trận → NOT_FOUND, thống kê tính lại. Chạy lặp 4 lần, đều pass. | BR-MR, BR-HS, BR-ST, BR-LC-07, BR-CM-06 | ✅ |
| TC-I-15 | Link đội trưởng (BR-RL-10): Admin lấy lại đúng token vừa tạo; đội trưởng / mã sai → FORBIDDEN; mã phiên sai → NOT_FOUND; DB không chứa token dạng rõ; đang pick vẫn lấy được; tạo lại link → trả link mới, token cũ thành người xem; phiên không có bản mã hóa → null, tạo lại thì có; quá 48h → null | BR-RL-10 | ✅ |
| TC-I-14 | Nâng cấp DB v0.2 có 1 trận đã xong + 1 phiên pick dở → chạy v0.3 rồi v0.4: trận cũ hiện trong lịch sử (chưa có kết quả), ghi kết quả được, thống kê đúng 4 người; phiên pick dở giữ nguyên; chạy lại v0.4 lần 2 không lỗi | — | ✅ (thủ công, 17/12) |

**E2E UI + Supabase** (script Playwright, mỗi vai một browser context riêng): sai mã Admin không vào được; trang "/" chỉ xem; token giả chỉ xem; đội trưởng pick qua UI, người xem ở context khác thấy lượt pick sau khoảng 0,5–0,7 giây (realtime, không đợi polling); đội sau bị bắt đúng vị trí; Admin kết thúc thì người xem thấy màn kết quả. Không có lỗi console. Phát hiện và sửa: modal xác nhận bị panel lịch sử đè lên, do bị render bên trong panel có `backdrop-filter`; nay render qua portal.

**E2E v0.5** (9 kiểm tra, đều pass, không lỗi console): Admin đăng nhập ở trình duyệt mới (không có link trong localStorage) → mở Quản lý phiên đang pick → sao chép link đội trưởng Xanh đúng token; không còn lịch sử pick khi pick và khi xong; màn kết quả có nút cập nhật kết quả + link; người xem không thấy link; Tạo lại link có hỏi xác nhận.

**E2E v0.4** (21 kiểm tra, đều pass, không lỗi console): "/" khi không có phiên đang diễn ra hiện trận gần nhất + 2 trận trước + bảng % thắng; người xem không thấy nút cập nhật kết quả; Admin chọn "Đỏ thắng" → "/" ở trình duyệt khác hiện băng kết quả và bảng % thắng có thêm người (realtime); bấm trận cũ → `/m/{code}` có kết quả + đội hình, không có lịch sử pick / bình luận; Admin xóa trận trong trang Admin (có hỏi xác nhận); Admin tạo phiên mới → "/" chỉ hiện phiên đó, ẩn lịch sử và % thắng; trận cũ vẫn mở được bằng link `/m/`.

## 8. Cách chạy

```bash
npm test           # Unit test (Vitest) – 38 test
npm run typecheck  # TypeScript strict
npm run db:start && npm run test:integration   # 9 test vào Supabase local (cần Docker)
```

Phase 5 sẽ bổ sung: `@playwright/test` (E2E và responsive), test RPC trên Supabase local (`supabase start` + pgTAP hoặc Vitest gọi RPC), k6 cho TC-C-04.
