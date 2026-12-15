# Kế hoạch: Đồng bộ ảnh cơ sở, hồ sơ người dùng, ảnh đánh giá và chân trang

**Trạng thái:** Chờ người dùng duyệt; chưa sửa code cho các mục bên dưới  
**Phạm vi:** Thực hiện lần lượt mục 1–5 theo yêu cầu, chỉ chuyển mục sau khi mục hiện tại đạt test frontend và backend liên quan. Không commit/push.

## Khảo sát hiện trạng

- Backend là Node.js/Express, frontend HTML/CSS/JavaScript thuần, DB MySQL. Frontend truy cập DB chỉ qua API.
- Đã có hạ tầng ảnh dùng chung trong `backend/src/admin/facility-image-storage.js`: xác thực MIME/chữ ký JPG/PNG/WEBP, giới hạn 5 MB, tên UUID, lưu local dưới `infra/uploads` hoặc Cloudinary theo cấu hình. Route upload hiện chỉ dành cho Admin và chưa có API xóa file. Mở rộng hạ tầng này để avatar/ảnh đánh giá cùng dùng chung, không tạo uploader/lưu trữ thứ hai.
- API người dùng danh sách cơ sở hiện gắn `facility_images` vào `images`, nhưng chưa chuẩn hóa một `image_url` bìa từ ảnh được đánh dấu bìa; trường `image_url` cũ được trả nguyên trạng. API danh sách Admin cơ sở hiện không chọn `image_url` hay `facility_images`, do đó bảng admin không có URL để hiển thị và rơi về icon mặc định.
- Hồ sơ lưu giới tính/trình độ tại `users.gender` và `users.skill_level`. API Admin danh sách người dùng hiện không SELECT hai cột này; giao diện Admin luôn ghi “Giới tính / trình độ: —”. Form đăng ký hiện đã có radio giới tính và trình độ nhưng mặc định chọn Nam/Trung bình; backend đăng ký đã hỗ trợ các enum và lưu vào đúng các cột trên.
- Trang hồ sơ tự dựng chữ cái đầu trong avatar; header cũng tự dựng vòng tròn chữ cái. API profile chưa có `avatar_url`. Các màn booking, matchmaking, đánh giá cần bổ sung URL qua các API hiện tại và hiển thị bằng helper chung.
- Review hiện đã hỗ trợ tạo/sửa/ẩn danh/ẩn đánh giá; API công khai chỉ trả review `VISIBLE`, nhưng chưa có bảng hay xử lý ảnh. Giao dịch tạo review hiện khóa booking và kiểm tra chủ đơn, trạng thái `COMPLETED`, một review mỗi booking.
- Dòng chân trang yêu cầu bỏ nằm trực tiếp trong `profile/profile.html`, có class riêng `profile-footer`; shared footer ở các trang khác được mount qua `shared/footer.js`. Sẽ chỉ bỏ markup/class của riêng trang hồ sơ và giữ nguyên footer dùng chung.
- Migration mới nhất là 015. Dự kiến migration cộng thêm `016` (avatar URL, mặc định `NULL`) và `017` (bảng `review_images` có khóa ngoại cascade theo review). Hai migration chỉ thêm dữ liệu/schema, không xóa/sửa dữ liệu cũ và phải chạy lặp an toàn.
- Worktree hiện có nhiều thay đổi chưa commit, gồm các thay đổi Admin cơ sở/ảnh và chỉnh sửa sẵn trong roadmap/changelog. Sẽ giữ nguyên, không hoàn nguyên; chỉ ghép cập nhật liên quan vào đúng hai tài liệu cuối mỗi mục.

## Kế hoạch triển khai và cổng kiểm thử

### Mục 1 — Ảnh bìa cơ sở đồng bộ

- Tạo một quy tắc/hàm chọn bìa dùng xuyên API: ảnh `is_cover` trong `facility_images`; nếu không có thì `facilities.image_url`; nếu không có thì placeholder phía giao diện. Trả URL đã chuẩn hóa từ API user và admin.
- Bổ sung ảnh bìa cho API danh sách admin, sửa form/preview và renderer bảng admin để tất cả dùng cùng URL; cập nhật giao diện ngay sau mutation bằng refetch/sự kiện hiện có và giữ polling/refetch cho màn user.
- Đặt thumbnail `object-fit: cover`; xử lý `error` để hiện placeholder; xóa/thay/sắp xếp ảnh giữ đúng bìa và không làm ảnh cũ còn là bìa.
- Thêm hồi quy kiểm tra cùng URL ở bảng admin, API user và preview; khi xóa bìa chọn ảnh kế tiếp hoặc placeholder.
- **Cổng test:** `npm --prefix backend run test:frontend` và test backend liên quan đến Admin facilities/facilities repository/service. Chỉ qua khi cả hai chạy xong mới sang mục 2.

### Mục 2 — Quản lý người dùng, ánh xạ hồ sơ

- Trả `gender`, `skill_level` và `avatar_url` từ API Admin; hiển thị dòng tên, mã `#ID`, số điện thoại (nếu thiếu ghi “Chưa cập nhật”), email tách riêng. Giữ nguyên khóa/mở khóa, tìm kiếm/lọc và polling.
- Dùng chung bộ ánh xạ enum → tiếng Việt trong hồ sơ và danh sách Admin; bổ sung trường giới tính/trình độ cho xuất Excel để khớp UI. Giá trị trống/null hiển thị “Chưa cập nhật”; không backfill hoặc tự đặt giá trị cho user cũ.
- Form đăng ký hiện đã thu thập hai trường nhưng đang mặc định Nam/Trung bình; đổi thành không chọn sẵn, thêm lựa chọn “Chưa cập nhật”, gửi `null` nếu để trống. Backend tiếp tục validate và ghi đúng cột.
- Thêm hồi quy API/UI/Excel cho từng enum và null, xác nhận Admin lấy thay đổi từ cùng nguồn hồ sơ khi polling.
- **Cổng test:** frontend và backend auth/profile/admin-export/admin integration có liên quan; chỉ chuyển mục khi đạt.

### Mục 3 — Ảnh đại diện

- Thêm migration `016` để thêm `users.avatar_url` kiểu phù hợp, nullable, mặc định `NULL`; script kiểm tra/áp dụng lặp an toàn. Không cập nhật dữ liệu cũ.
- Mở rộng `facility-image-storage.js` để hỗ trợ loại ảnh avatar bằng cùng xác thực bytes/MIME, giới hạn và cơ chế local/Cloudinary. Thêm upload/xóa có xác thực, chỉ thao tác với user đăng nhập; đổi file thì xóa file cũ sau khi lưu URL mới thành công. Không trả đường dẫn lưu nội bộ.
- Bổ sung chọn/drag-drop/camera, preview, tiến trình, nút Đổi ảnh/Xóa ảnh, thông báo tiếng Việt, validate frontend, trạng thái loading và khóa nút khi đang tải.
- Tạo helper hiển thị avatar chung (ảnh lỗi quay về chữ cái đầu); áp dụng cho header, hồ sơ, Admin users, chủ đơn booking, người đánh giá không ẩn danh và Tìm đối/Ghép kèo. Ẩn avatar tuyệt đối với review ẩn danh. Cập nhật phiên/profile hiện tại ngay; các tab/màn còn lại đọc lại từ API/polling.
- Test file hợp lệ/sai MIME/chữ ký/quá dung lượng, quyền sở hữu, xóa/thay, API không lộ đường dẫn nội bộ, helper ảnh lỗi, các màn dùng avatar và review ẩn danh.
- **Cổng test:** frontend và backend profile/auth/admin/booking/review/matchmaking liên quan; chỉ chuyển mục khi đạt.

### Mục 4 — Ảnh trong đánh giá

- Thêm migration `017` tạo `review_images` (`id`, `review_id`, `url`, `sort_order`, `created_at`), FK cascade khi xóa review, index cần thiết; migration idempotent và không sửa review cũ.
- Mở rộng cùng upload storage, tối đa **3 ảnh/review**, kiểm tra file bằng MIME và chữ ký bytes ở client/server, mỗi ảnh tối đa 5 MB; upload lỗi phải báo rõ, không ghi nhận thành công giả.
- Thêm upload ảnh tùy chọn cho review tạo/sửa hiện có; giới hạn theo tổng ảnh sau sửa, preview/xóa từng ảnh/tiến trình, ghi nhận URL chỉ với review của chủ booking. Giữ nguyên kiểm tra booking `COMPLETED`, quyền sở hữu và một review/booking.
- API công khai chỉ trả ảnh của review `VISIBLE`; API Admin có ảnh cho mọi trạng thái. Ẩn/hiện đánh giá không xóa ảnh. Hiển thị lưới và xem ảnh lớn ở trang chi tiết sân/Admin; ảnh ẩn danh không kèm tên, avatar hay metadata định danh.
- Thêm dòng nhắc riêng tư dưới vùng tải ảnh. Test có/không ảnh, quá 3, sai file/dung lượng, booking không thuộc user, review bị ẩn không xuất hiện ở API user, ảnh hiện đúng ở user/Admin.
- **Cổng test:** frontend và backend reviews/upload/database liên quan; chỉ chuyển mục khi đạt.

### Mục 5 — Bỏ dòng chân trang riêng trên hồ sơ

- Xóa footer có class `profile-footer` và điều chỉnh khoảng cách cuối nội dung nếu cần để không dư khoảng trống/thanh cuộn; không sửa `shared/footer.js` hoặc footer trang khác.
- Test xác nhận chỉ trang hồ sơ không còn dòng chữ, shared footer các trang khác không đổi, layout cuối trang gọn.
- **Cổng test:** `npm --prefix backend run test:frontend` và bất kỳ backend test liên quan nào (dự kiến không cần backend change).

## Migration và môi trường

- Tạo script áp dụng/xác minh migrations 016–017, chỉ cho phép DB local đã duyệt và chạy trước trên `sportbooking_test`; kiểm tra schema và hành vi test/integration tại DB này.
- Chỉ áp dụng lên `sportbooking_dev` sau khi tạo backup bằng `mysqldump` vào `infra/backups` (không đưa backup vào git), xác nhận backend `.env` trỏ đúng DB local và kiểm tra file backup tồn tại. Báo rõ DB nào đã cập nhật. Không chạy trên Render/production.
- Cloudinary sử dụng các biến môi trường sẵn theo hạ tầng hiện có; không thêm key giả. Nếu môi trường production chưa cấu hình, API phải trả lỗi tiếng Việt, không giả thành công. Không in giá trị bí mật trong log/báo cáo.

## Hoàn tất và báo cáo

- Sau từng mục chạy đúng cổng test; với test sửa bug, chạy test mới trước khi sửa để ghi nhận FAIL, sau đó PASS sau sửa.
- Cuối cùng chạy `git diff --check`; cập nhật roadmap/changelog mà không ghi đè các chỉnh sửa đã có. Không commit/push.
- Báo cáo nguyên nhân gốc mục 1 và 2b, file thay đổi, migration/bảng/cột và DB đã áp dụng, biến môi trường, số test pass/fail (kèm test fail trước sửa), các phần chưa làm/chưa kiểm, cùng checklist kiểm tay local và Render. Không tuyên bố kiểm Render nếu chưa thực hiện.
