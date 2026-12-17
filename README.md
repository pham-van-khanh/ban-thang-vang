# ⚽ Football Draft – Sân 7

Website chia đội bóng đá sân 7 theo hình thức **pick lần lượt** giữa hai đội trưởng, lấy cảm hứng từ Champion Select của Liên Minh Huyền Thoại. Người xem theo dõi realtime qua link và bình luận chỉ cần nhập tên.

**v0.5:** Admin xem lại **link 2 đội trưởng** trong trang Quản lý ở mọi bước, trên mọi thiết bị · sân nhỏ lại, tên cầu thủ to hơn, bỏ lịch sử pick.

**v0.4:** Admin cập nhật **đội thắng / hòa** (không cần tỉ số) · trang chủ hiện **trận gần nhất, các trận trước và % thắng của từng người** (ẩn khi đang chia đội tuần mới) · trận đã xong được giữ tới khi Admin xóa.

**v0.3:** Admin chọn pick **theo vị trí** hoặc **tự do** · danh sách **50/50** được server quay random chia đều khi bắt đầu · **bình luận** trực tiếp.

> **Trạng thái:** đã có prototype (mock data) **và backend Supabase thật** (migrations, RPC, realtime, test tích hợp). **Đưa lên Internet:** xem [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Logic Draft vẫn theo các phương án đề xuất; 13 vấn đề mở trong BUSINESS_RULES §12 chưa được chốt.

## Chạy trên máy local

Yêu cầu: **Node.js 20.19+ hoặc 22.12+** (đã thử với Node 22) và npm.

```bash
npm install
npm run dev          # http://localhost:5173
```

Không cần cấu hình gì thêm: mặc định dùng mock data (`VITE_DATA_SOURCE=mock`).

**Chạy với Supabase local** (cần Docker): `npm run db:start` → `npm run test:integration` (đồng thời đặt mã Admin local `local-admin-key-123456`) → `npm run dev:supabase`.

| Lệnh | Mô tả |
|---|---|
| `npm run dev` | Dev server có hot reload |
| `npm test` | Unit test (Vitest): đặc tả nghiệp vụ của Draft Engine và Setup |
| `npm run typecheck` | Kiểm tra TypeScript |
| `npm run build` | Typecheck và build production vào `dist/` |
| `npm run preview` | Chạy thử bản build |
| `npm run db:start` / `db:reset` / `db:stop` | Supabase local (Docker) |
| `npm run test:integration` | 15 test RPC vào Supabase local (phân quyền, race, hết hạn, realtime, đối chiếu engine, % thắng) |
| `npm run dev:supabase` | UI dùng Supabase local |
| `npm run admin-key` | Sinh mã Admin và câu SQL (chỉ chứa hash) để đặt trên Supabase |

## Dùng thử prototype

| Đường dẫn | Ai dùng | Quyền |
|---|---|---|
| `/` | Mọi người (gửi link này vào nhóm) | **Chỉ xem** phiên mới nhất còn hạn |
| `/s/{mã}#k={token}` | Đội trưởng (Admin gửi riêng) | Pick khi đến lượt |
| `/admin` hoặc `/admin#k={mã Admin}` | Admin | Quản lý danh sách đội, tạo và điều phối phiên |

1. Mở http://localhost:5173/admin. Lần đầu, prototype yêu cầu **đặt mã Admin** (6–64 ký tự: chữ, số, `-`, `_`).
2. Ở **Bảng điều khiển**, mục **Danh sách đội** đã có sẵn 23 thành viên của đội. Có thể thêm, sửa hoặc xóa rồi bấm **Lưu**.
3. Bấm **Tạo phiên Draft**: đặt tên trận, **tick người tham gia** từ danh sách đội (hoặc **Chọn tất cả**), thêm khách nếu cần, chọn sơ đồ và 2 đội trưởng, rồi bấm **Tạo phiên Draft**.
4. Gửi link đội trưởng cho từng người (copy hoặc chia sẻ trong khối **Chia sẻ đường dẫn**), rồi bấm **Mở phòng chờ** → **Tung đồng xu** → **Bắt đầu Draft**.
5. Muốn thử nhiều vai trò trên một máy: bấm nút **DEV** (góc dưới trái; trên mobile là icon ở góc phải) và mở tab cho từng đội trưởng hoặc người xem. **Bot pick đến hết** cho phép xem nhanh màn kết quả; **Hết hạn ngay** để thử màn hết hạn.

> **Lưu ý về mock:** dữ liệu được lưu trong `localStorage` của trình duyệt để giả lập database. Vì vậy các tab chỉ đồng bộ với nhau khi **cùng trình duyệt và cùng origin**; máy khác hoặc cửa sổ ẩn danh không thấy dữ liệu. Muốn xóa các phiên: DEV → **Xóa mọi phiên (mock)** (giữ danh sách đội và mã Admin). Muốn làm lại từ đầu (kể cả mã Admin): xóa key `fd-mock-db:v2` trong DevTools › Application › Local Storage. Ở production, dữ liệu nằm trên Supabase và không có nút DEV.

## Tài liệu

| Tài liệu | Nội dung |
|---|---|
| [BUSINESS_REQUIREMENTS](docs/BUSINESS_REQUIREMENTS.md) | Mục tiêu, phạm vi, yêu cầu chức năng và phi chức năng |
| [BUSINESS_RULES](docs/BUSINESS_RULES.md) | Quy tắc nghiệp vụ có mã; **13 vấn đề mở cần xác nhận** |
| [WORKFLOW](docs/WORKFLOW.md) | User flow, state machine, sequence diagram |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | Kiến trúc, cấu trúc source code, API, realtime, bảo mật, ADR |
| [DATABASE_DESIGN](docs/DATABASE_DESIGN.md) | ERD, schema SQL, constraint, index, RLS, RPC `make_pick`, cron dọn dẹp |
| [UI_UX_DESIGN](docs/UI_UX_DESIGN.md) | Design concept, token, component, 6 màn hình, responsive, a11y |
| [TEST_CASES](docs/TEST_CASES.md) | Ma trận test theo BR, trạng thái tự động hóa |
| [DEVELOPMENT_PLAN](docs/DEVELOPMENT_PLAN.md) | Kế hoạch 6 phase, tiêu chí hoàn thành, rủi ro |
| [DEPLOYMENT](docs/DEPLOYMENT.md) | **Đưa lên Internet**: Supabase + Vercel, đặt mã Admin, vận hành |

## Công nghệ

React 19 · TypeScript · Vite · Tailwind CSS v4 · UI kiểu shadcn/ui · Motion · Lucide · Zustand · React Router · html-to-image · Vitest. Phase 3+: Supabase (PostgreSQL RPC, Realtime, pg_cron) và Vercel.

## Cấu trúc thư mục (rút gọn)

```
src/
  domain/      Nghiệp vụ thuần (draftEngine, setup) + unit test
  services/    Interface DraftService + mock server
  store/       Zustand
  hooks/       Kết nối realtime, khôi phục kết nối, giờ server
  features/    setup · waiting · draft · result · dev
  pages/       Home · NewSession · SessionPage · Expired
  components/  UI primitives, layout
```

Chi tiết: [docs/ARCHITECTURE.md §3](docs/ARCHITECTURE.md#3-cấu-trúc-source-code).
