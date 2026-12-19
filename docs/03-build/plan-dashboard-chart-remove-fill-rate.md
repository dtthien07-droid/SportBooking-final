# Kế hoạch: Gỡ tỷ lệ lấp đầy khỏi tiêu đề biểu đồ dashboard

## Mục tiêu

Không hiển thị tỷ lệ lấp đầy và dòng mô tả theo ngày chơi trong thẻ biểu đồ đơn/doanh thu theo ngày tạo đơn; tiếp tục hiển thị tỷ lệ lấp đầy tại thẻ “Công suất & Sân bãi”.

## Phạm vi

1. Trong `frontend/quan-tri-tong-quan.html`, bỏ số phần trăm và dòng “Tỷ lệ lấp đầy theo ngày chơi trong kỳ” khỏi tiêu đề biểu đồ; thu gọn wrapper tiêu đề để biểu đồ giữ bố cục cân đối.
2. Giữ nguyên thẻ “Công suất & Sân bãi”, các binding `data-admin-fill-*`, JavaScript tính/hiển thị tỷ lệ, API và công thức.
3. Cập nhật `frontend/tests/admin-dashboard.test.js`: xác nhận chart card không còn tỷ lệ lấp đầy, đồng thời xác nhận binding hiển thị tỷ lệ trong thẻ công suất vẫn còn.
4. Không sửa backend, CSS, API hoặc tài liệu nghiệp vụ.

## Kiểm tra

- Chạy toàn bộ backend tests bằng `npm test` trong `backend`.
- Chạy toàn bộ frontend tests bằng `npm run test:frontend` trong `backend`.

## Giới hạn

Chỉ thay đổi giao diện và test liên quan; không commit/push.
