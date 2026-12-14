# Kế hoạch — L1–L3 trang Điều khoản và Chính sách

## Phạm vi

- Chỉ sửa frontend cho L1–L3; không sửa backend, schema, mockups hoặc hotline.
- Giữ nguyên các thay đổi chưa commit hiện có trong worktree và tích hợp trên trạng thái hiện tại.
- Không điều chỉnh nội dung pháp lý theo mockup nếu mâu thuẫn với yêu cầu này.

## Cách thực hiện

### L1 — Header và popup đọc văn bản

- Thay header tĩnh của Điều khoản và Chính sách bằng header dùng chung, để khách chưa đăng nhập không thấy khối tài khoản giả; tài khoản đăng nhập dùng đúng tên và vai trò đang được header chung cung cấp.
- Cấu hình iframe đọc văn bản để chỉ hiển thị nội dung văn bản, không lặp header/footer bên trong popup; giữ tiêu đề popup và nút Đóng.

### L2 — Quay lại và bảo toàn dữ liệu đăng ký

- Thêm nút Quay lại trên cả hai trang; ưu tiên lịch sử cùng origin, còn mở trực tiếp hoặc có referrer ngoài hệ thống thì điều hướng về trang chủ phù hợp trạng thái đăng nhập.
- Không phá vỡ điều hướng qua lại giữa hai văn bản pháp lý.
- Bảo toàn dữ liệu biểu mẫu đăng ký khi mở/đóng trình đọc hoặc rời trang rồi quay lại; không lưu mật khẩu vào cơ chế lưu trạng thái.

### L3 — Footer và menu

- Gỡ mục “Hỗ trợ khách hàng · Sắp có” khỏi footer/menu dùng chung và mọi bản footer tĩnh có liên quan; loại bỏ separator không còn cần thiết.
- Giữ nguyên số hotline và các mục “Sắp có” không thuộc yêu cầu.

## File dự kiến

- Sửa các trang `frontend/dieu-khoan.html` và `frontend/chinh-sach-bao-mat.html`.
- Sửa phần liên quan trong `frontend/shared/header.js`, `frontend/shared/footer.js`, `frontend/shared/app.js` và `frontend/shared/legal-consent.js`/CSS nếu cần.
- Thêm hoặc cập nhật test frontend tập trung tại `frontend/tests/legal-pages.test.js` và `frontend/tests/legal-consent.test.js`.

## Kiểm thử

- Bổ sung test cho header khách/đã đăng nhập, nội dung popup không lồng header/footer, quay lại với lịch sử cùng origin và fallback guest/user, chuyển qua lại hai trang, giữ dữ liệu đăng ký nhưng không lưu mật khẩu, và footer/menu không còn mục hỗ trợ hay dấu phân cách thừa.
- Chạy `npm run test:frontend` từ `backend/` (tương đương `npm test -- --frontend`).
- Kiểm tra diff chỉ gồm L1–L3 và test liên quan; không sửa backend, schema, mockups hoặc hotline.
