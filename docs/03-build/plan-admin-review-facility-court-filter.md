# Kế hoạch — Gộp bộ lọc cơ sở và sân trong Quản lý đánh giá

## Mục tiêu

Thay hai bộ lọc riêng **Cơ sở** và **Sân** bằng một bộ lọc duy nhất **Cơ sở / Sân**. Bộ lọc cho phép xem tất cả đánh giá, đánh giá thuộc mọi sân của một cơ sở hoặc đánh giá của một sân cụ thể. Giữ nguyên bộ lọc số sao/trạng thái, bảng, quyền Admin và thao tác ẩn đánh giá.

## Hiện trạng

- `frontend/quan-tri-san.html` có hai select riêng cho cơ sở và sân.
- `frontend/admin/facilities-page.js` tải danh sách cơ sở, tải sân theo cơ sở được chọn và gửi `facility_id`/`court_id` cùng các bộ lọc khác tới API review Admin.
- API review hiện nhận được cả `facility_id` và `court_id`; API Admin chi tiết cơ sở trả danh sách sân. Không cần sửa API hoặc database.

## Phương án

1. Thay hai select bằng một select **Cơ sở / Sân**:
   - Mặc định: **Tất cả cơ sở và sân**.
   - Mỗi nhóm cơ sở có một lựa chọn để lọc toàn cơ sở và các lựa chọn sân con.
   - Dùng giá trị lựa chọn có phân biệt `facility:<id>` và `court:<id>` để ánh xạ rõ ràng sang bộ lọc API.
2. Tải tất cả trang cơ sở qua API hiện có, sau đó tải danh sách sân từng cơ sở bằng API chi tiết hiện có. Nếu tải dữ liệu phân cấp lỗi, hiển thị lỗi rõ ràng thay vì âm thầm bỏ thiếu lựa chọn.
3. Khi chọn tất cả, cơ sở hoặc sân, reset trang về 1 và gọi API review với bộ lọc tương ứng. Giữ nguyên số sao/trạng thái; tổng số và nút phân trang lấy từ phản hồi API mới.
4. Không đổi cấu trúc bảng, thao tác ẩn review, xác thực Admin, backend hoặc database.

## Tệp dự kiến

- `frontend/quan-tri-san.html`
- `frontend/admin/facilities-page.js`
- `frontend/tests/reviews-module.test.js`

## Kiểm thử và xác minh

- Kiểm tra cấu trúc lựa chọn với nhiều cơ sở, mỗi cơ sở có nhiều sân.
- Xác minh chọn cơ sở gửi `facility_id` và trả review của các sân thuộc cơ sở; chọn sân gửi `court_id` và chỉ trả review sân đó.
- Kết hợp số sao/trạng thái; xác minh mỗi thay đổi đặt trang về 1 và tổng số/phân trang cập nhật theo kết quả.
- Chạy test frontend liên quan và kiểm tra trên browser local bằng API mock trong bộ nhớ; không kết nối TiDB/Render hay database, không sửa `.env`, không migration/seed/reset, không commit/push/deploy.

## Điểm cần duyệt

- Dùng một select HTML với `optgroup` theo cơ sở; trong mỗi nhóm, mục cơ sở lọc toàn cơ sở và các mục sân con lọc từng sân.
- Giữ nguyên API hiện tại và chỉ sửa frontend cùng test.
