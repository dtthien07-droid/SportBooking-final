# Kế hoạch — Xử lý hết hạn giữ chỗ trên trang thanh toán

## Phạm vi

Chỉ cập nhật giao diện trang thanh toán cho thời điểm giữ chỗ hết hạn. Không thay đổi backend, schema, API hoặc luồng thanh toán khi đơn còn thời gian.

## Căn cứ nghiệp vụ

- Business flow quy định đơn `PENDING` hết hạn chuyển thành `EXPIRED`; slot được trả về `AVAILABLE` và thông báo được tạo. Thanh toán thành công chuyển đơn sang `CONFIRMED`.
- Đặc tả quy định frontend không tự cập nhật trạng thái thanh toán; trạng thái phải được đọc từ API. API thanh toán trả `410` khi lock hết hạn.
- Người dùng yêu cầu lúc đồng hồ về `00:00` phải hỏi lại server; chỉ xử lý hết hạn khi đơn chưa thanh toán. Nếu đơn đã thanh toán, giữ điều hướng thành công.

## Dự kiến thay đổi

1. `frontend/booking/payment-page.js`
   - Khi countdown chạm `00:00`, dừng timer và đọc lại booking bằng API hiện có.
   - Nếu booking đã `CONFIRMED` hoặc payment là `PAID`, chuyển tiếp theo luồng thành công hiện có.
   - Nếu server xác nhận đơn chưa thanh toán và đã hết hạn (trạng thái `EXPIRED`, hoặc `PENDING` chưa thanh toán tại deadline), khóa submit/phương thức, ẩn QR, đổi nhãn trạng thái, hiện thông báo và countdown 5 giây.
   - Nút “Về trang chủ ngay” và hết countdown đều dùng `location.replace('/trangchu-user.html')`.
   - Khi mở lại URL của booking `EXPIRED` chưa thanh toán, hiển thị cùng trạng thái hết hạn; booking đã thanh toán vẫn giữ luồng thành công.
   - Nếu không lấy được trạng thái server, không giả định đơn hết hạn; hiển thị lỗi trong trang và không bắt đầu chuyển hướng tự động.
2. `frontend/thanh-toan.html` và có thể `frontend/booking/payment.css`
   - Bổ sung thông báo hết hạn có đếm ngược và nút về trang chủ ngay; giữ thông báo trong trang, không dùng `alert`.
   - Chỉ chỉnh markup/style cần thiết cho trạng thái hết hạn.
3. `frontend/tests/payment-page.test.js`
   - Bổ sung kiểm thử countdown hết hạn với booking chưa thanh toán, booking đã thanh toán, mở lại booking hết hạn, phản hồi API lỗi, khóa phương thức/nút, ẩn QR và điều hướng sau 5 giây/nút bấm.
   - Dùng timer có thể điều khiển trong test để xác minh chính xác mốc `00:00` và 5 giây.
4. Sau khi kiểm thử đạt, cập nhật `docs/04-product/roadmap.md` và `docs/04-product/changelog.md` theo yêu cầu nghiệm thu local.

## Kiểm chứng

- Chạy `npm test -- --frontend` trong `backend/` (script frontend hiện được khai báo tại `backend/package.json`).
- Xác nhận không có thay đổi backend/schema và `git diff --check` đạt.

## Ghi chú về trạng thái roadmap

- Trước khi duyệt, roadmap còn ghi một số tiêu chí Module 4 chưa được xác nhận riêng. Người dùng chọn đánh dấu Module 4 **Hoàn thành (local)** sau khi xử lý 4.8; các mục 4.1–4.3 và phần hiển thị lock cho người khác ở 4.7 vẫn được ghi riêng là chưa xác nhận.

## Quyết định

- Người dùng duyệt kế hoạch và yêu cầu đánh dấu Module 4 **Hoàn thành (local)** sau khi hoàn tất tiêu chí 4.8.
- Các mục 4.1–4.3 và phần hiển thị lock cho người khác ở 4.7 vẫn được ghi riêng là chưa xác nhận; không đánh dấu các kiểm tra này hoàn tất khi chưa có bằng chứng.
