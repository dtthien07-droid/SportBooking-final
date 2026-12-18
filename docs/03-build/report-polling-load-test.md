# Báo cáo đo tải polling

Ngày đo: 2026-12-15  
Môi trường: máy local, `APP_ENV=test`, database `sportbooking_test`  
Chế độ: không thay đổi code ứng dụng; script đo nằm trong thư mục tạm

## Phương pháp

- Chạy backend local trên port tạm với `DB_NAME=sportbooking_test`.
- Kiểm tra `SELECT DATABASE()` trước khi tạo dữ liệu; host database được giới
  hạn ở `127.0.0.1`/`localhost`.
- Tạo 100 tài khoản test có role `ADMIN`, 100 booking `PENDING`, 100 khung giờ
  và một cơ sở/sân test; tất cả dữ liệu dùng prefix `load-*`.
- Mỗi virtual user đăng nhập bằng tài khoản riêng và gọi 19 API polling mỗi
  5 giây trong 60 giây. Ba mức tải chạy tuần tự: 20, 50, 100 người.
- Đếm truy vấn DB bằng wrapper tạm trên mysql2 trong cùng request; không thêm
  thư viện hoặc sửa file project.
- Sau đo, revoke session và xóa toàn bộ dữ liệu test. Kiểm tra cuối:
  `users=0`, `facilities=0`.

## Cấu hình database

| Thông số | Giá trị |
|---|---:|
| Pool kết nối | 10 |
| `waitForConnections` | true |
| `queueLimit` | 0 |
| Database | `sportbooking_test` |

## API được polling

Số truy vấn gồm cả query xác thực session trong middleware. Số đo là giá trị
trong kịch bản có một booking/khung giờ trên mỗi user.

| API | Tần suất | Truy vấn DB/request |
|---|---:|---:|
| `GET /api/v1/auth/me` | 5 giây | 1 |
| `GET /api/v1/notifications/unread-count` | 5 giây | 2 |
| `GET /api/v1/notifications?page=1&page_size=5` | 5 giây | 3 |
| `GET /api/v1/bookings/pending` | 5 giây | 8 |
| `GET /api/v1/bookings?mine=true&page=1&page_size=50` | 5 giây | 8 |
| `GET /api/v1/bookings/summary` | 5 giây | 3 |
| `GET /api/v1/match-requests/mine?history=1&page=1&page_size=50` | 5 giây | 4 |
| `GET /api/v1/match-requests/owned?history=1&status=MATCHED&page=1&page_size=50` | 5 giây | 4 |
| `GET /api/v1/match-requests/mine` | 5 giây | 3 |
| `GET /api/v1/match-requests/owned` | 5 giây | 3 |
| `GET /api/v1/bookings/:id` | 5 giây | 7 |
| `GET /api/v1/match-requests?page=1&page_size=50` | 5 giây | 5 |
| `GET /api/v1/courts/:courtId/time-slots?date=:date` | 5 giây | 3 |
| `GET /api/v1/admin/dashboard?range=today` | 5 giây | 15 |
| `GET /api/v1/admin/bookings?page=1` | 5 giây | 5 |
| `GET /api/v1/facilities?page=1&page_size=50` | 5 giây | 4; 5 nếu có ảnh |
| `GET /api/v1/admin/courts/:courtId/time-slots/summary?month=:month` | 5 giây | 3 |
| `GET /api/v1/admin/courts/:courtId/time-slots?date=:date` | 5 giây | 4 |
| `GET /api/v1/admin/users?page=1&page_size=20` | 5 giây | 4 |

Tổng trong kịch bản đo: 89 truy vấn DB cho mỗi user mỗi chu kỳ 5 giây,
tương đương khoảng 1.780 truy vấn DB/giây ở mức 100 người.

## Kết quả tải

| Số người | Yêu cầu/giây | Thời gian phản hồi TB | p95 | Số lỗi |
|---:|---:|---:|---:|---:|
| 20 | 75.995 | 27.951 ms | 48.570 ms | 0 |
| 50 | 190.000 | 63.480 ms | 119.775 ms | 0 |
| 100 | 379.924 | 129.172 ms | 254.101 ms | 0 |

Mỗi mức có 12 chu kỳ polling. Tổng request: 4.560, 11.400 và 22.800.

## API chậm nhất ở 100 người

| API | TB | p95 | Truy vấn DB/request |
|---|---:|---:|---:|
| `GET /api/v1/admin/dashboard?range=today` | 278.113 ms | 334.476 ms | 15 |
| `GET /api/v1/admin/bookings?page=1` | 209.970 ms | 272.547 ms | 5 |
| `GET /api/v1/facilities?page=1&page_size=50` | 189.815 ms | 222.952 ms | 4 |
| `GET /api/v1/admin/users?page=1&page_size=20` | 172.788 ms | 238.797 ms | 4 |
| `GET /api/v1/match-requests/owned?history=1&status=MATCHED&page=1&page_size=50` | 140.461 ms | 177.273 ms | 4 |

## Điểm nghẽn

- `admin/dashboard` là điểm nghẽn rõ nhất: 15 truy vấn/request, nhiều query
  chạy song song và tổng hợp dữ liệu lớn; tại 100 người nó có latency cao nhất.
- `admin/bookings` và danh sách cơ sở cũng tăng nhanh khi tải tăng. Các API
  này có truy vấn tổng hợp/lọc và trả dữ liệu đủ lớn cho nhiều user.
- Pool chỉ có 10 kết nối. Khi 100 user phát request cùng chu kỳ, số query
  đồng thời có thể chờ pool; xu hướng latency tăng gần tuyến tính từ 20 lên
  100 người hỗ trợ giả thuyết này, nhưng không có lỗi hoặc timeout xảy ra.

## Cách sửa ít rủi ro nhất

1. **Cache ngắn 2–3 giây cho dữ liệu polling ít thay đổi.**
   - Áp dụng cho dashboard, danh sách booking/cơ sở/người dùng và notification
     count/list; key cache gồm user/role/filter.
   - Giữ cache riêng theo quyền, TTL 2–3 giây, invalidate ngay khi có mutation
     liên quan. Với dữ liệu realtime quan trọng, dùng TTL ngắn hơn hoặc ETag.
   - Ước tính giảm tải DB đáng kể nhất cho dashboard vì API này hiện dùng 15
     truy vấn/request.

2. **Dừng polling khi tab bị ẩn và chỉ tiếp tục khi tab trở lại.**
   - Chuẩn hóa một shared visibility guard cho mọi loop polling; khi `hidden`,
     clear timer hoặc không phát request, khi visible thì refresh một lần rồi
     tiếp tục theo chu kỳ 5 giây.
   - Thay đổi này không làm sai trạng thái nghiệp vụ và giảm tải đáng kể cho
     tab nền; hiện nhiều loop đã có kiểm tra tương tự, nên sửa theo hướng
     thống nhất thay vì thay đổi API.

## Giới hạn kết luận

Máy local nhanh hơn Render và TiDB, nên kết quả này là **cận trên về khả năng
chịu tải** của cấu hình hiện tại: tải thực tế trên Render/TiDB có thể thấp hơn
do network, disk, contention và database remote. Ngược lại, latency đo trên
local không phải cận trên cho Render/TiDB; latency production có thể cao hơn.
Các số đo không dùng làm SLA hoặc dự báo chính xác cho production.
