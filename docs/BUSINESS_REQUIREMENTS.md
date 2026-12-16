# Business Requirements — Football Draft Sân 7

> Phiên bản: 0.1 (Phase 1 – Business Analysis) · Cập nhật: 2026-12-16
> Tài liệu liên quan: [BUSINESS_RULES.md](BUSINESS_RULES.md) · [WORKFLOW.md](WORKFLOW.md) · [UI_UX_DESIGN.md](UI_UX_DESIGN.md)

## 1. Bối cảnh & mục tiêu

Nhóm đá bóng sân 7 thường chia đội thủ công. Cách này tốn thời gian, dễ tranh cãi và hay bị lệch đội. Sản phẩm này là một website để **hai đội trưởng lần lượt pick cầu thủ theo vị trí**, theo cơ chế Draft Pick lấy cảm hứng từ Champion Select của Liên Minh Huyền Thoại. Những người còn lại theo dõi trực tiếp qua link.

| Mục tiêu | Thước đo thành công |
|---|---|
| Chia đội công bằng, minh bạch | Mọi lượt pick được ghi lịch sử và hiển thị realtime cho tất cả mọi người |
| Chọn theo vị trí thi đấu | 100% lượt pick hợp lệ theo vị trí, được kiểm tra ở server |
| Trực quan hóa đội hình | Đội hình hiển thị trên sân bóng theo sơ đồ đã chọn |
| Không cần đăng ký tài khoản | Người xem chỉ cần mở link |
| Dùng tốt trên điện thoại | Toàn bộ luồng thao tác được trên màn hình 360px trở lên |
| Chi phí vận hành thấp | Chạy được trên gói miễn phí của Vercel và Supabase cho quy mô nhóm nhỏ |

**Ngoài phạm vi (v1):** tài khoản người dùng, lưu lịch sử nhiều trận, thống kê cầu thủ, tự động cân bằng đội bằng chỉ số, ghép trận, thanh toán, đa ngôn ngữ (chỉ tiếng Việt).

## 2. Các bên liên quan & vai trò

| Vai trò | Mô tả | Cách truy cập |
|---|---|---|
| Admin (người tổ chức) | Quản lý danh sách đội, tạo và điều phối phiên Draft | Trang `/admin` bằng một mã Admin chung (hoặc link `/admin#k=…`) |
| Captain (đội trưởng) | Pick cầu thủ cho đội mình; trực tiếp ra sân và là 1 trong 7 người | Link đội trưởng chứa token riêng của từng đội |
| Spectator (người xem) | Theo dõi, không thao tác | Trang `/` (luôn chỉ xem) hoặc `/s/{code}` |

## 3. Yêu cầu chức năng

Mức ưu tiên: **M** = Must, **S** = Should, **C** = Could.

### 3.0 Danh sách đội & quyền Admin (v0.2)

| ID | Yêu cầu | Ưu tiên | Prototype |
|---|---|---|---|
| FR-36 | Danh sách đội cố định (23 thành viên seed sẵn), Admin thêm/sửa/xóa | M | ✅ |
| FR-37 | Khi tạo phiên: tick chọn người tham gia từ danh sách đội, thêm khách | M | ✅ |
| FR-38 | Trang `/admin` dùng một mã Admin chung; hỗ trợ link có sẵn `/admin#k=…` | M | ✅ |
| FR-39 | `/` hiển thị phiên mới nhất ở chế độ chỉ xem | M | ✅ |

### 3.1 Quản lý phiên & thiết lập (Admin)

| ID | Yêu cầu | Ưu tiên | Prototype |
|---|---|---|---|
| FR-01 | Tạo phiên Draft với tên trận đấu | M | ✅ |
| FR-02 | Thêm, sửa, xóa cầu thủ (họ tên, biệt danh, avatar, các vị trí) trước khi bắt đầu | M | ✅ |
| FR-03 | Nhập nhanh nhiều cầu thủ bằng cách dán danh sách | M | ✅ |
| FR-04 | Chọn 2 đội trưởng từ danh sách và chọn vị trí thi đấu cho từng người | M | ✅ |
| FR-05 | Chọn sơ đồ (2-3-1, 3-2-1, 2-2-2, 3-1-2, Custom) dùng chung cho hai đội | M | ✅ |
| FR-06 | Đặt tên và màu cho hai đội | M | ✅ |
| FR-07 | Validate thiết lập: lỗi thì chặn tạo phiên, cảnh báo thì không chặn | M | ✅ |
| FR-08 | Nhận và chia sẻ link: người xem, đội trưởng từng đội, Admin | M | ✅ |
| FR-09 | Tạo lại link đội trưởng (thu hồi link cũ) | S | ✅ |
| FR-10 | Mở phòng chờ và quay lại chỉnh sửa khi chưa tung đồng xu | S | ✅ |

### 3.2 Tung đồng xu & điều phối

| ID | Yêu cầu | Ưu tiên | Prototype |
|---|---|---|---|
| FR-11 | Tung đồng xu 50/50 ở server, có hiệu ứng, kết quả bất biến và giống nhau với mọi người | M | ✅ (mock) |
| FR-12 | Bắt đầu Draft | M | ✅ |
| FR-13 | Reset Draft | M | ✅ |
| FR-14 | Kết thúc Draft sớm | M | ✅ |
| FR-15 | Xử lý lượt bị chặn (BR-EX-01) | M | ✅ (phương án đề xuất) |

### 3.3 Draft Pick (Captain)

| ID | Yêu cầu | Ưu tiên | Prototype |
|---|---|---|---|
| FR-16 | Pick theo thứ tự A → B → A… (A thắng tung đồng xu) | M | ✅ |
| FR-17 | A chọn vị trí, B bắt buộc đối ứng đúng vị trí đó | M | ✅ |
| FR-18 | Quy trình: chọn vị trí → danh sách phù hợp → chọn cầu thủ → xác nhận | M | ✅ |
| FR-19 | Tự xếp vào chính thức hoặc dự bị theo slot còn trống | M | ✅ |
| FR-20 | Cảnh báo khi pick cầu thủ cuối cùng của một vị trí | S | ✅ |
| FR-21 | Xem trước kết quả "Đá chính" hay "Dự bị" trước khi xác nhận | S | ✅ |

### 3.4 Theo dõi (mọi vai trò)

| ID | Yêu cầu | Ưu tiên | Prototype |
|---|---|---|---|
| FR-22 | Đồng bộ realtime cho mọi thiết bị | M | ✅ (mock đa tab) |
| FR-23 | Hiển thị đội đang pick, vị trí bắt buộc, số lượt, cầu thủ còn lại và đã khóa, số chính thức và dự bị, lịch sử pick | M | ✅ |
| FR-24 | Đồng hồ đếm ngược thời hạn phiên | M | ✅ |
| FR-25 | Trạng thái online/offline của hai đội trưởng | S | ✅ (mock) |
| FR-26 | Hiệu ứng khi pick ("Locked in"), khóa cầu thủ, làm nổi bật đội đang có lượt | S | ✅ |

### 3.5 Kết quả & chia sẻ

| ID | Yêu cầu | Ưu tiên | Prototype |
|---|---|---|---|
| FR-27 | Màn kết quả: đội hình 2 đội trên sân, đội trưởng, dự bị, tổng số, lịch sử pick | M | ✅ |
| FR-28 | Cảnh báo đội hình chưa hoàn chỉnh | M | ✅ |
| FR-29 | Xuất ảnh PNG đội hình; trên mobile mở Share Sheet (Zalo, Messenger…) | M | ✅ |
| FR-30 | Sao chép danh sách dạng text để dán vào nhóm chat | S | ✅ |
| FR-31 | Liệt kê cầu thủ chưa được chọn khi Admin kết thúc sớm | S | ✅ |

### 3.6 Vòng đời

| ID | Yêu cầu | Ưu tiên | Prototype |
|---|---|---|---|
| FR-32 | Phiên hết hạn đúng 48 giờ sau khi tạo, không gia hạn | M | ✅ (mock) |
| FR-33 | Màn "Phiên đã hết hạn", chặn truy cập dữ liệu cũ, có nút tạo phiên mới | M | ✅ |
| FR-34 | Tự động dọn dẹp dữ liệu hết hạn | M | ✅ (mock) / Phase 3 (pg_cron) |
| FR-35 | Danh sách "Phiên gần đây" trên thiết bị của Admin hoặc đội trưởng | C | ✅ |

## 4. Yêu cầu phi chức năng

| ID | Nhóm | Yêu cầu |
|---|---|---|
| NFR-01 | Hiệu năng | Thay đổi xuất hiện trên các thiết bị khác trong vòng ≤ 1 giây (p95) với mạng 4G |
| NFR-02 | Hiệu năng | Tải trang lần đầu ≤ 3 giây trên 4G (bundle JS gzip ≤ 200 KB, hiện khoảng 170 KB) |
| NFR-03 | Đồng thời | Một phiên hỗ trợ ≥ 50 người xem đồng thời; hệ thống hỗ trợ ≥ 20 phiên chạy song song trên gói miễn phí |
| NFR-04 | Toàn vẹn | Không có double pick hay pick sai lượt trong mọi điều kiện đồng thời (đảm bảo bằng transaction và constraint) |
| NFR-05 | Bảo mật | Không có secret ở frontend. Token được hash. Người xem không có quyền ghi |
| NFR-06 | Khả dụng | Reload hoặc mất mạng không làm mất dữ liệu; kết nối lại thì tự đồng bộ |
| NFR-07 | Responsive | Dùng được trên màn hình 360–1920px; vùng chạm ≥ 40px |
| NFR-08 | Truy cập | Tương phản chữ đạt WCAG AA; điều hướng được bằng bàn phím; tôn trọng `prefers-reduced-motion` |
| NFR-09 | Chi phí | 0đ/tháng ở quy mô nhóm (Vercel Hobby + Supabase Free) |
| NFR-10 | Dữ liệu cá nhân | Chỉ lưu tên, biệt danh và avatar URL; xóa hẳn sau khi phiên hết hạn |

## 5. Ràng buộc & giả định

- Frontend tĩnh (React + Vite) deploy trên Vercel; backend dùng Supabase (Postgres, RPC, Realtime). Không có server riêng.
- Gói miễn phí Supabase sẽ **tạm dừng project** sau một thời gian không hoạt động; cần có cách giữ project hoạt động hoặc chấp nhận khởi động lại (xem ARCHITECTURE.md §8).
- Người dùng truy cập bằng trình duyệt hiện đại (Chrome/Safari/Edge/Firefox ≥ 2023).
- Toàn bộ giao diện bằng tiếng Việt.

## 6. Vấn đề chưa rõ

Danh sách đầy đủ và phương án xử lý: [BUSINESS_RULES.md §12](BUSINESS_RULES.md#12-vấn-đề-mở-cần-xác-nhận). Tóm tắt:

| Mã | Vấn đề | Đề xuất |
|---|---|---|
| BR-OPEN-01 | Đội pick sau không còn cầu thủ đúng vị trí | Quy tắc phòng ngừa "≥ 2 cầu thủ"; Admin xử lý nếu vẫn xảy ra |
| BR-OPEN-02 | Số cầu thủ lẻ | Đội pick trước nhận cầu thủ cuối |
| BR-OPEN-03 | Đội trưởng khác vị trí | Cho phép + cảnh báo |
| BR-OPEN-04 | "A/B" vừa là màu vừa là thứ tự | Tách Đội 1/2 (màu) và A/B (thứ tự) |
| BR-OPEN-05 | Reset có giữ kết quả tung đồng xu không | Giữ |
| BR-OPEN-06 | CREATED và WAITING | Đang thiết lập / chờ bắt đầu |
| BR-OPEN-07 | Admin sửa kết quả | Không |
| BR-OPEN-08 | Đội trưởng mất kết nối lâu | Chờ + tạo lại link; cân nhắc timer hoặc Admin pick thay |
| BR-OPEN-09 | Xem kết quả sau 48 giờ | Không; dùng Xuất ảnh |
| BR-OPEN-10 | Ràng buộc sơ đồ Custom | 1 GK, tổng 7 |
| BR-OPEN-11 | Kết thúc khi đủ 7 người | Không; pick tiếp vào dự bị |
| BR-OPEN-12 | Link đội trưởng bị gửi vào nhóm chung | "Nhận ghế + Admin duyệt" |
| BR-OPEN-13 | Danh sách đội chỉ có 1 GK | Đăng ký thêm vị trí GK cho người bắt gôn được |
