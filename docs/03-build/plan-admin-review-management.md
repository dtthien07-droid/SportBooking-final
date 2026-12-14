# Kế hoạch — Quản lý đánh giá trong Admin

## Mục tiêu

Thêm mục con **Quản lý đánh giá** bên dưới **Cơ sở & Sân**. Khi chọn mục con, nội dung trên trang Admin hiện tại chuyển sang danh sách đánh giá; chọn **Cơ sở & Sân** sẽ trở lại màn hình hiện tại với nguyên bộ lọc, thống kê, bảng và thao tác đang có. Không thêm trang HTML hoặc mục sidebar cấp cao nhất.

Danh sách cho phép lọc theo cơ sở, sân và số sao; hiển thị sân, số sao, nhận xét, ngày đánh giá và tên hiển thị. Không trả hoặc hiển thị email/số điện thoại; review ẩn danh phải hiện **Người chơi ẩn danh**. Có phân trang. Admin chỉ được xem và tiếp tục dùng thao tác ẩn review hiện có; không có thao tác sửa rating/nhận xét thay người dùng.

## Hiện trạng khảo sát

- `frontend/admin/admin-shell.js` dựng các mục sidebar dùng chung; hiện **Cơ sở & Sân** là mục cấp cao nhất.
- `frontend/quan-tri-san.html` và `frontend/admin/facilities-page.js` là trang quản lý cơ sở/sân hiện tại. Trang có lớp xác thực Admin và đã dùng API thay vì truy cập database.
- Trong thay đổi chưa commit ở worktree, `frontend/quan-tri.html` đang chứa bảng review và `frontend/admin/admin-page.js` tải danh sách review cùng thao tác ẩn. Chuyển chức năng này sang màn hình con trong trang Cơ sở & Sân để không để review thành một mục cấp cao nhất hoặc lẫn trong trang đơn đặt sân.
- API `GET /api/v1/admin/reviews` hiện đã yêu cầu `requireAuth` và `requireAdmin`, hỗ trợ lọc sân, rating, trạng thái và phân trang; chưa lọc cơ sở. Kết quả hiện chưa thay tên reviewer ẩn danh bằng nhãn ẩn danh.
- Quy tắc business-flow cho phép Admin xem/ẩn review; nội dung review chỉ do chủ review tạo/sửa. Không cần migration hoặc sửa dữ liệu.

## Phạm vi thay đổi dự kiến

1. **Sidebar và chuyển màn hình**
   - Thêm mục con trực tiếp bên dưới **Cơ sở & Sân** trong `frontend/admin/admin-shell.js`.
   - Điều hướng qua trạng thái URL trên `quan-tri-san.html`; không tạo HTML page mới.
   - Bổ sung vùng review riêng và chuyển đổi hiển thị giữa vùng review và vùng cơ sở/sân trong `frontend/quan-tri-san.html` / `frontend/admin/facilities-page.js`.
   - Giữ nguyên DOM và hành vi của bộ lọc, thống kê, bảng và thao tác cơ sở/sân; điều hướng giữa hai màn hình không làm mất trạng thái cơ sở/sân trong phiên hiện tại.
   - Bổ sung CSS tối thiểu cho mục con và responsive nếu cần, theo quy tắc hiện có trong `frontend/admin/admin.css`.
   - Dời phần bảng review/logic tải review đang có khỏi trang đơn đặt sân sang màn hình mới, giữ chức năng ẩn review hiện tại nhưng không thêm chức năng sửa review.

2. **API và quyền**
   - Mở rộng `GET /api/v1/admin/reviews` để nhận `facility_id`, phối hợp với `court_id`, `rating`, trạng thái và phân trang hiện có.
   - Kết quả Admin trả nhãn **Người chơi ẩn danh** khi `is_anonymous` bật; không trả email hoặc số điện thoại.
   - Tiếp tục dùng `requireAuth` + `requireAdmin`; không thêm endpoint cho sửa nội dung review.
   - Tận dụng danh sách cơ sở/sân và API review hiện có; frontend chỉ gọi API, backend là nơi lọc và xác thực quyền.

3. **Kiểm thử**
   - Backend: lọc đúng theo cơ sở/sân/rating, phân trang, tên hiển thị ẩn danh, không lộ thông tin liên hệ; người chưa đăng nhập và user thường không truy cập API Admin.
   - Frontend: sidebar có mục con đúng vị trí, chuyển qua lại hai màn hình, bộ lọc/thống kê/bảng cơ sở vẫn hiện nguyên trạng; chọn cơ sở/sân/rating và phân trang review; không render trường liên hệ hoặc control sửa review.
   - Chạy các test backend/frontend có liên quan trước; không reset/seed database, không chạy migration, không sửa `.env`, không kết nối TiDB/Render, không commit/push/deploy.

## Tệp dự kiến

- `frontend/admin/admin-shell.js`
- `frontend/admin/admin.css`
- `frontend/quan-tri-san.html`
- `frontend/admin/facilities-page.js`
- `frontend/quan-tri.html`
- `frontend/admin/admin-page.js`
- `frontend/reviews/reviews-api.js`
- `backend/src/reviews/reviews.service.js`
- `backend/src/reviews/reviews.repository.js`
- Các test review/Admin liên quan trong `frontend/tests/` và `backend/tests/`, gồm `backend/tests/reviews.routes.test.js` để xác minh 401/403/200 mà không kết nối DB

## Trình tự

1. Cập nhật shell/sidebar để hỗ trợ mục con và route cùng trang.
2. Thêm vùng review cùng lọc/phân trang vào trang Cơ sở & Sân, giữ nguyên vùng cơ sở hiện tại.
3. Bổ sung lọc cơ sở và ẩn danh an toàn trong API Admin hiện có.
4. Chuyển UI review hiện có khỏi trang đơn đặt sân, không làm mất thao tác ẩn review.
5. Viết/cập nhật test cho UI, API, phân quyền và chuyển đổi màn hình.
6. Chạy test liên quan và báo kết quả; xác minh luồng Admin và user thường bằng test, không truy cập hệ thống ngoài local.

## Điểm cần duyệt

- Dùng `?view=reviews` trên `/quan-tri-san.html` để chuyển màn hình; URL mặc định vẫn mở trang Cơ sở & Sân.
- Giữ hành động **Ẩn đánh giá** hiện có theo quy tắc business-flow, nhưng danh sách không có chức năng sửa nội dung, rating hoặc tên người đánh giá.
