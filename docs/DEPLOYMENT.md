# Deployment — Football Draft Sân 7

> Mục tiêu: đưa web lên Internet để mọi người mở bằng điện thoại, không cần localhost.
> Chi phí: **0đ** (Supabase Free + Vercel Hobby). Tổng thời gian: khoảng 20–30 phút.

```
Điện thoại / máy tính ──► Vercel (web tĩnh, https://<tên>.vercel.app)
                              │  chỉ chứa Project URL + anon/publishable key (công khai được)
                              ▼
                        Supabase (PostgreSQL + RPC + Realtime)
                              ▲  mọi kiểm tra quyền / lượt / vị trí chạy ở đây
```

## 0. Cần có

| Tài khoản | Dùng để | Ghi chú |
|---|---|---|
| [supabase.com](https://supabase.com) | Database + realtime | Đăng nhập bằng GitHub cho nhanh |
| [github.com](https://github.com) | Lưu source code | Repo **private** cũng được |
| [vercel.com](https://vercel.com) | Host web | Đăng nhập bằng GitHub |

## 1. Tạo project Supabase

1. **New project** → đặt tên (ví dụ `football-draft`), **Region: Southeast Asia (Singapore)**, đặt Database password (lưu lại; web không dùng tới).
2. Chờ khoảng 2 phút để project khởi tạo xong.
3. Vào **Project Settings → API** (hoặc **API Keys**) và ghi lại:
   - **Project URL**: `https://xxxxxxxx.supabase.co`
   - **anon public** key (`eyJ…`) hoặc **publishable** key (`sb_publishable_…`)
   - ⛔ **Không dùng, không gửi cho ai** key `service_role` hoặc `secret` (`sb_secret_…`).

## 2. Tạo database (chọn 1 cách)

### Cách A — Dán SQL (dễ nhất)

Vào **SQL Editor → New query**, rồi chạy **lần lượt** từng file sau. Mỗi file: copy toàn bộ nội dung, dán vào, bấm **Run**.

1. `supabase/migrations/20261216000001_init.sql`: bảng, bảo mật, các hàm RPC.
2. `supabase/migrations/20261216000002_cron_and_roster.sql`: lịch dọn phiên hết hạn, 23 thành viên đội.

Kết quả phải là "Success. No rows returned". Nếu báo lỗi `pg_cron`, vào **Database → Extensions**, bật `pg_cron`, rồi chạy lại file 2.

### Cách B — Supabase CLI

```bash
npx supabase login
npx supabase link --project-ref <mã project trong URL, ví dụ xxxxxxxx>
npx supabase db push
```

### Cập nhật database khi có phiên bản mới

Mỗi file mới trong `supabase/migrations/` phải chạy **một lần**, đúng thứ tự tên file, **trước khi** push code lên Vercel.

| File | Nội dung | Đã chạy trên production? |
|---|---|---|
| `20261216000001_init.sql` | Bảng, bảo mật, RPC | ✅ 16/12 |
| `20261216000002_cron_and_roster.sql` | Cron dọn dẹp, 23 thành viên | ✅ 16/12 |
| `20261217000001_free_mode_fifty_comments.sql` | Pick tự do, 50/50, bình luận (v0.3) | ✅ 17/12 |
| `20261217000002_match_results_history.sql` | Kết quả trận, lịch sử trận, % thắng (v0.4) | ✅ 17/12 |
| `20261217000003_captain_links_recovery.sql` | Admin xem lại link đội trưởng ở mọi thiết bị (v0.5) | ⬜ |

Cách chạy: SQL Editor → New query → dán toàn bộ file → **Run** → phải báo *Success*. Chạy file v0.3 xong mới chạy file v0.4. Cả hai file an toàn với dữ liệu đang có: phiên cũ tự nhận chế độ "theo vị trí" và vẫn pick tiếp được; trận cũ đã chia đội xong xuất hiện trong lịch sử với trạng thái "chưa có kết quả". File v0.4 chạy lại lần nữa cũng không lỗi.

> **Lưu ý v0.4:** từ bản này, trận đã chia đội xong **không bị tự xóa sau 48h** nữa. Muốn dọn thì Admin xóa từng trận trong trang Admin (mục *Lịch sử trận*).

## 3. Đặt mã Admin

```bash
npm run admin-key
```

Lệnh này làm 2 việc:

1. In ra **mã Admin** ngẫu nhiên 32 ký tự. Lưu mã vào trình quản lý mật khẩu hoặc ghi chú riêng.
2. In ra **1 câu SQL** chỉ chứa *hash* của mã. Dán câu đó vào SQL Editor và bấm Run.

- Muốn tự đặt mã thì dùng `npm run admin-key -- <mã-của-bạn>`. Mã gồm chữ, số, `-`, `_`, độ dài 16–64 ký tự.
- **Đổi mã:** chạy lại 2 bước trên. Mã cũ hết hiệu lực ngay lập tức.
- Mã Admin không nằm trong code, không nằm trong biến môi trường Vercel. Database chỉ lưu bản hash, nên kể cả ai đọc được database cũng không lấy ra được mã.

## 4. Kiểm tra Realtime

Vào **Project Settings → Realtime** và đảm bảo **"Allow public access"** đang **bật** (mặc định là bật).

App chỉ phát tín hiệu "có thay đổi" lên kênh realtime, không phát dữ liệu. Nhận được tín hiệu, client gọi RPC để tải lại. Vì vậy kênh công khai không làm lộ token hay dữ liệu nhạy cảm.

## 5. Đưa code lên GitHub

```bash
git init
git add .
git commit -m "Football Draft Sân 7"
# tạo repo trống trên github.com (không tick README), rồi:
git remote add origin https://github.com/<user>/<repo>.git
git branch -M main
git push -u origin main
```

`.gitignore` đã loại `node_modules`, `.env`. Kiểm tra lại trước khi push: **không có file nào chứa key** ngoài `.env.example` (file này để trống giá trị).

## 6. Deploy lên Vercel

1. **Add New → Project** → chọn repo vừa push → Vercel tự nhận ra **Vite**.
2. Mở **Environment Variables** và thêm 3 biến:

   | Name | Value |
   |---|---|
   | `VITE_DATA_SOURCE` | `supabase` |
   | `VITE_SUPABASE_URL` | Project URL ở bước 1 |
   | `VITE_SUPABASE_ANON_KEY` | anon / publishable key ở bước 1 |

3. Bấm **Deploy**. Sau khoảng 1 phút bạn có link `https://<tên>.vercel.app`.
4. Có thể đổi tên miền con trong **Settings → Domains**, ví dụ `draft-san7.vercel.app`.

Từ đây, mỗi lần `git push` lên `main`, Vercel sẽ tự deploy lại.

## 7. Dùng thử trên production

1. Mở `https://<tên>.vercel.app/admin`, nhập mã Admin. Danh sách 23 người phải hiện ra.
2. **Tạo phiên Draft** → chọn người tham gia → chọn 2 đội trưởng → **Mở phòng chờ**.
3. Gửi link:
   - **Link đội trưởng** (`/s/…#k=…`): gửi **riêng** cho từng đội trưởng. Đây là "chìa khóa" để pick; xem BR-OPEN-12.
   - **Link xem** (`https://<tên>.vercel.app/`): gửi lên nhóm chung. Ai mở cũng chỉ xem được.
4. Nếu lỡ gửi nhầm link đội trưởng: vào trang quản lý phiên và bấm **Tạo lại link đội trưởng**. Link cũ mất hiệu lực ngay.

## 8. Lưu ý vận hành

| Tình huống | Cách xử lý |
|---|---|
| Supabase Free **tạm dừng project sau 7 ngày không có truy cập** | Vào dashboard Supabase và bấm **Restore project** (khoảng 1–2 phút). Nên mở web trước giờ đá 1 lần. |
| Phiên quá 48h | Server tự khóa phiên. Dữ liệu bị xóa hẳn sau thêm khoảng 1 giờ (cron chạy hằng giờ). |
| Nghi lộ mã Admin | Chạy lại bước 3 để đổi mã. |
| Cập nhật database sau này | Thêm file migration mới trong `supabase/migrations/`, rồi chạy bằng SQL Editor hoặc `npx supabase db push`. Không sửa các file đã chạy. |

## 9. Kiểm tra bảo mật (đã có test tự động)

| Yêu cầu | Cách đảm bảo | Test |
|---|---|---|
| Không có secret ở frontend | Web chỉ có anon key; mã Admin chỉ ở người dùng, DB lưu hash | — |
| Người xem chỉ đọc | Bảng bật RLS và không có policy nào; anon chỉ được gọi các RPC đã liệt kê | `anon không đọc/ghi trực tiếp được bảng nào` |
| Chống giả mạo đội trưởng | Token 192-bit ngẫu nhiên, lưu hash, kiểm tra trong `make_pick` | `phân quyền: …` |
| Chống double pick / race | `SELECT … FOR UPDATE`, `expectedTurnNo`, unique `(session_id, turn_no)` | `race condition: …` |
| Server là nguồn chuẩn | Toàn bộ luật Draft chạy trong RPC; đối chiếu với domain engine | `đối chiếu với domain engine …` |
| Hết hạn 48h | Trigger đặt `expires_at`; mọi RPC kiểm tra; cron dọn dữ liệu | `hết hạn 48h: …` |

## Phụ lục — Supabase local cho dev

```bash
npm run db:start            # lần đầu tải Docker image vài phút
npm run db:reset            # áp lại migrations từ đầu (xóa dữ liệu local)
npm run test:integration    # 9 test RPC thật (tự đặt mã Admin local: local-admin-key-123456)
npm run dev:supabase        # UI dùng Supabase local (.env.supabase)
npm run db:stop
```
