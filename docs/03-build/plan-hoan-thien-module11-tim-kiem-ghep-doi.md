# Hoàn thiện Module 11 - Tìm kiếm và ghép đối

Ngày lập: 2026-12-11
Trạng thái: **Đang triển khai - chờ nghiệm thu API thật và browser E2E**

Tài liệu nguồn:
- [business-flow.md](../01-plan/business-flow.md)
- [spec.md](../02-design/spec.md)
- [kế hoạch Module 11 hiện có](./plan-module-11-tim-doi-ghep-noi-long.md)
- [kế hoạch sửa tạo request sau thanh toán](./plan-module11-payment-request-autocreate-fix.md)
- [roadmap](../04-product/roadmap.md)

## 1. Mục tiêu

Hoàn thiện luồng dữ liệu thật:

`đặt sân -> bật/tắt ghép đối -> thanh toán -> tạo đúng một match request -> người khác tham gia -> ghép thành công -> thông báo cả hai bên`

Đồng thời đổi tên điều hướng thành **Tìm kiếm**, hoàn thiện khu ghép đối trên trang chủ và trang xem tất cả phòng chờ, sửa lỗi tải danh sách tìm đối/lịch sử đặt sân và bảo đảm giao diện đồng bộ với mockup.

## 2. Kết quả khảo sát hiện tại

Đã xác nhận có code và tài liệu kế hoạch Module 11 trong worktree hiện tại:

- Backend có domain `backend/src/matchmaking/` với routes, service và repository.
- Frontend có `tim-doi-choi.html`, `frontend/matchmaking/matchmaking-api.js` và `frontend/matchmaking/matchmaking-page.js`.
- Luồng thanh toán đã có preference trên booking và tích hợp tự tạo request sau payment thành công trong transaction.
- Lịch sử đặt sân có API/renderer riêng và polling 5 giây.
- Trang chủ đã có khu `matchmakingSection`, nhưng hiện chưa tải/render card dữ liệu thật.
- Header dùng chung vẫn hiển thị tên cũ `Tìm đối & ghép kèo`.
- Trang tìm đối hiện chỉ có bộ lọc ngày và danh sách card đơn giản; chưa có đầy đủ loading/error/empty state theo yêu cầu.
- Đã có migration 011 trong worktree và kế hoạch trước đó ghi nhận đã áp dụng trên `sportbooking_test`, nhưng trạng thái runtime thực tế của server/DB phải được xác minh lại trước khi sửa hoặc test.
- Worktree hiện có nhiều thay đổi khác đã tồn tại; không được reset hoặc sửa ngoài phạm vi feature.

## 3. Bảng nguyên nhân nghi ngờ -> file liên quan -> hướng sửa

| Hạng mục | Nguyên nhân cần xác minh | File liên quan |
|---|---|---|
| Trang tìm đối báo lỗi 500/INTERNAL_ERROR | Mismatch route/query/auth/response hoặc SQL/schema/transaction; chưa xác minh Network và backend log thực tế | `frontend/matchmaking/matchmaking-api.js`, `frontend/matchmaking/matchmaking-page.js`, `tim-doi-choi.html`, `backend/src/matchmaking/matchmaking.routes.js`, `matchmaking.service.js`, `matchmaking.repository.js`, `backend/src/app.js` |
| Lịch sử báo không tải được dữ liệu | Response/filter/query/render chưa khớp hoặc query booking_slot JOIN trả thiếu dữ liệu | `frontend/booking/bookings-api.js`, `booking-history-page.js`, `lich-su-dat-san.html`, `backend/src/bookings/bookings.routes.js`, `bookings.service.js`, `bookings.repository.js` |
| Bật ghép đối bị cập nhật giữ chỗ lỗi | Payload frontend, preference saved trong booking hoặc API hold/booking chưa đồng bộ; phải tái hiện request | `frontend/dat-san.html`, `frontend/booking/booking-page.js`, `frontend/booking/bookings-api.js`, `backend/src/bookings/bookings.service.js`, `bookings.repository.js`, `backend/src/app.js` |
| Tạo request sau thanh toán trùng/thiếu | `match_preference` chưa đọc đúng, transaction/payment/creator chưa đồng bộ hoặc thiếu kiểm tra idempotency | `backend/src/bookings/bookings.service.js`, `backend/src/bookings/bookings.repository.js`, `backend/src/matchmaking/matchmaking.service.js`, `matchmaking.repository.js` |
| Trang chủ chưa có card trận thật | Khu vực đang dùng placeholder/empty cứng và chưa render API | `frontend/trangchu-user.html`, JS trang chủ tương ứng, `frontend/matchmaking/matchmaking-api.js` |
| Menu vẫn tên cũ | Header và trang static dùng nhiều nhãn cũ | `frontend/shared/header.js`, các trang user có header desktop/mobile/static, notification/admin labels liên quan |
| Thông báo ghép thành công | Join/match transaction, notification/event key, route chi tiết và toast/modal phải được đối chiếu end-to-end | `backend/src/matchmaking/matchmaking.service.js`, `matchmaking.repository.js`, `frontend/matchmaking/matchmaking-page.js`, `frontend/notifications/notifications-page.js`, `thong-bao.html` |

## 4. Phạm vi sửa

### Ưu tiên 1 - Sửa nghiệp vụ

1. Khảo sát bằng server log, Network, session/cookie và response API đang chạy.
2. Tái hiện và sửa lỗi cập nhật preference/hold khi bật ghép ngẫu nhiên hoặc theo tiêu chí.
3. Xác nhận `RANDOM` lưu mode, `CRITERIA` lưu đúng tiêu chí, tắt ghép không lưu preference.
4. Đảm bảo payment thất bại không tạo request; payment success tạo đúng một request trong cùng transaction; retry/reload không tạo trùng.
5. Sửa API/lỗi tìm đối đang phát sinh `INTERNAL_ERROR`, giữ validation và quyền backend.
6. Sửa lịch sử đặt sân theo đúng user/session, JOIN, filter trạng thái/tìm kiếm/pagination và render.
7. Đối chiếu thông báo MATCH cho A/B, event idempotency và điều hướng chi tiết.

### Ưu tiên 2 - Hoàn thiện giao diện

1. Đổi toàn bộ tên điều hướng user liên quan thành `Tìm kiếm`, giữ active state/breadcrumb/mobile menu.
2. Đổi tiêu đề ghép ở trang chủ thành **Các trận đấu đang chờ đối thủ** và mô tả theo yêu cầu.
3. Tải tối đa 4–6 request nổi bật từ API; chỉ hiển thị trạng thái còn hiệu lực và sắp đến; không render MATCHED/CANCELLED/EXPIRED.
4. Thêm carousel card thật với kích thước đều, kéo/vuốt và nút trái/phải desktop; nút xem tất cả dẫn tới trang phòng chờ.
5. Empty state đúng nội dung; error state có thử lại; không thay lỗi API bằng dữ liệu giả.
6. Hoàn thiện trang xem tất cả phòng chờ:
   - môn thể thao, khu vực/cơ sở, ngày, khung giờ, hình thức ghép, trình độ;
   - dữ liệu khu vực/cơ sở lấy API/database;
   - kết hợp bộ lọc, xóa lọc, loading/empty/error;
   - phân trang/tải thêm;
   - chi tiết và kiểm tra tham gia do backend xác nhận.
7. Đồng bộ trang tìm kiếm với mockup hiện có, responsive desktop/tablet/mobile.

### Ưu tiên 3 - Đồng bộ các trang liên quan

Kiểm tra trang chủ, header, tìm kiếm, phòng chờ, chi tiết request, đặt sân, xác nhận, thanh toán, thanh toán thành công, lịch sử, chi tiết booking, thông báo, booking detail và Admin KPI.

## 5. Files dự kiến

Chỉ ghi danh sách dự kiến; file thực tế có thể điều chỉnh sau khi khảo sát log/test.

- `frontend/shared/header.js`
- `frontend/trangchu-user.html`
- `frontend/trangchu-user.js`
- `frontend/tim-doi-choi.html`
- `frontend/matchmaking/matchmaking-api.js`
- `frontend/matchmaking/matchmaking-page.js`
- `frontend/dat-san.html`
- `frontend/booking/booking-page.js`
- `frontend/booking/bookings-api.js`
- `frontend/booking/booking-history-page.js`
- `frontend/lich-su-dat-san.html`
- `frontend/booking/booking-detail-page.js`
- `frontend/chi-tiet-don-dat-san.html`
- `frontend/notifications/notifications-page.js`
- `frontend/thong-bao.html`
- `backend/src/matchmaking/matchmaking.routes.js`
- `backend/src/matchmaking/matchmaking.service.js`
- `backend/src/matchmaking/matchmaking.repository.js`
- `backend/src/bookings/bookings.routes.js`
- `backend/src/bookings/bookings.service.js`
- `backend/src/bookings/bookings.repository.js`
- `backend/src/app.js`
- Các test frontend/backend tương ứng

Không dự kiến tạo API/bảng mới khi chức năng hiện có đã đủ; không migration nếu chưa có lý do được duyệt rõ.

## 6. Kiểm thử bắt buộc

### Backend unit/service

- Validation preference: RANDOM/CRITERIA, gender/skill/format/message.
- Tắt ghép không tạo request.
- Lead time ≥30 phút; lead time giảm vẫn xác nhận booking/payment nhưng không tạo request.
- Payment failed không tạo request.
- Payment success tạo đúng một request.
- Retry/reload không nhân bản request.
- Join đủ điều kiện, xung đột lịch, profile thiếu, format sai, hai người join cạnh tranh.
- Match chỉ tạo một mã; notification MATCH không trùng.
- WAITING_RELAX, relax một lần, deadline, cancel/expire giữ booking/payment/slot.

### API test

- Tài khoản/cookie/session hợp lệ và bắt buộc xác thực.
- Danh sách/search/filter/pagination.
- Create/join/relax/cancel response và mã lỗi thực tế.
- Lịch sử theo đúng user và filter trạng thái.
- Notification của cả A/B và điều hướng chi tiết.

### Browser E2E

- Trang chủ có dữ liệu: card nổi bật/carousel hoạt động.
- Trang chủ không dữ liệu: empty state và nút đặt sân hoạt động.
- Trang xem tất cả: filter/loading/error/empty/detail/join.
- Tìm đối: list thành công hoặc error riêng có thử lại, không thay bằng fake data.
- Đặt sân: tắt ghép/RANDOM/CRITERIA và thanh toán success/failure.
- Lịch sử: tải/filter/tìm kiếm/xem vé/hủy/đánh giá.
- Ghép success: hai tài khoản nhận thông báo, mã ghép và detail đúng.
- Hết hạn/hủy: request kết thúc, booking/payment/slot nguyên trạng.

## 7. Cấu hình và an toàn

- Chỉ chạy local: `127.0.0.1:3306/sportbooking_dev` hoặc `sportbooking_test` khi test integration đã được xác nhận.
- Không kết nối TiDB/Render.
- Không chạy migration, seed, reset, xóa dữ liệu hoặc tạo tài khoản mới trong giai đoạn hiện tại.
- Giữ `SLOT_GENERATOR_ENABLED=false`.
- Không sửa `.env`, commit, push, deploy hoặc dừng backend tự ý.
- Không reset/discard thay đổi worktree hiện có.
- Đầu ra kiểm thử phải phân biệt PASS/FAIL/BLOCKED theo dữ liệu thực.

## 8. Không thực hiện trước khi duyệt

Chưa sửa code hoặc HTML/CSS/JS, chưa chạy migration/seed/reset, chưa ghi dữ liệu test và chưa thay `.env`.
