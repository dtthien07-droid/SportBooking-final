# Kế hoạch đo tải polling

## Mục tiêu

Đo tải API polling trên máy local bằng database `sportbooking_test`, không chạm
`sportbooking_dev`, Render hoặc TiDB. Không sửa code ứng dụng.

## Phạm vi

- Chạy backend local với `APP_ENV=test` và bắt buộc `DB_NAME=sportbooking_test`.
- Dùng script tạm trong thư mục tạm của hệ điều hành, không thêm dependency hoặc
  file vào repository.
- Tạo dữ liệu tạm trên `sportbooking_test` (tài khoản, session và booking/khung
  giờ cần thiết), sau đó xóa toàn bộ dữ liệu đo.
- Đo 20, 50 và 100 virtual users; mỗi virtual user đăng nhập bằng tài khoản riêng
  và gọi toàn bộ API polling ở danh mục dưới đây mỗi 5 giây trong 60 giây.
- Đo thời gian phản hồi theo từng API và tổng hợp; tính average, p95, request/s,
  số lỗi và số truy vấn DB/request.

## API polling cần đo

| Nhóm | API | Tần suất |
|---|---|---|
| Header | `GET /api/v1/auth/me` | 5 giây |
| Header | `GET /api/v1/notifications/unread-count` | 5 giây |
| Header | `GET /api/v1/notifications?page=1&page_size=5` | 5 giây khi popover mở |
| Header | `GET /api/v1/bookings/pending` | 5 giây |
| Lịch đặt sân | `GET /api/v1/bookings?mine=true&page=1&page_size=50` | 5 giây |
| Lịch đặt sân | `GET /api/v1/bookings/summary` | 5 giây |
| Lịch đặt sân | `GET /api/v1/match-requests/mine?history=1&page=1&page_size=50` | 5 giây |
| Lịch đặt sân | `GET /api/v1/match-requests/owned?history=1&status=MATCHED&page=1&page_size=50` | 5 giây |
| Trang chủ | `GET /api/v1/match-requests/mine` | 5 giây |
| Trang chủ | `GET /api/v1/match-requests/owned` | 5 giây |
| Chi tiết đặt sân | `GET /api/v1/bookings/:id` | 5 giây |
| Đặt sân | `GET /api/v1/bookings/:id` | 5 giây khi còn booking đang giữ |
| Ghép đôi | `GET /api/v1/match-requests?page=1&page_size=50` | 5 giây |
| Chi tiết sân | `GET /api/v1/courts/:courtId/time-slots?date=:date` | 5 giây |
| Radar ghép đôi | `GET /api/v1/bookings/:id` | 5 giây |
| Admin dashboard | `GET /api/v1/admin/dashboard?range=today` | 5 giây |
| Admin dashboard | `GET /api/v1/admin/bookings?page=1` | 5 giây |
| Admin cơ sở | `GET /api/v1/facilities?page=1&page_size=50` | 5 giây |
| Admin khung giờ | `GET /api/v1/admin/courts/:courtId/time-slots/summary?month=:month` | 5 giây |
| Admin khung giờ | `GET /api/v1/admin/courts/:courtId/time-slots?date=:date` | 5 giây |
| Admin người dùng | `GET /api/v1/admin/users?page=1&page_size=20` | 5 giây |

Các endpoint có điều kiện sẽ vẫn được gọi trong bài đo để bao phủ trường hợp
đỉnh. Các endpoint trùng URL được gộp theo ngữ cảnh gọi nhưng vẫn ghi riêng
trong báo cáo nếu cấu trúc truy vấn khác nhau.

## Cách đo

1. Đọc `.env` của backend nhưng chỉ dùng giá trị kết nối; trước khi khởi động,
   ép `APP_ENV=test`, `DB_NAME=sportbooking_test`, `DB_SSL=false` hoặc giữ giá trị
   test hợp lệ hiện có. Kiểm tra database đang dùng bằng query `SELECT DATABASE()`
   trước khi tạo dữ liệu.
2. Khởi động backend trên port tạm bằng `node --require <instrumentation-tạm>
   src/server.js`. Instrumentation dùng `AsyncLocalStorage` và wrapper mysql2
   built-in để gắn request ID vào từng truy vấn DB; không sửa file project.
3. Tạo tài khoản test riêng cho từng virtual user, đăng nhập, cấp role `ADMIN`
   trong database test để có quyền gọi toàn bộ endpoint. Tạo một booking riêng
   cho từng user và chọn khung giờ có sẵn; dùng dữ liệu test này cho endpoint
   chi tiết booking và pending.
4. Với từng mức 20/50/100, chạy các virtual user đồng thời. Mỗi user phát request
   theo chu kỳ 5 giây trong đúng 60 giây; request không chồng lấn trong cùng
   user. Ghi timestamp bắt đầu/kết thúc, HTTP status, response bytes và lỗi.
5. Ghi số truy vấn DB theo endpoint từ instrumentation; xác nhận tổng truy vấn
   bằng query counters của mysql2 và đối chiếu static call graph.
6. Dừng backend, logout/revoke session, xóa booking, booking slots, users và các
   dữ liệu liên quan do script tạo. Kiểm tra không còn dữ liệu có prefix test đo.
7. Viết báo cáo tại `docs/03-build/report-polling-load-test.md`.

## Bảng kết quả bắt buộc

| Số người | Yêu cầu/giây | Thời gian phản hồi TB | p95 | Số lỗi |
|---|---:|---:|---:|---:|
| 20 | | | | |
| 50 | | | | |
| 100 | | | | |

Báo cáo bổ sung bảng theo API với tần suất, số truy vấn DB/request, average,
p95 và lỗi; ghi cỡ pool là 10 kết nối.

## Tiêu chí hoàn thành

- Không có request hoặc query đến database khác `sportbooking_test`.
- Không thay đổi file code hoặc dependency project.
- Ba mức tải hoàn tất đúng 60 giây và có đủ dữ liệu thống kê.
- Không có lỗi setup/cleanup; dữ liệu tạm được dọn sạch.
- Báo cáo nêu rõ máy local nhanh hơn Render và TiDB nên số đo là cận trên,
  không dùng làm SLA hoặc dự báo latency production.
- Báo cáo chỉ ra điểm nghẽn nếu có và đề xuất ít nhất hai cách sửa rủi ro thấp,
  ví dụ cache 2–3 giây hoặc giảm polling khi tab bị ẩn.

