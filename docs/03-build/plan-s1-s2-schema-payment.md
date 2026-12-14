# Kế hoạch S1–S3: tương thích schema tìm đối và hiển thị thanh toán

Trạng thái: **Chờ người dùng duyệt; chưa sửa code**

## 1. Ranh giới

- Chỉ xử lý S1 (API/UI tìm đối và migration), S2 (chỉ hiển thị khối thanh toán) và kiểm kê S3.
- Không sửa đặt sân, thanh toán nghiệp vụ, Admin ngoài API đọc tìm đối, reviews, slot generator, auth, trang chủ ngoài khối S1, Phòng chờ ngoài lỗi S1, hay các tính năng khác.
- Chỉ dùng MySQL/MariaDB local. `sportbooking_dev` chỉ đọc; mọi DDL/DML kiểm thử chỉ trên `sportbooking_test`, với `APP_ENV=test`, `DB_NAME=sportbooking_test`.
- Không commit/push hoặc dùng checkout/restore/stash/clean/reset. Không cài thư viện. Không sửa `business-flow.md`, `spec.md`, hoặc mockup.
- Worktree vốn đã thay đổi trước tác vụ này; không gán tác giả hoặc tự hoàn nguyên file ngoài phạm vi.

## 2. Chẩn đoán đã có

- Metadata đã đọc trước đó trên dev: `match_requests` thiếu `auto_relax`; `match_request_events` không thiếu cột. So với các cột Module 11, đây là cột duy nhất đã xác nhận thiếu; cần lặp lại `SHOW COLUMNS` chỉ đọc trước khi báo cáo cuối.
- Các cột tùy chọn mà repository hỗ trợ giá trị mặc định là `relaxed`, `auto_relax`, `cycle_ends_at`, `decision_ends_at`. Projection/cache hiện có chưa được dùng đồng nhất bởi toàn bộ các truy vấn đọc; mapper lỗi còn cần phân biệt lỗi schema với lỗi SQL khác.
- HTTP mô phỏng thiếu `auto_relax` trên `sportbooking_test` đã chạy thật trước sửa: `GET /bookings/:id` và GET trang kết quả trả 200; POST mở yêu cầu trả 503 `MATCH_SCHEMA_NOT_READY`, log có mã cột thiếu và request ID. Test hiện hữu đạt 1/1; đã xác nhận cột `auto_relax` được khôi phục sau cleanup. Chưa mô phỏng list/owned/mine, thiếu bảng, hay chạy migration hai lần.
- Nguyên nhân payment có sẵn: `paymentStatusLabel()` hiện ánh xạ mọi `PAID` thành “Đã thanh toán”, không phân biệt cọc; khối dùng `amount_due_at_venue` cố định và transaction ID `--`. Diff hiện tại không sửa markup/payment renderer; backend booking diff có thêm hook Module 11 và truyền `requestId`, không đổi phép tính hay xử lý payment có sẵn.
- Công thức yêu cầu “đã trả + còn lại + đã hoàn không vượt tổng” chỉ nhất quán nếu khoản “đã thanh toán trực tuyến” được trình bày sau khi trừ hoàn tiền; cần người dùng xác nhận cách hiểu này trước khi triển khai.
- `git diff --stat` thực tế có 67 file tracked (+3965/-393), không phải 27 (+1347/-116); hiện có thêm 64 file untracked. Chưa có file nào được sửa trong tác vụ S1/S2 này.

## 3. S1 — Schema và API tìm đối

1. Hoàn thiện schema snapshot/cache trong repository: đọc danh sách cột một lần, dùng chung projection cho list, owned, mine/history, detail, result và các truy vấn đọc Admin/time-slots có join request. Cột tùy chọn thiếu được bỏ khỏi SELECT và trả về mặc định; không đưa `auto_relax` thiếu vào INSERT/UPDATE.
2. Chỉ thao tác ghi thực sự cần cột thiếu mới trả 503 `MATCH_SCHEMA_NOT_READY`, thông điệp tiếng Việt cố định; tên cột chỉ ghi log. Lỗi SQL khác phải ghi `code`, `sqlMessage`, request ID và trả mã lỗi riêng, không biến mọi `ER_BAD_FIELD_ERROR` thành lỗi schema.
3. Với bảng `match_requests` không tồn tại, API matchmaking chuyên biệt trả 503; API booking, thanh toán, lịch sử booking và time-slots giữ hành vi độc lập hiện hữu. Kiểm tra riêng hành vi dashboard Admin tổng hợp để không làm lỗi các khối ngoài tìm đối.
4. Sửa migration runner theo từng cột: kiểm tra `INFORMATION_SCHEMA` rồi mới `ALTER TABLE`, cú pháp dùng được trên MySQL/MariaDB; giữ dữ liệu/backfill hiện có. Tạo test tích hợp trên `sportbooking_test`, dựng thiếu các cột Module 11 tùy chọn cần thiết, chạy migration hai lần và kiểm tra schema/dữ liệu.
5. Startup kiểm tra schema đúng một lần, không làm sập server; in cảnh báo tiếng Việt UTF-8 cùng lệnh migration. Frontend trang chủ/Phòng chờ giữ từng khối độc lập, hiển thị một lỗi trong mỗi khối, có retry gọi API thật; lỗi không xóa bộ lọc hay danh sách độc lập.
6. Kiểm tra mapping API đọc: `/match-requests`, `/match-requests/owned`, `/match-requests/mine`, lịch sử, detail/result, các truy vấn Admin và join time-slots; `/bookings/:id` là API booking có dữ liệu match phụ, không được biến lỗi match thành lỗi toàn đơn.

## 4. S2 — Chỉ hiển thị thanh toán

1. Thêm hàm thuần `buildPaymentSummary(order)` với `BigInt`; dùng formatter tiền chung hiện có. Không đổi luồng thanh toán/nghiệp vụ, nút, bố cục hoặc màu ngoài trạng thái chip được yêu cầu.
2. Hiển thị tổng giá đơn, số thu trực tuyến, còn lại theo công thức đã duyệt, tiền hoàn, chip trạng thái và mã giao dịch thật từ API payments; thiếu mã thì ghi “Chưa có” cùng lý do, không bịa mã. Dùng `textContent`.
3. Bỏ dòng tiền online lặp hoặc thay bằng nhãn phương thức nhưng không lặp với khối phương thức hiện hữu. Giữ nguyên các nút và phần còn lại của trang.
4. Bổ sung test cho chưa trả, cọc 50%, trả đủ, hoàn một phần, hoàn toàn bộ và đơn hủy; xác nhận mọi khoản không âm và tổng phân bổ không vượt giá đơn. Đối chiếu lịch sử booking/vé; chỉ sửa nếu tìm thấy chính lỗi nhãn trạng thái cọc trong phạm vi cho phép.

## 5. S3 — Kiểm kê và kiểm chứng

- Trước khi sửa, lập danh sách từng path trong diff/untracked, đánh dấu thuộc F1–F5/S1–S3 hay ngoài phạm vi. Các ứng viên ngoài phạm vi đã thấy gồm reviews, auth/profile, slot generator, quản lý reviews ở Admin, các test tương ứng và tài liệu nghiệp vụ/thiết kế đã bị sửa trước tác vụ. Nêu đề xuất hoàn nguyên thủ công, không tự hoàn nguyên.
- Sau khi được duyệt: test HTTP thật trên test với schema đủ/thiếu cột/thiếu bảng; test writer 503 và các API đọc; test migration hai lượt; test frontend độc lập/retry/payment; `node --check` mọi JS sửa; chạy backend và frontend hai lượt theo runner local-test.
- Browser chỉ chạy nếu có headless/browser sẵn có, không cài thư viện; nếu không chạy được ghi nguyên văn “CHƯA XEM BẰNG TRÌNH DUYỆT”. Không ghi PASS cho kiểm chứng chưa chạy.
- Báo cáo cuối tối đa 14 dòng, nêu từng nhóm S1/S2/S3, cột thiếu, kết quả test, file thay đổi/ngoài phạm vi và lệnh người dùng yêu cầu.

## 6. File dự kiến sửa sau khi duyệt

- Backend: `backend/src/matchmaking/matchmaking.repository.js`, `matchmaking.service.js`, `matchmaking.routes.js`, `backend/src/server.js`, `backend/src/facilities/facilities.repository.js`, `backend/src/admin/admin.service.js` nếu truy vấn dashboard cần fallback, `infra/database/migrate-bookings.js` và test liên quan.
- Frontend: `frontend/trangchu-user.js`, `frontend/matchmaking/matchmaking-page.js`, `frontend/phong-cho.html` nếu cần một vùng lỗi riêng, `frontend/booking/booking-detail-page.js`, `frontend/chi-tiet-don-dat-san.html`, hàm summary/payment test tương ứng.
- Tài liệu: chỉ kế hoạch này và báo cáo kiểm kê/kết quả được yêu cầu; không sửa nguồn sự thật hoặc mockup.

**Chưa chạy migration, chưa sửa code, chưa dừng tiến trình cổng 3000.**
