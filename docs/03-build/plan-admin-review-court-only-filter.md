# Kế hoạch — Danh sách sân phẳng trong bộ lọc Quản lý đánh giá

## Mục tiêu

Đổi bộ lọc hiện tại từ cấu trúc phân cấp cơ sở/sân thành một danh sách phẳng gồm đúng một lựa chọn **Tất cả cơ sở** và từng sân riêng biệt. Danh sách lấy động từ API Admin hiện có; dùng ID sân để lọc và không thay đổi nội dung đánh giá, API hoặc database.

## Hiện trạng đã khảo sát

- `frontend/quan-tri-san.html` có một select `Cơ sở / Sân`, hiện đang render lựa chọn cơ sở và các sân con theo `optgroup`.
- `frontend/admin/facilities-page.js` tải tất cả cơ sở qua `GET /api/v1/admin/facilities`, sau đó lấy sân qua `GET /api/v1/admin/facilities/{id}`. API chi tiết trả mọi sân thuộc cơ sở, bao gồm cả sân ngừng hoạt động.
- API `GET /api/v1/admin/reviews` đã hỗ trợ `court_id`, `rating` và `status`; không cần thêm API hoặc truy vấn frontend tới database.
- Danh sách lựa chọn hiện chỉ tải lần đầu. Mở lại màn hình đánh giá không bắt buộc làm mới, nên dữ liệu có thể cũ sau khi thêm/đổi tên sân.
- Route danh sách và chi tiết cơ sở yêu cầu xác thực và quyền ADMIN.

## Phương án

1. Giữ một select duy nhất; dùng lựa chọn rỗng cho **Tất cả cơ sở**, sau đó thêm từng sân thành option phẳng, không dùng `optgroup` hay option cơ sở lặp lại.
2. Tạo option từ response API hiện có, không hardcode tên sân. Dùng chuỗi ID sân làm `value`; loại trùng bằng ID, không dựa trên tên.
3. Giữ các sân đang tồn tại dù bị tạm khóa vì API chi tiết trả cả sân không hoạt động; có thể đánh dấu trạng thái tạm khóa trong nhãn. Không thao tác xóa/sửa đánh giá khi sân bị xóa hoặc ngừng hoạt động.
4. Làm mới danh sách sân mỗi khi Admin mở màn hình đánh giá. Giữ lựa chọn sân nếu ID còn tồn tại; nếu không còn, trở về **Tất cả cơ sở**. Việc này cập nhật sân mới/đổi tên/ngừng hoạt động mà không yêu cầu sửa code.
5. Khi chọn **Tất cả cơ sở**, gọi API không có `court_id`; khi chọn sân, gửi đúng ID qua `court_id`. Giữ lọc sao/trạng thái; mỗi lần đổi bộ lọc đặt trang về 1 và cập nhật danh sách, tổng số cùng phân trang theo response.
6. Giữ nguyên quyền Admin, bảng, thống kê, trạng thái rỗng/lỗi và thao tác ẩn review. Chỉ cập nhật test giao diện, changelog và ghi chú roadmap liên quan.

## Tệp dự kiến

- `frontend/quan-tri-san.html`
- `frontend/admin/facilities-page.js`
- `frontend/tests/reviews-module.test.js`
- `docs/04-product/changelog.md`
- `docs/04-product/roadmap.md`

## Kiểm thử và xác minh

- Test cấu trúc select: đúng một option **Tất cả cơ sở**, không có nhóm/option cơ sở phụ; option sân duy nhất theo ID, giá trị là ID.
- Browser trên trang Admin local với API hiện có: xác minh 29 sân riêng biệt và một option **Tất cả cơ sở**; kiểm tra API request/response cho lựa chọn tất cả và từng sân, kể cả sân không có review.
- Kết hợp số sao/trạng thái, xác minh `court_id`, tổng số, trạng thái rỗng và phân trang; đổi bộ lọc sau khi sang trang khác phải về trang 1.
- Với API mock trong browser, thay đổi danh sách giữa hai lần mở màn hình (thêm ID mới, đổi tên, tạm khóa và bỏ một sân) để xác minh danh sách tự cập nhật, không trùng ID và không cần sửa code. Không thay đổi dữ liệu sân/review thật để kiểm thử.
- Chạy test frontend liên quan, `node --check` và `git diff --check`.
- Chỉ dùng SportBooking-final local; không kết nối TiDB/Render; không sửa `.env`, không migration/seed/reset, không commit/push/deploy.

## Chờ duyệt

Chưa sửa code. Chỉ bắt đầu triển khai sau khi kế hoạch này được duyệt.
