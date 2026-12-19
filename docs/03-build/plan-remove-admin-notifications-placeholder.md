# Kế hoạch: Xóa placeholder Thông báo quản trị

## Mục tiêu

Xóa hoàn toàn khối “Thông báo quản trị” khỏi dashboard admin mà không thay đổi số liệu, nghiệp vụ hoặc dữ liệu dashboard còn lại.

## Phạm vi thực hiện

1. Xóa markup hai thẻ “Yêu cầu xử lý” và “Cảnh báo sân bãi”, cùng badge “Sắp có” thuộc khối này, trong `frontend/quan-tri-tong-quan.html`.
2. Chuyển lưới chứa thẻ “Top sân theo lượt đặt trong kỳ” sang một cột toàn chiều ngang để không còn ô trống.
3. Xóa CSS `.admin-main--mockup .admin-mockup-soon` chỉ phục vụ badge của khối đã xóa. Giữ nguyên các cơ chế “Sắp có” độc lập ở nơi khác.
4. Không sửa JavaScript hoặc backend: hiện không có render JavaScript hay field dashboard nào chỉ phục vụ khối placeholder.
5. Thêm kiểm thử frontend xác nhận khối không còn, lưới hàng Top sân chỉ có một cột, và nội dung tìm đối/ghép kèo vẫn giữ nguyên.

## Kiểm tra

- Chạy toàn bộ test backend bằng `npm test` trong `backend`.
- Chạy toàn bộ test frontend bằng `npm run test:frontend` trong `backend`.
- Rà soát lại các từ khóa để xác nhận không còn placeholder trong dashboard; liệt kê các badge “Sắp có” độc lập còn lại.

## Giới hạn

Không commit/push; không thay đổi logic hoặc dữ liệu đơn, doanh thu, công suất, tìm đối.
