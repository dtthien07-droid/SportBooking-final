# Kế hoạch: Thẻ trận ghép trong lịch sử đặt sân

## Phạm vi

- Chỉ sửa trang lịch sử đặt sân và test frontend trực tiếp liên quan.
- Không sửa backend, schema, giá hoặc dữ liệu; không commit/push.

## Hiện trạng

- Lịch sử gộp trận từ `getMyMatches` (người xin ghép) và `getOwnedRequests` (chủ đơn).
- Thẻ trận ghép chưa có điều hướng chi tiết; ngày hiển thị nguyên dạng API và tiêu đề có thể lặp tên cơ sở/sân.
- Tab `all` đang cộng tất cả booking và match rows, kể cả trận thuộc đơn của chính người dùng; thẻ booking có mã trận nhưng chưa có liên kết tới trận.

## Thay đổi dự kiến

1. Phân biệt vai trò bằng nguồn API: chủ đơn mở chi tiết booking; người xin ghép chỉ mở kết quả ghép, không điều hướng tới booking của chủ.
2. Thẻ trận ghép hiển thị ngày `dd/mm/yyyy`, chỉ lặp tên cơ sở/sân khi hai tên khác nhau.
3. Riêng tab `all`, ẩn thẻ trận của booking thuộc người xem khi booking đó đã nằm trong kết quả; thêm liên kết `Xem trận ghép` trên thẻ booking có match request.
4. Giữ nguyên tab `matches`; số đếm và phân trang của `all` tính theo đúng các thẻ được render.
5. Thêm test cho cả vai trò chủ đơn/người xin ghép, ngày/tên sân trùng, khử trùng ở `all`, liên kết trận trên booking và số đếm; chạy `npm test -- --frontend` và `npm test` từ `backend/`.

## Giới hạn

- Không thay hợp đồng API. Dùng `booking_id`/`id` đã có trong lịch sử match và thông tin `match_request` trên booking.
