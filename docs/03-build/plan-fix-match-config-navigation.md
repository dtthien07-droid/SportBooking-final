# Kế hoạch sửa lỗi cấu hình tìm đối khi điều hướng thật

## Vấn đề cần sửa

Lỗi `Không thể tải cấu hình tìm đối. Vui lòng tải lại trang.` xuất hiện sau điều hướng thật từ `chi-tiet-san.html` sang `dat-san.html`, kể cả khi khung giờ còn đủ ngưỡng. F5 sau đó làm lỗi hết.

Hiện trạng cho thấy hai nguyên nhân có thể chồng nhau:

1. `frontend/booking/booking-page.js` gọi `setMatchAvailability()` trong `loadSelection()` mà không chờ `window.SportBookingHeaderReady`. Vì vậy trang có thể render trạng thái tìm đối khi `window.SportBookingConfig` chưa được gán.
2. `frontend/shared/header.js` chỉ gọi `GET /api/v1/match-config` một lần. Nếu lần đầu lỗi mạng/HTTP, phần catch gán cấu hình `null` và không tự thử lại; F5 là lần gọi mới thành công.

## Phạm vi

- Sửa đồng bộ hai điểm trên để giao diện không render cấu hình tìm đối khi chưa hoàn tất tải.
- Giữ nguyên API `GET /api/v1/match-config`, backend và schema.
- Không thay đổi nghiệp vụ ngưỡng 180 phút hoặc thông điệp hiện có.
- Không refactor các luồng booking khác.

## Thay đổi dự kiến

| File | Thay đổi |
|---|---|
| `frontend/shared/header.js` | Tách/định nghĩa một hàm tải `match-config` có retry một lần khi lỗi mạng hoặc HTTP không thành công. Chỉ gán `SportBookingConfig` sau khi auth và config đã hoàn tất. Không biến lỗi tạm thành cấu hình hợp lệ. |
| `frontend/booking/booking-page.js` | Chờ `SportBookingHeaderReady` trước khi `loadSelection()` render khả năng tìm đối. Giữ hành vi retry của trang khi tải booking/selection thất bại. |
| `frontend/tests/header-state.test.js` hoặc test frontend mới theo pattern hiện có | Mô phỏng lần gọi `match-config` đầu thất bại, lần hai thành công; xác minh cấu hình được phục hồi, không cần reload. |
| `frontend/tests/booking-page.test.js` hoặc test frontend mới theo pattern hiện có | Mô phỏng điều hướng thật: trang đặt sân chờ header config; khung đủ ngưỡng thì toggle được bật; khung dưới ngưỡng thì lý do 180 phút và nút `Mời bạn bè` hiện ngay lần đầu. |

## Cách kiểm thử

1. Test hồi quy mô phỏng:
   - `GET /api/v1/match-config` lần 1 trả lỗi mạng hoặc HTTP lỗi.
   - Lần 2 trả `200` với `min_lead_minutes: 180`.
   - Sau khi header resolve, `SportBookingConfig.minLeadMinutes` là `180`; không cần gọi `location.reload()`.
2. Test điều hướng thật:
   - Mở `chi-tiet-san.html`, chọn khung đủ điều kiện, bấm **Tiếp tục** sang `dat-san.html`.
   - Không F5.
   - Khung còn `>= 180` phút: toggle tìm đối được bật ngay.
   - Khung `< 180` phút: lý do `Chỉ bật tìm đối khi còn ít nhất 3 giờ trước giờ đá` hiện ngay cùng nút `Mời bạn bè`.
3. Chạy test frontend nhỏ nhất của file liên quan, sau đó chạy `npm run test:frontend` nếu test tập trung không đủ.

## Báo cáo tái hiện

Kết quả mô phỏng:

- Số request `GET /api/v1/match-config`: 2.
- Request 1: lỗi mạng tạm thời.
- Request 2: HTTP 200, response `{ "min_lead_minutes": 180, "close_before_minutes": 120 }`.
- Giao diện tự phục hồi sau request 2, không reload.

Báo cáo browser thực tế phải ghi riêng từng request `GET /api/v1/match-config` theo thứ tự:

- số lượng request trong một lần điều hướng;
- status HTTP;
- response body hoặc lỗi mạng;
- trang nguồn và trang đích;
- có F5 hay không.

Trong lượt này, browser/CDP không kết nối được và frontend port 3100 không có listener, nên chưa ghi được request/response thực tế. Không ghi nhận kết quả mô phỏng là kết quả điều hướng thật; status/response browser thực tế cần được chụp ở lượt có server/session sẵn sàng.

## Kết quả kiểm thử

- Focused test: 22/22 đạt.
- Full frontend suite: 276/276 đạt.
- `git diff --check`: đạt.
- Browser E2E điều hướng thật: BLOCKED do môi trường browser/CDP và server frontend không sẵn sàng.

## Tiêu chí hoàn thành

- Điều hướng thật không cần F5 để toggle hoạt động với khung đủ ngưỡng.
- Khung dưới ngưỡng hiện đúng lý do và `Mời bạn bè` ngay lần đầu.
- Lần gọi đầu `match-config` thất bại, lần hai thành công: giao diện tự phục hồi.
- Test frontend liên quan đều xanh.
- Cập nhật roadmap/changelog sau khi code được duyệt và triển khai.
