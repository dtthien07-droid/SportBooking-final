# Module 11 — Kế hoạch sửa lỗi tự tạo yêu cầu sau thanh toán

## Lỗi đã xác minh

Payment thành công chuyển booking sang `CONFIRMED` và payment sang `PAID`, nhưng không tự tạo `match_requests` dù booking đã lưu `match_preference`. `bookings.service.js` kiểm tra `booking.match_preference`; truy vấn `lockBooking()` hiện không lấy cột này.

## Phạm vi sửa

1. Bổ sung `match_preference` vào danh sách cột của `lockBooking()` trong `backend/src/bookings/bookings.repository.js`.
2. Thêm test repository để bảo đảm dữ liệu preference được đọc từ truy vấn khóa booking.
3. Chạy test tập trung và một luồng integration payment thành công trên `sportbooking_test` với fixture tổng hợp có cleanup riêng.

Không đổi quy tắc nghiệp vụ, schema, migration, `.env`, refund/payment flow, roadmap hoặc trạng thái nghiệm thu Module 11.
