# Kế hoạch — Gỡ nút In/Chia sẻ/PDF đơn và vé

## Phạm vi đã rà soát

- Giao diện thật có các nút giả cần gỡ: `frontend/chi-tiet-don-dat-san.html` (In đơn, Chia sẻ, Tải Hóa Đơn / Vé (PDF)) và `frontend/ve-dien-tu.html` (In vé, Chia sẻ, Tải PDF).
- Hai mockup tương ứng còn thể hiện các nút này: `docs/02-design/mockups/chi-tiet-don-dat-san.html` và `docs/02-design/mockups/ve-dien-tu.html`.
- Không thấy các nút này ở Admin Đơn đặt sân, trang thanh toán hoặc mẫu email/thông báo. Không thấy endpoint backend in/PDF.
- `dat-san-thanh-cong.html` có chia sẻ mời bạn đang hoạt động, khác với nút giả ở chi tiết đơn/vé; giữ nguyên. Giữ các nhãn “Sắp có” khác.
- Các mockup `dat-san-thanh-cong.html` và `xac-nhan-dat-san.html` có ví dụ PDF/in vé hoặc chia sẻ mời bạn; không phải nút “Sắp có” bị vô hiệu hóa trong yêu cầu nên giữ nguyên. `chi-tiet-san.html` cũng có nút Chia sẻ riêng.

## Thay đổi dự kiến

1. Xóa ba nút giả và markup điều khiển riêng của chúng khỏi hai trang giao diện và hai mockup tương ứng; không thay đổi QR, thông tin thanh toán, hủy đơn, tiếp tục thanh toán, xem vé, Live Radar hay chức năng chia sẻ khác.
2. Chỉ bỏ CSS/JS nếu tìm thấy phần dành riêng và không được dùng chỗ khác. Không thay đổi backend hoặc database.
3. Cập nhật test frontend để xác nhận không còn nút giả, đồng thời giữ các kiểm tra QR và hành động nghiệp vụ hiện có.
4. Cập nhật `docs/04-product/changelog.md`; chỉ cập nhật roadmap nếu đã có mục in/chia sẻ/PDF cần chuyển sang “Hướng phát triển”.

## Kiểm chứng sau khi được duyệt

- `npm --prefix backend run test:frontend`
- `npm --prefix backend test` (không có endpoint backend riêng cho PDF/in để chạy test mục tiêu)
- Rà soát lại các chuỗi và các trang được nêu trong phạm vi; xác nhận QR, khối thanh toán, Hủy đơn và Thanh toán còn nguyên.
- `git diff --check`
- Kiểm tra bố cục desktop/màn hình hẹp bằng trình duyệt nếu môi trường cho phép; phần này chưa được xác nhận.
