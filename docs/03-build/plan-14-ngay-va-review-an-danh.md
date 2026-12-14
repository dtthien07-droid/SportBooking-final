# Kế hoạch triển khai lịch 14 ngày và đánh giá ẩn danh

Ngày lập: 2026-12-09
Trạng thái: **Đã duyệt và triển khai code** — migration 010 và sinh slot trên `sportbooking_dev` đã được xác nhận và thực hiện; kiểm thử integration/test database còn một số phần chờ tài khoản thật.

Tài liệu nguồn:
- [business-flow.md](../01-plan/business-flow.md)
- [spec.md](../02-design/spec.md)
- [roadmap Module 9](../04-product/roadmap.md)

## 1. Kết quả khảo sát chỉ đọc

Database cấu hình tại backend là `sportbooking_dev` trên `127.0.0.1:3306`. Xác minh hiện tại:
- Có 29 sân con và 29 cơ sở đang hoạt động.
- Có 10.054 slot, từ 08/11/2026 đến 29/11/2026.
- 32 slot `BOOKED`, 0 slot `LOCKED`, 10.022 slot `AVAILABLE`.
- Có 64 booking: 16 `CANCELLED`, 16 `EXPIRED`, 32 `COMPLETED`.
- Có 66 `booking_slots`, 63 `payments`, 1 review hiện có.
- `time_slots` đã có unique `(court_id, service_date, starts_at)`.
- `reviews` chưa có trường ẩn danh.
- Không có bảng cấu hình ngày nghỉ/ngày đóng cửa; giờ hoạt động hiện chỉ nằm ở `facilities.opening_time` và `closing_time`.
- Cấu hình thực tế: `SLOT_GENERATOR_ENABLED=false`, `SLOT_DAYS_AHEAD` chưa đặt nên code dùng mặc định 14, `BOOKING_DATA_START_AT` chưa đặt.

Ước tính cho cửa sổ 09/12/2026–22/12/2026 theo 29 giờ hoạt động thực tế:
- Tổng slot lý thuyết: 6.398 slot.
- Slot đã có trong cửa sổ: 0.
- Số slot dự kiến cần chèn: 6.398.
- Đây là ước tính ban đầu; số thực tế chỉ được xác nhận sau truy vấn missing-slot và trước khi ghi.

## 2. Phần 1 — duy trì lịch 14 ngày

### Thay đổi backend
- Giữ logic theo giờ Việt Nam `Asia/Ho_Chi_Minh`, cửa sổ gồm hôm nay và 13 ngày tiếp theo.
- Tiếp tục lấy giờ mở/đóng theo từng `facility`, giá theo từng `court`, và chỉ xử lý cơ sở/sân đang hoạt động.
- Thêm lọc tránh slot đã qua. Slot hôm nay phải chặn khung bắt đầu không còn tương lai theo giờ Việt Nam; giữ slot quá khứ không xoá.
- Không tạo slot nếu đầu hoặc cuối vượt giờ đóng cửa. Giữ khung giờ tròn giờ hiện có.
- Không sinh theo lịch ngày nghỉ khi chưa có dữ liệu ngày nghỉ. Vì database hiện không có bảng/cột ngày nghỉ, cần bổ sung dữ liệu cấu hình hoặc chốt tạm không ngày nghỉ sau quyết định của người dùng.
- Mỗi chạy dùng `INSERT IGNORE` và unique key. Không chạy `UPDATE/DELETE` trên slot `LOCKED`, `BOOKED` hoặc gắn `current_booking_id`/`booking_slots`.
- Cải thiện summary log: số slot chờ tạo, thêm, bỏ qua, lỗi, court đã xử lý và cửa sổ ngày.
- Giữ cơ chế server khởi động: chạy một lần ngay khi server start rồi chạy định kỳ mỗi giờ.
- Nếu server tắt không chạy, khi khởi động lại chạy ngay và bổ sung các ngày thiếu.

### File dự kiến
- `backend/src/facilities/slot-generator.js`
- `backend/src/server.js`
- `backend/tests/slot-generator.test.js`
- `backend/tests/slot-generator.integration.test.js`
- `.env.example` chỉ nếu cần nêu rõ cờ/config; không sửa `.env`.

### Xác minh dữ liệu trước ghi
1. Xác nhận lại database `sportbooking_dev` tại `127.0.0.1:3306`.
2. Sao lưu các bảng `time_slots`, `courts`, `facilities` bằng `mysqldump` hoặc snapshot XAMPP trước ghi.
3. Đếm slot lý thuyết theo từng court/ngày và số slot thiếu.
4. Xác nhận `booking_slots`, `bookings`, `payments` không đổi về số lượng và quan hệ.
5. Chụp danh sách slot `LOCKED/BOOKED` trước và sau để đối chiếu.
6. Rollback bằng phục hồi bản sao trước ghi nếu generator gây sai dữ liệu. Không xóa dữ liệu booking hoặc payment.

## 3. Phần 2 — đánh giá ẩn danh

### Migration SQL dự kiến

Migration mới, chỉ chạy sau xác nhận:

```sql
ALTER TABLE reviews
  ADD COLUMN is_anonymous BOOLEAN NOT NULL DEFAULT FALSE
  AFTER comment;

ALTER TABLE reviews
  ADD INDEX idx_reviews_court_status_anonymous_created
    (court_id, status, is_anonymous, created_at);
```

Rollback dự kiến:

```sql
ALTER TABLE reviews
  DROP INDEX idx_reviews_court_status_anonymous_created;

ALTER TABLE reviews
  DROP COLUMN is_anonymous;
```

Nếu phù hợp MariaDB 10.4, có thể bỏ index phụ; column là yêu cầu bắt buộc để lưu trạng thái bền vững. Giá trị mặc định `FALSE` giữ review cũ là hiển thị tên.

### Backend
- Cho phép `is_anonymous` trong body create/update; phải là boolean, mặc định `false` khi tạo.
- Migration mặc định review cũ `false`.
- Repository lưu `is_anonymous` trong create/update và trả trong own-review để form giữ lựa chọn khi chỉnh sửa.
- Public list không trả email/SĐT/user ID; truy vấn name bằng `CASE WHEN r.is_anonymous THEN 'Người chơi ẩn danh' ELSE u.full_name END AS reviewer_name`.
- Danh sách admin có thể giữ tên thật cho vai trò quản trị, không phải output public.
- Giữ ownership booking/review và điều kiện `COMPLETED`; không cho user khác update.

### Frontend
- Trong modal đánh giá lịch sử thêm radio:
  - “Hiển thị tên tài khoản” mặc định.
  - “Đánh giá ẩn danh”.
- Khi mở/sửa review, đọc `is_anonymous` từ API và set radio.
- Gửi boolean qua create/update.
- Public detail render đúng tên công khai.
- Bảo toàn gold styling/mobile hiện có.

### File dự kiến
- `infra/database/migrations/010-add-review-anonymity.sql`
- `infra/database/migrate-reviews.js` nếu repository migration hiện hỗ trợ migrate 009; hoặc tích hợp vào runner hiện có.
- `backend/src/reviews/reviews.repository.js`
- `backend/src/reviews/reviews.service.js`
- `backend/tests/reviews.service.test.js`
- `backend/tests/reviews.integration.test.js`
- `frontend/reviews/reviews-api.js`
- `frontend/booking/booking-history-page.js`
- `frontend/lich-su-dat-san.html`
- `frontend/chi-tiet-san.js`
- `frontend/reviews/reviews.css`
- `frontend/tests/booking-history.test.js`
- `frontend/tests/reviews-module.test.js`

## 4. Kiểm thử

### Generator
- 14 ngày đầu: số slot dự kiến theo giờ từng sân.
- Chạy lần hai: zero slot thêm, existing count đúng.
- Giả lập ngày mới bằng `now` khác: ngày cuối được thêm.
- Nhiều sân/giờ hoạt động khác nhau.
- Ngày nghỉ: kiểm tra khi dữ liệu ngày nghỉ được chốt; chưa có bảng nên chưa thể chạy trước quyết định.
- Không thay đổi slot `LOCKED/BOOKED`, không thêm booking_slots/payments.
- Past time không phát sinh.
- Không vượt closing time.
- Unique key chống trùng.
- Server khởi động thì chạy ngay; interval giờ tiếp theo chạy lại.

### Review
- Tạo review mặc định hiển thị tên.
- Tạo review ẩn danh hiển thị “Người chơi ẩn danh”.
- Sửa đổi hai chiều ẩn danh/không ẩn danh.
- Refresh giữ đúng lựa chọn.
- User khác bị 403.
- Booking chưa `COMPLETED` bị 409.
- Public API không trả email/SĐT/user ID.
- Review cũ mặc định không ẩn danh.
- Desktop/mobile không tràn.

## 5. Rollback

- Generator: kiểm tra diff bảng slot; nếu sai, phục hồi `time_slots` từ backup hoặc chạy transactional delete chỉ trên slot vừa chèn có `status='AVAILABLE'`, không gắn booking và nằm trong batch vừa chạy. Không dùng rollback broad trên toàn bảng nếu có dữ liệu song song.
- Review migration: chạy rollback SQL, sau đó revert code liên quan. Không xóa review cũ.
- Code: không commit, không push, không deploy.

## 6. Không thực hiện trước khi xác nhận

Chưa chạy migration, seed, reset, sửa `.env`, ghi `time_slots`, ghi `reviews`, bật cờ generator hoặc khởi động test với database dev.
