# UI/UX Design — Football Draft Sân 7

> Phiên bản: 0.1 · Cập nhật: 2026-12-16
> Prototype chạy được: `npm run dev`, mở http://localhost:5173 (hướng dẫn trong [README](../README.md)).

## 1. Concept

**"Champion Select trên sân cỏ"**: bố cục 3 cột kiểu LoL Champion Select; đội hình hiển thị trên sân như EA FC Squad Builder; vạch sân lấy cảm hứng từ tactical board; HUD tối, nhãn chữ in hoa giãn chữ theo phong cách eSports dashboard.

| Cảm hứng | Áp dụng |
|---|---|
| LoL Champion Select | 3 cột (Đội 1 · Pool · Đội 2), banner lượt nổi bật, nút **"Khóa lựa chọn"**, splash "LOCKED IN" khi pick, thẻ cầu thủ cắt góc |
| EA FC Squad Builder | Sân dọc, slot theo sơ đồ, slot trống hiện vị trí còn thiếu, badge "C" cho đội trưởng |
| Tactical board | Sọc cỏ, vạch giữa sân, vòng tròn trung tâm, vòng cấm |
| eSports dashboard | Nền tối, glow theo màu đội, nhãn HUD (`hud-label`), số liệu dạng tabular |

## 2. Design tokens

Định nghĩa trong `src/index.css` (`@theme`).

| Token | Giá trị | Dùng cho |
|---|---|---|
| `bg` / `bg-elev` | `#060a13` / `#0a101d` | Nền trang / input |
| `panel` / `panel-2` | `#0e1626` / `#131d31` | Thẻ, panel |
| `line` / `line-strong` | slate 12% / 24% | Viền |
| `fg` / `muted` | `#e6edf7` / `#8b98ad` | Chữ chính / phụ |
| `gold` | `#f0c75e` | Hành động chính (CTA), lựa chọn đang chọn, "Lượt của bạn", Admin |
| Màu đội | Mặc định `#3b82f6` (Đội 1) / `#ef4444` (Đội 2), Admin đổi được từ 8 màu | Viền, glow, nhãn đội, vòng avatar |
| Màu vị trí | GK amber · DF emerald · MF violet · FW pink | Badge vị trí; **không trùng** màu đội mặc định |
| Font | *Chakra Petch* (tiêu đề/HUD) · *Be Vietnam Pro* (nội dung) | Cả hai hỗ trợ đầy đủ tiếng Việt; có fallback system font |
| Bo góc | `rounded-xl` (12px) cho control, `rounded-2xl` (16px) cho panel, `clip-corner` cho thẻ cầu thủ | |

Màu đội được truyền vào component qua prop `color`. Nền và glow dùng `alpha(color, x)`; chữ trên nền màu đội dùng `readableOn(color)` để luôn đủ tương phản (kể cả màu trắng).

## 3. Component chính

| Component | File | Mô tả |
|---|---|---|
| `Pitch` | `features/draft/Pitch.tsx` | Sân dọc 4 hàng (FW, MF, DF, GK). Slot có người: avatar viền màu đội và nhãn tên ngắn. Slot trống: vòng nét đứt kèm mã vị trí. Cầu thủ mới vào slot có hiệu ứng spring và ping |
| `TeamPanel` | `features/draft/TeamPanel.tsx` | Header đội (tên, đội trưởng, online, nhãn "Pick trước", "Đang chọn"), số liệu chính thức x/7 và dự bị, sân, danh sách dự bị |
| `PlayerCard` | `features/draft/PlayerCard.tsx` | 4 trạng thái: *available* · *selected* (viền vàng, dấu check) · *dimmed* (không đá được vị trí bắt buộc) · *locked* (xám, sọc và ổ khóa màu đội, "ĐÃ KHÓA · DF") |
| `TurnBanner` | `features/draft/TurnBanner.tsx` | "Lượt #n · Cặp p · Pick trước/đối ứng", tên đội đang chọn hoặc **"LƯỢT CỦA BẠN!"**, chip *Vị trí bắt buộc* / *Tự chọn vị trí* / *Admin cho phép* / *Bị chặn*, số cầu thủ còn lại |
| `PlayerPool` | `features/draft/PlayerPool.tsx` | Tab vị trí kèm số lượng còn lại (tab bắt buộc có ổ khóa), tìm kiếm, ẩn cầu thủ đã khóa, lưới thẻ |
| `PickConfirmBar` | `features/draft/PickConfirmBar.tsx` | Thanh dính đáy: cầu thủ đang chọn, chọn vị trí (khi đá được nhiều vị trí), xem trước Đá chính/Dự bị, cảnh báo cầu thủ cuối của vị trí, nút **Khóa lựa chọn** |
| `PickSplash` | `features/draft/PickSplash.tsx` | Overlay 1,6 giây khi có pick mới, hiện cho **mọi người** |
| `CoinFlip` | `features/waiting/CoinFlip.tsx` | Đồng xu 3D hai mặt màu đội. Lúc chờ thì xoay chậm; khi tung thì xoay 8 vòng kèm nảy lên trong 2,6 giây rồi dừng ở mặt đội thắng |
| `Countdown` | `components/layout/Countdown.tsx` | Đồng hồ HH:MM:SS theo giờ server; chuyển đỏ và nhấp nháy khi còn dưới 1 giờ |
| `ShareLinks` | `features/waiting/ShareLinks.tsx` | Link xem `/` để gửi nhóm (sao chép / Web Share), link đội trưởng (che token, chia sẻ riêng), ghi chú Admin dùng `/admin`, nút tạo lại link đội trưởng |
| `RosterPicker` | `features/setup/RosterPicker.tsx` | Tick chọn người tham gia từ danh sách đội |
| `DevPanel` | `features/dev/DevPanel.tsx` | **Chỉ có ở prototype**: đổi vai trò, mở tab theo vai trò, bot pick, tua thời hạn |

## 4. Màn hình

### Screen 01 — Trang xem (`/`) — v0.2
- Mọi người vào `/` đều **chỉ xem**: trang tự hiển thị phiên mới nhất còn hạn (Waiting / Draft / Result) và tự chuyển khi Admin tạo phiên mới (kiểm tra mỗi 15 giây).
- Không có phiên: thẻ "Chưa có phiên Draft nào" và link nhỏ "Bạn là Admin?".

### Screen 01b — Admin (`/admin`) — v0.2
- **Đăng nhập** bằng mã Admin; hoặc mở link có sẵn `/admin#k=…` (mã được xóa khỏi thanh địa chỉ ngay). Prototype: lần đầu sẽ hiện form "Thiết lập mã Admin".
- **Bảng điều khiển**: nút **Tạo phiên Draft**; danh sách phiên còn hạn (trạng thái, mã, số người, thời gian còn lại, nhãn "Đang hiện ở /", nút Xem / Quản lý); **Danh sách đội** (thêm / sửa / xóa / nhập nhanh, nút Lưu–Hủy khi có thay đổi); thẻ **Link Admin có sẵn** (che mã, nút sao chép, cảnh báo không gửi vào nhóm); Đăng xuất.

### Screen 02 — Setup (`/admin/new`, hoặc `/admin/s/{code}` khi phiên ở trạng thái CREATED)
> v0.2: khối 2 là **"Người tham gia trận này"**: tick chọn từ Danh sách đội (tìm kiếm, Chọn tất cả / Bỏ chọn, đếm theo vị trí), bên dưới là danh sách tham gia — chỉnh vị trí riêng cho trận hoặc **Thêm khách** (nhãn "Khách").
4 khối đánh số, kèm một thanh hành động dính đáy:
1. **Thông tin trận**: tên trận.
2. **Cầu thủ & vị trí**: form thêm nhanh (tên, biệt danh, chip vị trí); nút **Nhập nhanh danh sách** (modal có xem trước số cầu thủ nhận diện được và cảnh báo từng dòng); danh sách 2 cột, bật/tắt vị trí trực tiếp trên từng dòng, sửa trong modal (thêm avatar URL), xóa.
3. **Sơ đồ**: 4 preset và Tùy chỉnh (stepper DF/MF/FW, GK cố định 1), sân xem trước.
4. **Đội & đội trưởng**: 2 thẻ, mỗi thẻ có tên, 8 màu (màu đội kia đã chọn bị vô hiệu), dropdown đội trưởng, chip vị trí của đội trưởng (chỉ hiện vị trí người đó đã đăng ký).
- **Validate trực tiếp**: lỗi (đỏ) chặn submit, cảnh báo (vàng) không chặn. Bấm submit khi còn lỗi thì cuộn đến bảng tổng hợp lỗi.
- Ở chế độ chỉnh sửa có thêm banner "Phiên đã tạo", `ShareLinks`, nút **Lưu** và **Lưu & mở phòng chờ**.

### Screen 03 — Waiting Room
- Tiêu đề trận, mã phiên, sơ đồ, số cầu thủ, đồng hồ.
- 3 cột: **Thẻ đội trưởng 1** (avatar lớn, trạng thái "Đã vào phòng" có chấm xanh nhấp nháy) · **Đồng xu** và nút Admin (Tung đồng xu → Bắt đầu Draft; Chỉnh sửa thiết lập) · **Thẻ đội trưởng 2**.
- Danh sách cầu thủ chờ pick nhóm theo vị trí, kèm "cần x/đội" (vị trí thiếu người hiện "Không có ai" màu đỏ).
- Admin thấy thêm `ShareLinks`.

### Screen 04 — Draft Room
**Desktop (≥ 1024px):** `[Đội 1 | Pool + lượt | Đội 2]`, tỉ lệ cột 1 : 1,7 : 1.
- Đội đang có lượt: viền và glow màu đội, nhãn "Đang chọn" nhấp nháy.
- Cột giữa (từ trên xuống): TurnBanner → (thông báo bị chặn) → (đối với đội trưởng không có lượt: "Đang chờ X pick…") → Pool → ConfirmBar (chỉ đội trưởng có lượt) → Điều khiển Admin (Reset / Kết thúc) → Bình luận → Chia sẻ link (chỉ Admin). Không hiện lịch sử pick (bỏ từ v0.5).

**Mobile (< 1024px):** thanh tab dính dưới header: **[Đội 1] [Chọn] [Đội 2] [Lịch sử]**, mặc định mở tab *Chọn*. Tab của đội đang có lượt có chấm màu nhấp nháy. ConfirmBar dính đáy, tính cả safe-area của iPhone.

**Luồng pick của đội trưởng:**
1. Banner báo "LƯỢT CỦA BẠN!" kèm dải shimmer vàng.
2. *Đội pick trước*: chọn tab vị trí (tab hiện số cầu thủ còn lại) hoặc để "Tất cả". *Đội đối ứng*: tab bị khóa sẵn ở vị trí bắt buộc, cầu thủ không phù hợp bị làm mờ và không bấm được.
3. Chạm vào thẻ: thẻ sáng viền vàng, ConfirmBar hiện cầu thủ, vị trí (chọn được nếu người đó đá nhiều vị trí) và kết quả **Đá chính / Dự bị (đã đủ MF)**.
4. Nếu là cầu thủ cuối cùng của vị trí: hiện cảnh báo vàng (BR-PK-09).
5. **Khóa lựa chọn**: nút chuyển sang trạng thái loading và không bấm lại được → splash "LOCKED IN" hiện cho mọi người → avatar bay vào slot trên sân → thẻ trong pool bị khóa → banner chuyển lượt.

### Screen 05 — Result
- Tiêu đề "Draft hoàn thành" cùng lý do kết thúc và thời điểm.
- Nút: **Xuất ảnh** (PNG pixelRatio 2; mobile mở Share Sheet để gửi Zalo/Messenger), **Sao chép danh sách** (text gọn để dán vào nhóm chat), **Link**, **Reset** (Admin).
- Khối cảnh báo "Đội hình chưa hoàn chỉnh" liệt kê từng vị trí thiếu.
- **Vùng chụp ảnh**: tên trận và sơ đồ, hai sân kèm dự bị và tổng số người.
- Cầu thủ chưa được chọn (nếu Admin kết thúc sớm), lịch sử pick.

### Screen 06 — Expired / Not found
Icon, tiêu đề, giải thích quy tắc 48 giờ, CTA **Tạo phiên mới**, link về trang chủ. Không hiển thị bất kỳ dữ liệu nào của phiên cũ.

## 5. Chuyển động

| Sự kiện | Hiệu ứng | Thời lượng |
|---|---|---|
| Tung đồng xu | `rotateY` 8 vòng + nảy `y`, ease-out | 2,6s |
| Pick xác nhận | Splash: dải màu đội quét ngang, tên cầu thủ scale 1.6→1 | 1,6s |
| Cầu thủ vào sân | Spring từ trên xuống, ping màu đội ở pick mới nhất | ~0,5s |
| Khóa thẻ | Icon ổ khóa scale 2→1, thẻ chuyển xám | 0,3s |
| Đội có lượt | Glow viền và nhãn "Đang chọn" nhấp nháy | lặp |
| Lượt của bạn | Shimmer vàng dưới banner | lặp |
| Đổi màn theo trạng thái | Fade | 0,2s |

Tất cả hiệu ứng bị tắt khi người dùng bật `prefers-reduced-motion` (`MotionConfig reducedMotion="user"` và CSS fallback).

## 6. Responsive

| Breakpoint | Bố cục |
|---|---|
| < 640px | 1 cột; Draft Room dùng tab; lưới pool 2 cột; ẩn bớt chữ trong header (logo chỉ còn icon, badge vai trò chỉ còn tên đội) |
| 640–1023px | Lưới pool 3–4 cột; vẫn dùng tab |
| ≥ 1024px | Draft Room 3 cột; lưới pool 3 cột (5 cột khi ≥ 1536px) |

Ảnh chụp kiểm tra (desktop 1440×900 và mobile 390×844) được tạo khi kiểm thử prototype. Xem mục 8.

## 7. Accessibility

- Chữ chính trên nền tối có tỉ lệ tương phản khoảng 15:1; chữ `muted` khoảng 6:1 (đạt AA).
- Không truyền đạt thông tin **chỉ bằng màu**: đội luôn có tên, vị trí luôn có chữ GK/DF/MF/FW, trạng thái khóa có icon ổ khóa và chữ "ĐÃ KHÓA".
- Thẻ cầu thủ là `<button>` có `aria-label` và `aria-pressed`; tab vị trí dùng `role="tab"` và `aria-selected`; modal có `role="dialog"`, `aria-modal` và đóng được bằng Esc; toast dùng `aria-live="polite"`.
- Focus ring vàng (`:focus-visible`).

## 8. Kiểm tra prototype đã thực hiện

Đã chạy tự động bằng Chrome headless (Playwright): đi hết luồng Home → Setup → Waiting (tung đồng xu) → Draft (pick, đối ứng) → Bot pick đến hết → Result → Expired, với 4 tab đồng thời (Admin, 2 đội trưởng trong đó 1 ở viewport mobile, 1 người xem). Kết quả:
- Đồng bộ đúng giữa các tab; không có lỗi console.
- Hai request pick đồng thời từ 2 tab: 1 thành công, 1 nhận `STALE_TURN`.
- Pick sai vị trí / vị trí chưa đăng ký / token giả: bị từ chối với `POSITION_MISMATCH`, `POSITION_NOT_PLAYABLE`, `FORBIDDEN`.
- Lượt bị chặn: thông báo hiện cho mọi người; Admin mở chọn tự do thì đội đối ứng pick được.

## 9. Việc UI còn lại (Phase 4)

- Upload avatar (hiện chỉ có URL).
- Kéo thả thứ tự cầu thủ trong Setup.
- Âm thanh khi lock-in hoặc khi đến lượt (tùy chọn, mặc định tắt).
- Ảnh xuất có mã QR dẫn đến link phiên.
- Lazy-load route để giảm bundle (hiện khoảng 170 KB gzip).
