# Business Rules — Football Draft Sân 7

> Phiên bản: 0.5 · Cập nhật: 2026-12-17 (v0.5: Admin xem lại link đội trưởng ở mọi thiết bị — BR-RL-10, bỏ lịch sử pick khỏi giao diện; v0.4: kết quả trận, lịch sử trận, % thắng, giữ trận đã xong — mục 10b, 10c, BR-LC-07; v0.3: chế độ pick không theo vị trí, danh sách 50/50, bình luận — mục 8b, 8c, 11b; v0.2: Danh sách đội, mã Admin chung, `/` chỉ xem)
>
> Mỗi quy tắc có mã định danh (`BR-xx-nn`) để truy vết sang code, test và tài liệu khác.
> Cột **Nguồn** cho biết quy tắc đến từ đâu:
> - **Spec** — có trong yêu cầu gốc (đã xác nhận, không tự ý thay đổi).
> - **Giả định** — yêu cầu chưa nói rõ; đây là cách hiểu hợp lý nhất, **cần xác nhận**.
> - **Đề xuất** — phương án xử lý cho điểm còn mâu thuẫn/chưa rõ; prototype đã dựng nhưng **chưa phải nghiệp vụ chính thức**.
>
> Các vấn đề cần quyết định (13 mục) được gom ở mục [12. Vấn đề mở](#12-vấn-đề-mở-cần-xác-nhận).

## 1. Thuật ngữ

| Thuật ngữ | Ý nghĩa |
|---|---|
| Phiên (Session) | Một lần chia đội, có mã phiên (`code`) và thời hạn 48 giờ. Phiên đã chia đội xong gọi là **trận**, được giữ làm lịch sử (BR-LC-07). |
| Đội 1 / Đội 2 (`HOME` / `AWAY`) | Hai đội được Admin cấu hình ở bước Setup (tên, màu, đội trưởng). |
| Đội A / Đội B | **Thứ tự pick**: A = đội thắng tung đồng xu (pick trước), B = đội còn lại. A có thể là Đội 1 hoặc Đội 2. |
| Lượt (Turn) | Một lần pick của một đội. Đánh số `turnNo` = 1, 2, 3… |
| Cặp lượt (Pair) | Lượt lẻ (A) + lượt chẵn kế tiếp (B). `pairNo = ceil(turnNo / 2)`. |
| Vị trí bắt buộc | Vị trí mà B phải pick trong lượt đối ứng, bằng vị trí A vừa pick trong cặp đó. |
| Slot | Một chỗ trong sơ đồ đội hình chính thức (ví dụ 2-3-1 có 2 slot DF). |
| Chính thức / Dự bị | `STARTER` / `SUB`. |
| Khóa (Locked) | Cầu thủ đã được pick hoặc là đội trưởng, không thể pick nữa. |

## 2. Vai trò & phân quyền (BR-RL)

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-RL-01 | Có 3 vai trò: Admin, Captain (mỗi đội 1), Spectator. | Spec |
| BR-RL-02 | Quyền xác định theo đường dẫn: **`/`** luôn là chế độ **chỉ xem** (kể cả với Admin), nội dung theo BR-HS-01; **`/m/{code}`** xem chi tiết một trận đã qua; **`/s/{code}`** để xem, kèm `#k={token đội trưởng}` thì được pick; **`/admin`** yêu cầu **mã Admin**. Token sai thì là người xem. | Spec (v0.2), sửa đổi v0.4 |
| BR-RL-03 | Spectator chỉ đọc dữ liệu phiên: xem đội hình, dự bị, lịch sử pick, đồng hồ. **Ngoại lệ duy nhất (v0.3): được gửi bình luận** (BR-CM). Không thao tác nào khác. | Spec, sửa đổi 17/12/2026 |
| BR-RL-04 | Captain chỉ có một thao tác là pick, và chỉ khi đến lượt đội mình. Không sửa hay hủy được pick đã xác nhận. | Spec |
| BR-RL-05 | Admin quản lý danh sách đội; tạo phiên, sửa thiết lập, tung đồng xu, bắt đầu, reset, kết thúc phiên, xử lý ngoại lệ, chia sẻ link, **cập nhật kết quả trận và xóa trận** (v0.4). Admin **không pick thay** đội trưởng (xem BR-OPEN-08). | Spec / Giả định |
| BR-RL-06 | Token đội trưởng có thể được Admin **tạo lại** (link cũ mất hiệu lực ngay), dùng khi link bị lộ hoặc thất lạc. | Đề xuất |
| BR-RL-07 | Một người có thể vừa là Admin vừa là đội trưởng. Khi đó người này dùng trang `/admin` để điều phối và link đội trưởng để pick. | Giả định |
| BR-RL-08 | **Một mã Admin chung cho cả CLB** (không có link Admin riêng cho từng phiên). Vào bằng cách nhập mã tại `/admin` hoặc dùng link có sẵn `/admin#k={mã}`. Thiết bị đã đăng nhập sẽ nhớ mã cho đến khi đăng xuất. | Spec (v0.2) |
| BR-RL-09 | Link đội trưởng được Admin **gửi riêng** cho 2 đội trưởng. Trường hợp gửi vào nhóm chung → xem **BR-OPEN-12**. | Spec (v0.2) |
| BR-RL-10 | **(v0.5)** Trong trang Quản lý phiên, Admin **xem lại được link 2 đội trưởng** ở mọi bước (phòng chờ, đang pick, đã xong) và trên **mọi thiết bị** đăng nhập bằng mã Admin. Server lưu token dạng hash để xác thực, kèm một bản **mã hóa bằng mã Admin** để Admin lấy lại. Phiên tạo trước v0.5 hoặc tạo trước khi đổi mã Admin thì không lấy lại được, phải **Tạo lại link** (có hỏi xác nhận vì link cũ mất hiệu lực ngay). Quá 48 giờ thì không hiện link nữa (BR-LC-07). | Spec (v0.5) |

## 2b. Danh sách đội (BR-RO)

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-RO-01 | CLB có **một danh sách đội** (roster) cố định do Admin quản lý: thêm, sửa, xóa thành viên (họ tên, biệt danh, avatar, vị trí). Đã seed sẵn 23 thành viên. | Spec (v0.2) |
| BR-RO-02 | Danh sách đội **không phải** danh sách tham gia. Mỗi phiên, Admin tick chọn người tham gia từ danh sách đội. | Spec (v0.2) |
| BR-RO-03 | Thông tin thành viên được **sao chép** vào phiên khi tạo. Sửa vị trí của một người trong phiên (ví dụ hôm nay đá GK) **không** thay đổi danh sách đội, và ngược lại. | Giả định |
| BR-RO-04 | Admin có thể thêm **khách** (không có trong danh sách đội) cho riêng một phiên. Khách được gắn nhãn "Khách" và không tự động thêm vào danh sách đội. | Giả định |
| BR-RO-05 | Trang `/` hiển thị phiên **mới nhất còn hạn**. Nếu không có phiên nào thì hiện "Chưa có phiên Draft nào". | Giả định |

## 3. Cầu thủ (BR-PL)

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-PL-01 | Cầu thủ có: ID, họ tên (bắt buộc), biệt danh (tùy chọn), avatar (tùy chọn) và danh sách vị trí (≥ 1, thuộc GK/DF/MF/FW). | Spec |
| BR-PL-02 | Một cầu thủ có thể đăng ký nhiều vị trí. | Spec |
| BR-PL-03 | Chỉ thêm, sửa, xóa cầu thủ khi phiên chưa bắt đầu (trạng thái `CREATED`, xem BR-LC-04). | Spec |
| BR-PL-04 | Khi đã được pick (ở bất kỳ vị trí nào), cầu thủ bị **khóa hoàn toàn**: không đội nào pick lại được ở vị trí khác. | Spec |
| BR-PL-05 | Một cầu thủ chỉ thuộc tối đa một đội trong một phiên. Ràng buộc này được đảm bảo ở tầng database. | Spec |
| BR-PL-06 | Được phép trùng họ tên nhưng hệ thống sẽ cảnh báo (nên thêm biệt danh). | Giả định |
| BR-PL-07 | Nhập nhanh: mỗi dòng một cầu thủ `Họ tên (biệt danh) \| vị trí,…`. Chấp nhận viết tắt tiếng Việt TM/HV/TV/TĐ. | Spec (định dạng là Giả định) |

## 4. Đội trưởng (BR-CP)

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-CP-01 | Mỗi đội có đúng 1 đội trưởng, chọn từ danh sách cầu thủ. Hai đội không dùng chung một đội trưởng. | Spec |
| BR-CP-02 | Admin chọn vị trí thi đấu cho đội trưởng. Vị trí này **phải nằm trong các vị trí đội trưởng đã đăng ký**. | Spec / Giả định |
| BR-CP-03 | Đội trưởng tự động vào đội hình chính thức, chiếm 1 slot ở vị trí của mình và được tính là 1 trong 7 người. | Spec |
| BR-CP-04 | Đội trưởng không xuất hiện trong danh sách có thể pick. | Spec |
| BR-CP-05 | Sơ đồ phải có ít nhất 1 slot ở vị trí của đội trưởng. | Giả định |

## 5. Sơ đồ đội hình (BR-FM)

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-FM-01 | Mỗi đội có 7 cầu thủ chính thức, đã bao gồm đội trưởng. | Spec |
| BR-FM-02 | Sơ đồ có sẵn: 2-3-1 (mặc định), 3-2-1, 2-2-2, 3-1-2, và Custom. Hai đội dùng chung một sơ đồ. | Spec |
| BR-FM-03 | Custom: tổng số slot đúng bằng 7, **đúng 1 GK**, các vị trí khác ≥ 0. | Giả định |
| BR-FM-04 | Chỉ đổi được sơ đồ khi phiên ở trạng thái `CREATED`. | Giả định |

## 6. Đội hình chính thức & dự bị (BR-SQ)

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-SQ-01 | Mỗi đội có danh sách dự bị, không giới hạn số lượng. | Spec |
| BR-SQ-02 | Khi pick cầu thủ ở vị trí P: nếu số cầu thủ chính thức ở P của đội (tính cả đội trưởng) **nhỏ hơn** số slot P thì cầu thủ vào đội hình chính thức. | Spec |
| BR-SQ-03 | Nếu slot P đã đủ, cầu thủ **tự động vào dự bị** và giữ vị trí P đã được pick. | Spec |
| BR-SQ-04 | Không tự động chuyển cầu thủ từ dự bị lên chính thức hay đổi vị trí sau khi pick. | Giả định |

## 7. Tung đồng xu (BR-RD)

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-RD-01 | Chỉ Admin tung đồng xu, khi phiên ở trạng thái `WAITING`. | Spec / Giả định |
| BR-RD-02 | Kết quả được **sinh ở server** (random mật mã, 50/50) và lưu vào database. | Spec |
| BR-RD-03 | Mỗi phiên chỉ tung **một lần**. Kết quả bất biến, không đổi khi reload, và mọi người xem đều thấy cùng một kết quả. | Spec |
| BR-RD-04 | Hiệu ứng đồng xu chỉ là trình diễn. Client chỉ chạy animation nếu lần tung vừa xảy ra (< 15 giây) và tab đó chưa xem; các trường hợp khác hiện kết quả tĩnh. | Đề xuất |
| BR-RD-05 | Phải tung đồng xu trước khi bắt đầu Draft. | Giả định |

## 8. Pick (BR-PK)

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-PK-01 | Thứ tự cố định A → B → A → B…: lượt lẻ thuộc A, lượt chẵn thuộc B. | Spec |
| BR-PK-02 | Ở lượt lẻ, A **tự chọn vị trí**, có thể chọn lại vị trí của cặp trước. | Spec |
| BR-PK-03 | Ở lượt chẵn, B **bắt buộc** pick một cầu thủ có đăng ký đúng vị trí A vừa chọn trong cặp đó. | Spec |
| BR-PK-04 | Cầu thủ được pick phải có đăng ký vị trí được chọn. | Spec |
| BR-PK-05 | Không pick được cầu thủ đã khóa hoặc đội trưởng. | Spec |
| BR-PK-06 | Mỗi request pick phải kèm `expectedTurnNo`, tức lượt mà client đang thấy. Nếu lệch với lượt hiện tại trên server thì server từ chối với lỗi `STALE_TURN`. Cơ chế này chống double-submit và race condition. | Đề xuất (kỹ thuật) |
| BR-PK-07 | Server kiểm tra lại toàn bộ điều kiện theo thứ tự: phiên còn hạn → đúng quyền → trạng thái `DRAFTING` → `expectedTurnNo` → đúng lượt → cầu thủ tồn tại / không phải đội trưởng / chưa bị khóa → cầu thủ đá được vị trí → đúng vị trí bắt buộc. | Spec |
| BR-PK-08 | Sau khi pick: khóa cầu thủ → xếp vào chính thức hoặc dự bị → ghi lịch sử → chuyển lượt → tăng `version` → phát tín hiệu realtime. Tất cả nằm trong **một transaction**. | Spec |
| BR-PK-09 | Khi A chọn cầu thủ **cuối cùng** đá được vị trí P (B sẽ không còn ai để đối ứng), giao diện **cảnh báo** A trước khi xác nhận. Cảnh báo không chặn thao tác. | Đề xuất |

## 8b. Chế độ pick (BR-PM) — xác nhận 17/12/2026

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-PM-01 | Khi thiết lập phiên, Admin chọn **Pick theo vị trí** (mặc định, đúng BR-PK-02/03) hoặc **Pick tự do**. Chỉ đổi được khi phiên còn ở bước thiết lập. | Spec (v0.3) |
| BR-PM-02 | Ở chế độ **tự do**: bỏ quy tắc đối ứng vị trí (BR-PK-03). Thứ tự lượt A → B → A… giữ nguyên. Đội trưởng vẫn chọn vị trí cho người được pick (người đó phải đăng ký vị trí đó, BR-PK-04) để xếp sơ đồ; vị trí đủ slot thì vào dự bị (BR-SQ-03). Vì không có vị trí bắt buộc nên **không bao giờ có lượt bị chặn** (BR-EX-01 không áp dụng). Lượt pick ghi quy tắc `FREE`. | Spec (v0.3) |

## 8c. Danh sách 50/50 (BR-FF) — xác nhận 17/12/2026

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-FF-01 | Khi thiết lập, Admin đánh dấu người tham gia nào thuộc **50/50**. Người 50/50 **không có trong danh sách pick** và không pick được. **Đội trưởng không thể là 50/50.** | Spec (v0.3) |
| BR-FF-02 | Quay **ngay khi Admin bấm bắt đầu pick**, trước lượt 1, bằng random phía server: xáo trộn danh sách rồi chia xen kẽ cho hai đội, đội nhận người đầu tiên cũng random ⇒ **chia đều**, chênh tối đa 1 người; số lẻ thì người dư về đội nào là ngẫu nhiên. | Spec (v0.3) |
| BR-FF-03 | Vị trí của người 50/50 (xếp theo thứ tự quay): vị trí đầu tiên theo thứ tự GK → DF → MF → FW mà người đó đăng ký và đội còn slot chính thức; không còn slot phù hợp → dự bị ở vị trí đầu tiên họ đăng ký. Người 50/50 chiếm slot **trước** các lượt pick. | Đề xuất |
| BR-FF-04 | Kết quả quay hiển thị công khai (đội hình, lịch sử, nhãn "50/50") và **không đổi** trong suốt lượt pick. | Spec (v0.3) |
| BR-FF-05 | **Reset** xóa cả kết quả quay; bắt đầu lại sẽ quay lại (giữ kết quả tung đồng xu, BR-LC-05). | Đề xuất |

## 9. Ngoại lệ (BR-EX)

| Mã | Tình huống | Xử lý trong prototype | Nguồn |
|---|---|---|---|
| BR-EX-01 | B không còn cầu thủ nào đá được vị trí bắt buộc, trong khi vẫn còn cầu thủ khác. | Lượt chuyển sang trạng thái **bị chặn** (`blocked`). Hệ thống **không tự bỏ qua quy tắc**. Admin chọn một trong hai: (a) cho B chọn tự do vị trí ở lượt này, (b) cho B bỏ lượt. Mọi người đều thấy thông báo. → **BR-OPEN-01** | Spec (không tự động) + Đề xuất (cách Admin xử lý) |
| BR-EX-02 | Số cầu thủ để pick là số lẻ. | Theo BR-PK-01, cầu thủ cuối cùng thuộc về A, nên A hơn B 1 người. Setup có cảnh báo trước. → **BR-OPEN-02** | Giả định |
| BR-EX-03 | Hai đội trưởng đá hai vị trí khác nhau. | Được phép, Setup có cảnh báo. Do quy tắc đối ứng, đội có đội trưởng ở vị trí P sẽ phải đưa người vào dự bị ở P sớm hơn đội kia. → **BR-OPEN-03** | Giả định |
| BR-EX-04 | Đội có đủ hoặc thừa người nhưng thiếu vị trí trong sơ đồ (ví dụ không có GK chính thức). | Màn hình kết quả hiện **cảnh báo đội hình chưa hoàn chỉnh**, liệt kê từng vị trí thiếu. Không tự động điều chỉnh. → **BR-OPEN-07** | Spec |
| BR-EX-05 | Đội trưởng mất kết nối. | Trạng thái online/offline hiển thị cho mọi người. Lượt **chờ vô thời hạn** (không có timer theo lượt). Khi đội trưởng vào lại link, trạng thái được khôi phục đầy đủ. → **BR-OPEN-08** | Giả định |
| BR-EX-06 | Đội trưởng reload hoặc đóng trình duyệt. | Dữ liệu nằm ở server. Mở lại link thì thấy đúng trạng thái hiện tại. Lựa chọn chưa xác nhận sẽ mất, đây là hành vi mong muốn. | Spec |
| BR-EX-07 | Gửi nhiều request pick đồng thời (double click, nhiều tab, mạng chập chờn). | Server khóa dòng phiên (`SELECT … FOR UPDATE`) + `expectedTurnNo` + unique constraint. Chỉ request đầu tiên thành công, các request sau nhận `STALE_TURN`. Client tự tải lại dữ liệu. | Spec |
| BR-EX-08 | Phiên hết hạn giữa chừng. | Server từ chối mọi thao tác (`SESSION_EXPIRED`). Client chuyển sang màn "Phiên đã hết hạn" ngay khi đồng hồ về 0. Không gia hạn. | Spec |
| BR-EX-09 | Token sai hoặc đã bị thu hồi. | Người dùng được coi là Spectator. Hệ thống không tiết lộ token có tồn tại hay không. | Đề xuất |

## 10. Kết thúc & vòng đời (BR-END, BR-LC)

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-END-01 | Draft **tự động hoàn thành** khi không còn cầu thủ nào để pick (`completedReason = ALL_PICKED`). | Spec |
| BR-END-02 | Admin có thể kết thúc sớm (`ADMIN_ENDED`). Cầu thủ chưa được pick được liệt kê "Chưa được chọn". | Spec |
| BR-END-03 | Màn hình kết quả gồm: đội hình chính thức 2 đội, đội trưởng, dự bị, lịch sử pick, tổng số cầu thủ mỗi đội, cảnh báo đội hình thiếu, nút xuất ảnh và chia sẻ. | Spec |
| BR-LC-01 | Trạng thái: `CREATED` → `WAITING` → `DRAFTING` → `COMPLETED`. `EXPIRED` là trạng thái **suy ra** khi `now ≥ expires_at` (xem WORKFLOW.md §2). | Spec / Giả định |
| BR-LC-02 | `expires_at = created_at + 48 giờ`, cố định và không gia hạn vì bất kỳ lý do gì (reload, hoàn thành, reset). | Spec |
| BR-LC-03 | Đồng hồ đếm ngược dùng **giờ server** (client bù lệch giờ khi nhận dữ liệu). Kiểm tra hết hạn luôn thực hiện ở server. | Spec |
| BR-LC-04 | `CREATED`: Admin sửa thiết lập. `WAITING`: thiết lập bị khóa, chờ tung đồng xu. Admin được quay lại `CREATED` **chỉ khi chưa tung đồng xu**. | Giả định / Đề xuất |
| BR-LC-05 | Reset (từ `DRAFTING` hoặc `COMPLETED`): xóa toàn bộ lượt pick và về `WAITING`, **giữ kết quả tung đồng xu**, không gia hạn phiên. → **BR-OPEN-05** | Đề xuất |
| BR-LC-06 | Phiên **chưa chia đội xong** mà hết hạn: link không còn truy cập được dữ liệu; hết hạn quá 1 giờ thì bị **xóa vật lý** bởi job dọn dẹp. | Spec, sửa đổi 17/12/2026 (BR-LC-07) |
| BR-LC-07 | **(v0.4, sửa đổi BR-LC-06 theo yêu cầu 17/12/2026)** Phiên **đã chia đội xong** (`COMPLETED`) được **giữ nguyên toàn bộ** (đội hình, lượt pick, kết quả 50/50, bình luận) làm lịch sử, **không hết hạn, không bị dọn**, cho tới khi Admin xóa (BR-HS-04). Sau 48 giờ: link đội trưởng hết tác dụng (thành người xem), không reset / bình luận thêm được nữa; Admin vẫn cập nhật được kết quả trận. | Spec (v0.4) |

## 10b. Kết quả trận (BR-MR) — xác nhận 17/12/2026

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-MR-01 | Sau khi đá, Admin cập nhật **đội nào thắng** hoặc **hòa**. **Không ghi tỉ số.** | Spec (v0.4) |
| BR-MR-02 | Chỉ cập nhật được khi phiên đã chia đội xong (`COMPLETED`). Sai thì `INVALID_STATE`. | Giả định |
| BR-MR-03 | Admin **đổi** hoặc **xóa** kết quả bất cứ lúc nào, kể cả sau 48 giờ. Trận chưa có kết quả thì không tính vào thống kê. | Đề xuất |
| BR-MR-04 | **Reset** một trận đã có kết quả thì kết quả bị xóa theo, vì đội hình thay đổi. | Đề xuất |

## 10c. Lịch sử trận & hiệu suất chiến thắng (BR-HS, BR-ST) — xác nhận 17/12/2026

> Bối cảnh: CLB đá mỗi **tối thứ 4** hằng tuần. Mỗi tuần Admin tạo một phiên chia đội mới.

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-HS-01 | Trang **`/`**: nếu có phiên **đang diễn ra** (`CREATED` / `WAITING` / `DRAFTING`, còn hạn) thì **chỉ hiện phiên đó** (mới nhất), **không** hiện lịch sử. Nếu không có, trang hiện **trận đã xong gần nhất** (giống màn kết quả hiện tại), bên dưới là **các trận trước** và **bảng % thắng**. | Spec (v0.4) |
| BR-HS-02 | Danh sách các trận trước: mới nhất ở trên, mỗi dòng có ngày, tên trận, hai đội và kết quả. Bấm vào để xem **chi tiết** (`/m/{code}`). | Spec (v0.4) |
| BR-HS-03 | Trang chi tiết trận chỉ có **kết quả và đội hình hai đội** (chính thức + dự bị). **Không** có lịch sử pick, không có bình luận. | Spec (v0.4) |
| BR-HS-04 | Admin **xóa** được từng trận / phiên (trong trang Admin, có hỏi xác nhận). Dữ liệu bị xóa hẳn: đội hình, lượt pick, bình luận. Thống kê tự tính lại. | Spec (v0.4) |
| BR-ST-01 | **% thắng = số trận thắng ÷ số trận đã đá.** Trận hòa tính là đã đá nhưng không tính là thắng. Ví dụ: 10 trận, 6 thắng, 1 hòa, 3 thua → 60%. | Spec (v0.4) |
| BR-ST-02 | "Đã đá" là có tên trong một đội của trận **đã có kết quả**: đội trưởng, được pick (cả dự bị) hoặc vào đội nhờ 50/50. Người không được chọn thì không tính. | Giả định |
| BR-ST-03 | Chỉ tính **thành viên trong danh sách đội** (theo ID thành viên, đổi tên vẫn giữ thống kê). **Khách mời** vẫn hiện trong chi tiết trận nhưng không có trong bảng %. Thành viên bị xóa khỏi danh sách đội thì không còn trong bảng. | Spec (v0.4) |
| BR-ST-04 | Bảng xếp theo % thắng giảm dần; bằng nhau thì người đá nhiều hơn đứng trước, rồi theo tên. | Đề xuất |

## 11. Bảo mật & kỹ thuật (BR-SEC, BR-TECH)

| Mã | Quy tắc |
|---|---|
| BR-SEC-01 | Frontend chỉ dùng Supabase **anon key**. Không đưa service-role key hay bất kỳ secret nào vào bundle. |
| BR-SEC-02 | Client không đọc hay ghi trực tiếp vào bảng nào. Mọi thao tác đều đi qua RPC `SECURITY DEFINER`; RLS bật cho mọi bảng và không có policy cho `anon`. |
| BR-SEC-03 | Token chỉ lưu dạng **SHA-256 hash** trong DB. Token nằm trong URL fragment (`#k=`), nên không bị gửi lên server hay CDN log và không lọt qua `Referer`. |
| BR-SEC-04 | Mã phiên 10 ký tự ngẫu nhiên (khoảng 50 bit), token 192 bit. Không đoán được. |
| BR-TECH-01 | Server là nguồn sự thật duy nhất. Client không optimistic-update cho thao tác pick. |
| BR-TECH-02 | **Không** dùng LocalStorage làm nơi lưu dữ liệu Draft chính. LocalStorage chỉ cache *credential* (mã Admin, link đội trưởng). *(Riêng prototype Phase 1, mock server dùng LocalStorage để giả lập database. Phần này bị loại bỏ ở Phase 4.)* |
| BR-TECH-03 | Khôi phục khi mất kết nối: tải lại snapshot khi tab hiện lại, khi có mạng trở lại, và polling dự phòng mỗi 15 giây. |

---

## 11b. Bình luận (BR-CM) — xác nhận 17/12/2026

| Mã | Quy tắc | Nguồn |
|---|---|---|
| BR-CM-01 | Trong phiên (phòng chờ, lúc pick, màn kết quả), **ai mở link cũng bình luận được**, kể cả người xem; hiển thị realtime cho mọi người. | Spec (v0.3) |
| BR-CM-02 | Chỉ cần **nhập tên** (1–30 ký tự), không đăng nhập. Nội dung 1–300 ký tự. Trình duyệt nhớ tên cho lần sau. | Spec (v0.3) |
| BR-CM-03 | Nhãn **Admin** / **Đội trưởng {đội}** do server gắn dựa trên mã/token lúc gửi — người xem không giả được nhãn này. Tên tự nhập thì không được xác minh. | Đề xuất |
| BR-CM-04 | Chống spam: cùng một người (IP + tên) gửi cách nhau ≥ 2 giây và ≤ 15 bình luận/phút; mỗi IP ≤ 40 bình luận/phút; mỗi phiên tối đa 1.000 bình luận. Vượt giới hạn → lỗi `RATE_LIMITED`. | Đề xuất |
| BR-CM-05 | Chỉ **Admin xóa** được bình luận. Bình luận bị xóa cùng phiên khi phiên bị dọn (BR-LC-06) hoặc khi Admin xóa trận (BR-HS-04). | Đề xuất |
| BR-CM-06 | **(v0.4)** Bình luận chỉ gửi được trong 48 giờ đầu của phiên. Trận đã xong vẫn **đọc** được bình luận sau đó. Khi hết 48 giờ, server bỏ dữ liệu chống spam (hash IP) của các bình luận đó. | Đề xuất |

## 12. Vấn đề mở cần xác nhận

> Prototype đã dựng theo **phương án đề xuất** (in đậm) để có thể thử nghiệm. Các phương án này **chưa phải nghiệp vụ chính thức**. Cần xác nhận trước khi triển khai backend thật (Phase 3).

### BR-OPEN-01 — Đội pick sau không còn cầu thủ đúng vị trí bắt buộc
**Nguyên nhân:** A có thể chọn vị trí P khi chỉ còn 1 cầu thủ đá được P. Spec yêu cầu không tự bỏ qua quy tắc đối ứng.

| Phương án | Ưu | Nhược |
|---|---|---|
| A. Admin cho B chọn tự do vị trí ở lượt đó *(đã dựng)* | Linh hoạt, không mất lượt | Cần Admin can thiệp; Draft bị dừng chờ Admin |
| B. Admin cho B bỏ lượt *(đã dựng)* | Đơn giản | B bị thiệt 1 người |
| **C. Phòng ngừa: A chỉ được chọn vị trí P khi còn ≥ 2 cầu thủ đá được P** (trừ khi chỉ còn đúng 1 cầu thủ cuối cùng) | Không bao giờ bị chặn, không cần Admin, công bằng | Giới hạn quyền chọn của A, tức là thay đổi BR-PK-02 |
| D. Tự động kết thúc Draft | — | Mất cầu thủ chưa chia |

**Đề xuất:** dùng **C** làm quy tắc chính và giữ **A** làm phương án dự phòng cho Admin. Khi chưa có xác nhận, prototype giữ BR-PK-02 nguyên vẹn, chỉ cảnh báo (BR-PK-09) và cung cấp A/B.

### BR-OPEN-02 — Số cầu thủ lẻ
Theo thứ tự cố định, A nhận cầu thủ cuối cùng. **Đề xuất:** chấp nhận như vậy, Setup cảnh báo trước. Phương án khác: cho B quyền chọn cầu thủ cuối, hoặc để Admin quyết định.

### BR-OPEN-03 — Hai đội trưởng khác vị trí
Ví dụ đội trưởng A đá GK, đội trưởng B đá MF. Khi A chọn GK, cầu thủ GK của A vào dự bị (slot GK đã có đội trưởng), còn B phải đối ứng GK và vào chính thức. Đội hình hai đội sẽ lệch theo kiểu này. **Đề xuất:** cho phép, có cảnh báo ở Setup. Phương án khác: bắt buộc hai đội trưởng cùng vị trí.

### BR-OPEN-04 — Nhầm lẫn "Đội A/B" giữa màu đội và thứ tự pick
Spec dùng "A" cho đội thắng random (thứ tự pick), nhưng lại quy định "Đội A màu xanh, Đội B màu đỏ" và cho Admin tự đặt màu. **Đề xuất:** tách hai khái niệm:
- *Đội 1/Đội 2* là cấu hình ở Setup, màu mặc định xanh/đỏ, Admin đổi được nhưng hai màu phải khác nhau.
- *A/B* là thứ tự pick, xác định bằng tung đồng xu, hiển thị bằng nhãn "Pick trước".

### BR-OPEN-05 — Ý nghĩa của Reset
**Đề xuất:** xóa toàn bộ pick, về `WAITING`, **giữ kết quả tung đồng xu** để tránh dùng Reset như cách "tung lại". Phương án khác: Reset xóa luôn kết quả tung đồng xu.

### BR-OPEN-06 — CREATED và WAITING khác nhau thế nào
Spec liệt kê cả hai trạng thái nhưng không định nghĩa. **Đề xuất:** `CREATED` là đang thiết lập (Admin sửa được, link đã có); `WAITING` là thiết lập đã khóa, đang chờ đội trưởng vào và tung đồng xu.

### BR-OPEN-07 — Có cho Admin chỉnh đội hình sau khi kết thúc không
Spec cấm đội trưởng sửa kết quả nhưng không nói về Admin. **Đề xuất:** không cho phép, chỉ có Reset. Đội hình thiếu vị trí (BR-EX-04) chỉ được cảnh báo.

### BR-OPEN-08 — Đội trưởng mất kết nối lâu khiến Draft bị kẹt
Spec không có giới hạn thời gian cho mỗi lượt. Các phương án:

| Phương án | Ghi chú |
|---|---|
| **Không timer, chờ đội trưởng quay lại** *(đang dùng)* | Đơn giản, đúng spec |
| Admin tạo lại link đội trưởng và gửi cho người khác pick thay | Đã có chức năng tạo lại link (BR-RL-06) |
| Admin được pick thay khi đội trưởng offline quá N phút | Cần xác nhận |
| Timer mỗi lượt (ví dụ 60 giây), hết giờ thì chờ Admin | Thêm áp lực kiểu LoL; không tự động pick |

### BR-OPEN-09 — Xem kết quả sau khi hết hạn — ✅ đã quyết định 17/12/2026
Đã chốt theo **BR-LC-07**: trận đã chia đội xong được giữ làm lịch sử tới khi Admin xóa. Nội dung cũ để tham khảo: ~~Spec: hết 48 giờ thì không xem được nữa. **Đề xuất:** giữ đúng spec. Người dùng lưu kết quả bằng **Xuất ảnh** hoặc **Sao chép danh sách** trước khi hết hạn. Đồng hồ chuyển đỏ khi còn dưới 1 giờ.~~

### BR-OPEN-10 — Ràng buộc sơ đồ Custom
**Đề xuất:** đúng 1 GK, tổng 7. Cần xác nhận có cho phép sơ đồ không có FW hoặc không có DF hay không (hiện đang cho phép).

### BR-OPEN-11 — Draft kết thúc khi nào nếu hai đội đã đủ 7 người
Spec ghi "Tất cả cầu thủ đã được pick". **Đề xuất:** giữ nguyên, các cầu thủ còn lại tiếp tục được pick vào dự bị. Phương án khác: tự kết thúc khi cả hai đội đủ chính thức.

### BR-OPEN-12 — Link đội trưởng bị gửi vào nhóm chung
**Vấn đề:** Nếu Admin gửi link đội trưởng vào nhóm thay vì gửi riêng, ai có link cũng pick được. Token chỉ chứng minh "có link", không chứng minh "là đội trưởng".

| Phương án | Cách hoạt động | Ưu | Nhược |
|---|---|---|---|
| A. Giữ nguyên, chỉ gửi riêng *(hiện tại)* | Như cũ; nếu lộ thì Admin bấm **Tạo lại link đội trưởng** | Không thêm bước nào | Phụ thuộc vào kỷ luật gửi link; phát hiện muộn |
| B. Mã PIN 4 số cho mỗi đội trưởng | Link có thể công khai, nhưng pick lần đầu phải nhập PIN mà Admin đọc miệng hoặc nhắn riêng | Đơn giản | Vẫn cần kênh riêng để đưa PIN; PIN 4 số dễ bị đoán nếu không giới hạn số lần thử |
| C. Nhận ghế, ai nhận trước thì được | Một link chung; người đầu tiên bấm "Tôi là đội trưởng X" sẽ khóa ghế vào thiết bị của mình | Không cần kênh riêng | Ai nhanh tay nhận nhầm hoặc phá được; Admin phải gỡ |
| **D. Nhận ghế + Admin duyệt** | Một link chung `/` cho tất cả. Đội trưởng bấm **"Tôi là đội trưởng"**; yêu cầu hiện trên màn hình Admin (tên người, thiết bị); Admin bấm **Duyệt** thì thiết bị đó trở thành đội trưởng. Admin có thể thu hồi hoặc chuyển ghế bất cứ lúc nào | Gửi một link duy nhất vào nhóm; người lạ không pick được; Admin luôn kiểm soát | Thêm một bước duyệt (vài giây); Admin phải online lúc bắt đầu |

**Đề xuất:** **D**. Admin vốn đã phải online để tung đồng xu và bắt đầu Draft, nên bước duyệt gần như không tốn thêm công. Phương án này cũng khớp với cách Admin muốn làm: gửi một link vào nhóm. Link riêng (A) vẫn được giữ như cách nhanh khi Admin gửi riêng được.

### BR-OPEN-13 — Danh sách đội chỉ có 1 thủ môn
Danh sách đội hiện có **1 GK** (Thanh Chu), trong khi mọi sơ đồ đều cần 1 GK cho mỗi đội. Hệ quả: đội nào pick GK trước, đội kia **chắc chắn** bị chặn ở lượt đối ứng (BR-EX-01). Đã kiểm chứng trên prototype. Cách xử lý:
1. Đăng ký thêm vị trí GK cho những người có thể bắt gôn (khuyến nghị, không cần sửa code), hoặc
2. Chốt BR-OPEN-01 (đề xuất C sẽ không cho phép chọn GK khi chỉ còn 1 người đá được GK), hoặc
3. Quy ước GK luân phiên / thủ môn chung và không đưa vào Draft.
