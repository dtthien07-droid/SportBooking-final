# Module 9 — Khảo sát hiện trạng và kế hoạch triển khai đánh giá sân

Ngày khảo sát: 2026-12-09  
Phạm vi: chỉ đọc mã nguồn, tài liệu và các migration hiện có trong SportBooking-final. Không kết nối/ghi dữ liệu database, không chạy migration, không sửa code.

Trạng thái kế hoạch: **Chờ duyệt** — chưa triển khai code, migration hay test.

## 1. Hiện trạng Module 9

- Roadmap đánh dấu Module 9 — Đánh giá sân (FR-18) là **Chưa làm**.
- Nghiệp vụ FR-18 đã được mô tả: chủ booking được đánh giá sau khi booking `COMPLETED`; mỗi booking một đánh giá; 1–5 sao; nội dung tùy chọn; cập nhật điểm trung bình sân.
- Đặc tả đã phác thảo bảng `reviews` và `POST /bookings/{id}/reviews`, nhưng chưa có migration, route hay logic tương ứng trong backend.
- UI có chỗ đặt nội dung đánh giá và nút đánh giá trong lịch sử, hiện đều là placeholder. Điểm đang hiển thị là điểm khảo sát/khởi tạo, không phải điểm tổng hợp từ review của khách.

Tài liệu tham chiếu: [business-flow.md](../01-plan/business-flow.md), [spec.md](../02-design/spec.md), [roadmap.md](../04-product/roadmap.md).

## 2. Những chức năng đã có

- **Booking:** trạng thái lưu gồm `PENDING`, `CONFIRMED`, `COMPLETED`, `CANCELLED`, `EXPIRED`; một booking có một hoặc nhiều `booking_slots` cùng sân và ngày. Lịch sử có `display_status_code` và hiển thị hành động theo trạng thái.
- **Xác định hoàn thành:** job trong `server.js` gọi `completeDueBookings()` mỗi phút; service chỉ cập nhật `COMPLETED` sau khi khung giờ cuối đã kết thúc theo giờ Việt Nam (UTC+7). UI có thể hiển thị trạng thái `COMPLETED` dựa trên thời điểm kết thúc trước khi job ghi trạng thái DB, nên API đánh giá cần xử lý khoảng trễ này có chủ đích.
- **Xác thực/phân quyền:** router booking được bảo vệ bằng `requireAuth`; middleware gắn user/role từ session. Route admin kết hợp `requireAuth` và `requireAdmin`. Service vẫn cần kiểm tra chủ booking và trạng thái, không dựa vào UI.
- **Sân/điểm hiện tại:** `courts.initial_rating` lưu điểm khởi tạo 1.0–5.0. API facility tính `AVG(c.initial_rating)` để trả `facility.rating`, còn chi tiết court trả `initial_rating` thành `court.rating`. Chưa có số lượt đánh giá hoặc review text.
- **Frontend:** trang chi tiết đã có badge, điểm tổng quan, trạng thái rỗng và vùng `reviewsContainer`. Lịch sử chọn nhãn “Đánh giá” cho booking đã hoàn thành nhưng nút hiện bị vô hiệu hóa với “Sắp có”.
- **Admin:** đã có dashboard, quản lý booking, cơ sở/sân, user và slot. Chưa có API hay giao diện quản lý review.
- **Test:** có test booking status/completion, lịch sử, format điểm, admin và integration booking; chưa có test chuyên biệt cho tạo/đọc/quản lý review. Test lịch sử hiện xác nhận placeholder chưa có hành động đánh giá.

Tài liệu/mã tham chiếu: [bookings.service.js](../../backend/src/bookings/bookings.service.js), [bookings.repository.js](../../backend/src/bookings/bookings.repository.js), [server.js](../../backend/src/server.js), [app.js](../../backend/src/app.js), [require-auth.js](../../backend/src/auth/middleware/require-auth.js), [require-admin.js](../../backend/src/auth/middleware/require-admin.js), [facilities.repository.js](../../backend/src/facilities/facilities.repository.js), [chi-tiet-san.html](../../frontend/chi-tiet-san.html), [chi-tiet-san.js](../../frontend/chi-tiet-san.js), [booking-history-page.js](../../frontend/booking/booking-history-page.js).

## 3. Những chức năng còn thiếu

- Lưu review có liên kết booking, user và court; kiểm tra booking hoàn thành, đúng chủ đơn và chưa có review.
- API đọc danh sách review, điểm trung bình và tổng số đánh giá. Đặc tả hiện chỉ mô tả API tạo review, chưa mô tả API đọc danh sách/summary.
- Hiển thị điểm trung bình, số lượt và nội dung nhận xét thực tế; phân biệt review khách với `initial_rating`.
- Form đánh giá trên lịch sử/chi tiết booking, kiểm tra đầu vào và thông báo lỗi/thành công.
- API, quyền và giao diện admin để xem/quản lý review; phạm vi “quản lý” chưa được định nghĩa.
- Migration bảng review, xử lý dữ liệu cũ và test cho các luồng hợp lệ, bị từ chối, trùng và cạnh tranh ghi.

## 4. Các file backend dự kiến cần sửa/tạo

Theo cấu trúc hiện tại, backend dùng routes → service → repository; không có tầng controller riêng.

- Tạo `backend/src/reviews/reviews.routes.js`, `backend/src/reviews/reviews.service.js`, `backend/src/reviews/reviews.repository.js`.
- Sửa `backend/src/app.js` để khởi tạo và mount module review. Có thể đặt route tạo đúng hợp đồng đã phác thảo là `POST /api/v1/bookings/:id/reviews`; route đọc review/summary cần được chốt trước khi thiết kế.
- Sửa `backend/src/facilities/facilities.repository.js` và `backend/src/facilities/facilities.service.js` nếu chọn trả rating/count kèm thông tin facility/court; hoặc để reviews domain phục vụ endpoint đọc riêng.
- Nếu admin được phép xem hoặc kiểm duyệt, bổ sung route/service/repository admin phù hợp. Có thể đặt dưới `backend/src/admin/` hoặc dùng `reviews.routes.js` với middleware admin; chọn một cách thống nhất sau khi chốt hành vi.
- Tạo test tập trung tại `backend/tests/reviews.service.test.js` và `backend/tests/reviews.integration.test.js` (tên có thể điều chỉnh theo convention hiện hành).
- Migration dự kiến: `infra/database/migrations/009-create-reviews.sql`; chưa tạo trong lượt khảo sát.

## 5. Các file frontend dự kiến cần sửa/tạo

- Sửa `frontend/chi-tiet-san.html` và `frontend/chi-tiet-san.js` để hiển thị summary/list thật tại vùng đánh giá hiện có.
- Sửa `frontend/shared/facilities-api.js` hoặc API module được chọn để tải review list/summary.
- Sửa `frontend/booking/bookings-api.js`, `frontend/lich-su-dat-san.html` và `frontend/booking/booking-history-page.js` để mở form và gửi review; thay hành vi “Đánh giá · Sắp có” sau khi backend sẵn sàng.
- Nếu form nằm trong trang chi tiết booking, kiểm tra thêm `frontend/chi-tiet-don-dat-san.html` và module JS tương ứng thay vì tạo luồng điều hướng mới.
- Nếu admin cần trang riêng, dự kiến thêm trang trong `frontend/` và module tương ứng trong `frontend/admin/`; nếu chỉ xem từ booking admin thì tích hợp vào trang quản lý booking hiện có. Chốt vị trí sau khi xác nhận phạm vi quản trị.
- Thêm test UI/API ở `frontend/tests/`; cập nhật các assertion placeholder liên quan trong `booking-history.test.js`.

## 6. Đề xuất database nếu cần

Các migration hiện có tạo `users`, `facilities`, `courts`, `bookings`, `booking_slots`, payment, notification và audit tables; chưa có bảng `reviews`. Đặc tả đã đề xuất:

| Cột | Đề xuất |
|---|---|
| `id` | `BIGINT UNSIGNED` primary key |
| `booking_id` | `BIGINT UNSIGNED NOT NULL`, unique, FK đến `bookings.id` |
| `user_id` | `BIGINT UNSIGNED NOT NULL`, FK đến `users.id` |
| `court_id` | `BIGINT UNSIGNED NOT NULL`, FK đến `courts.id` |
| `rating` | `TINYINT UNSIGNED NOT NULL`, CHECK 1–5 |
| `comment` | `TEXT NULL` |
| `created_at`, `updated_at` | `DATETIME(3) NOT NULL` |

Nên giữ unique `booking_id` để khóa bất biến một review/booking ở database và có index `(court_id, created_at)`, `(user_id, created_at)` cho truy vấn. Backend phải xác thực `user_id` đúng chủ booking và `court_id` khớp sân trong `booking_slots`; các FK riêng lẻ không tự bảo đảm hai quan hệ này nhất quán. Giữ nguyên `courts.initial_rating` cho dữ liệu khảo sát, không ghi đè bằng điểm người dùng nếu chưa thống nhất cách gộp/hiển thị.

Đây là đề xuất dựa trên đặc tả; chưa xác minh schema đang chạy bằng kết nối database và chưa thay đổi dữ liệu.

## 7. Quy tắc nghiệp vụ đã chốt

1. `courts.initial_rating` được giữ nguyên và không dùng để tính/hiển thị điểm review khách. Khi chưa có review công khai, UI chỉ hiển thị `Chưa có đánh giá`.
2. Chỉ chủ booking có trạng thái `COMPLETED` trong database mới gửi/sửa review. Không dựa vào UI hoặc tự đổi trạng thái để cho phép đánh giá.
3. Một booking chỉ có một review; `booking_id` có `UNIQUE` và race được chống bằng transaction cùng constraint database.
4. Rating bắt buộc, số nguyên 1–5; comment tùy chọn, tối đa 1.000 ký tự sau trim.
5. User chỉ sửa review của chính mình và không thể khôi phục review đã admin ẩn.
6. User không thể tự xóa review. Admin xem review công khai/ẩn, lọc, ẩn review và ghi audit log nếu tái sử dụng cơ chế hiện có.
7. Review công khai được đọc không cần đăng nhập. Danh sách mặc định 10/trang, sắp `created_at DESC, id DESC`.
8. Điểm trung bình/số lượt chỉ tính review công khai; review ẩn không xuất hiện công khai hoặc trong aggregate.
9. API review lỗi thì UI phải hiển thị trạng thái lỗi tải riêng, không dùng `initial_rating` hay biến thành “Chưa có đánh giá”.
10. Job completion mỗi phút không đổi. Khi DB chưa cập nhật `COMPLETED`, API từ chối và UI báo đặt sân đang được cập nhật trạng thái để thử lại sau.

## 8. Các trường hợp kiểm thử cần có

- Thành công: chủ booking `COMPLETED` gửi rating hợp lệ, comment có/không có; review gắn đúng booking, user, court; summary/count cập nhật.
- Từ chối: chưa đăng nhập; không phải chủ đơn; booking không tồn tại; `PENDING`, `CONFIRMED`, `CANCELLED`, `EXPIRED`; rating thiếu, không phải số nguyên, dưới 1/trên 5; body sai dạng; comment vượt giới hạn đã chốt.
- Trùng và race: review thứ hai cho booking bị từ chối; hai request đồng thời không tạo hai review; unique constraint là lớp bảo vệ cuối.
- Tính đúng quan hệ: booking nhiều slot nhưng cùng sân được liên kết đúng; dữ liệu giả mạo `user_id`, `court_id` không thể ghi review sai booking.
- Đọc: không có review, một review, nhiều review; điểm trung bình và count chính xác; phân trang/thứ tự theo quy tắc đã chốt; không làm lẫn `initial_rating`.
- Admin: user thường không truy cập API admin; admin chỉ thực hiện đúng quyền đã xác nhận; nếu ẩn/xóa thì xác minh tác động lên aggregate và audit.
- Frontend: hiện form chỉ với booking đủ điều kiện; lỗi 401/403/409/validation được hiển thị; trạng thái gửi tránh submit lặp; text review được render an toàn như text, không diễn giải HTML.
- Biên hoàn thành: sau khung cuối vừa kết thúc nhưng job phút chưa chạy, hành vi UI/API nhất quán với quy tắc xác nhận.

## 9. Các giai đoạn triển khai theo thứ tự

1. Cập nhật kế hoạch đã duyệt và chốt hợp đồng API.
2. Thêm migration `009-create-reviews.sql` và tích hợp migration runner, chỉ chạy trên database test/dev được phép.
3. Viết `reviews.repository.js`, `reviews.service.js`, `reviews.routes.js` và mount vào `app.js`.
4. Triển khai `POST/PUT /api/v1/bookings/:id/reviews`.
5. Triển khai summary/list công khai và API admin xem/lọc/ẩn review với `requireAuth` + `requireAdmin`.
6. Nối form đánh giá/sửa trong lịch sử; thêm loading, success, error và chặn submit trùng.
7. Nối summary/list/phân trang trong chi tiết sân; bỏ mọi rating đang dùng `initial_rating` khỏi khu vực review thực tế.
8. Tích hợp quản lý review vào giao diện admin hiện có nếu phù hợp.
9. Viết test backend/frontend cho validation, ownership, trạng thái, race, ẩn, aggregate, phân trang và UI.
10. Chạy test liên quan và toàn bộ suite; không dùng `.env` TiDB production cho migration/test/local server.
11. Cập nhật roadmap/changelog/spec/business-flow, ghi migration và hướng dẫn kiểm thử sau khi hoàn tất.

## 10. Rủi ro khi tích hợp với booking và thanh toán

- Trạng thái hiển thị hoàn thành có thể đi trước trạng thái lưu tối đa một chu kỳ job (gần 60 giây); khóa chặt vào DB `COMPLETED` có thể tạo lỗi 409 tạm thời cho user.
- Booking chứa nhiều slot, nhưng nghiệp vụ hiện giới hạn cùng sân/ngày. Review phải lấy court từ dữ liệu booking phía server, không tin court ID từ request.
- Thanh toán giả lập chỉ đưa booking sang `CONFIRMED` khi thành công. `DEPOSIT_50` chỉ thu cọc online; phần còn lại thu tại sân và không có kiểm tra thanh toán/check-in trong hệ thống. Vì vậy điều kiện đã chốt hiện là booking `COMPLETED`, không phải thanh toán đủ.
- Booking bị hủy do sự cố có thể được hoàn 100% và không được xem là hoàn thành; không cho đánh giá nếu trạng thái là `CANCELLED`.
- Aggregate mới nếu trộn với `initial_rating` có thể làm sai điểm/count; migration không nên ghi đè dữ liệu seed.
- API đọc review và quản trị chưa có trong đặc tả; tự chọn mô hình công khai, phân trang hoặc quyền kiểm duyệt có thể tạo khác biệt nghiệp vụ.

## Kết luận

- **Nền tảng hiện có:** một phần nền nghiệp vụ, xác thực, trạng thái hoàn thành, dữ liệu điểm khảo sát và chỗ trống UI đã sẵn sàng; tính năng review thực tế chưa triển khai.
- **Quyết định nghiệp vụ:** yêu cầu mới đã chốt đủ điều kiện, API công khai/admin, sửa review, ẩn review và cách xử lý `initial_rating`; không còn câu hỏi cản triển khai.
- **Trạng thái:** chờ duyệt kế hoạch trước khi thay đổi code hoặc migration.
