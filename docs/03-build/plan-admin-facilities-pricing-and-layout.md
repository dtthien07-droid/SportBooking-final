# Kế hoạch: Hoàn thiện trang quản trị cơ sở, giá và bố cục

**Trạng thái:** Đã duyệt; đang triển khai  
**Phạm vi:** Sáu mục theo thứ tự yêu cầu; sau mỗi mục chạy test liên quan rồi mới chuyển mục kế tiếp. Không commit/push.

## Khảo sát hiện trạng

- Frontend dùng HTML/CSS/JavaScript thuần; backend Node.js/Express; dữ liệu MySQL. Frontend gọi REST API, không truy cập DB.
- Năm màn admin có polling 5 giây, ETag/304 và sự kiện `admin-data-changed`; API mutation hiện xóa cache GET và phát sự kiện để màn đang mở refetch.
- Quản lý cơ sở đã có API CRUD, form/drawer chức năng, kiểm tra stale data, audit, tạo sân con và khung giờ ban đầu. Phần đầu trang còn nút mockup “Sắp có” riêng; sẽ nối nút này vào luồng đang dùng thay vì tạo luồng song song.
- Chưa có xử lý upload ảnh hay lưu trữ file. Backend đang phục vụ tĩnh `frontend/`; local có thể phục vụ thư mục upload riêng. Bản Render không nên phụ thuộc ổ đĩa ứng dụng tạm.
- `facilities.latitude` và `facilities.longitude` đã có trong migration cơ sở; API người dùng đã trả tọa độ và trang chi tiết/tìm sân đã dùng tọa độ để tạo liên kết Google Maps. Admin hiện chưa lưu/biên tập tọa độ đầy đủ. Chưa thấy tích hợp bản đồ/geocoding trong admin.
- Chỉnh giá hiện cập nhật `courts.price_normal/price_peak` và khung tương lai trạng thái `AVAILABLE` trong transaction; giữ nguyên khung đã giữ/đặt. Giá đơn đã chụp vào `booking_slots.price_at_booking`, tổng đơn vào `bookings.total_amount`, doanh thu/hoàn tiền đọc từ payment.
- Migrations hiện nằm trong `infra/database/migrations`; phiên bản mới nhất là 013. Test chạy qua `backend/run-tests.js`; repository không có `package.json` ở root nên lệnh tương đương cho frontend là `npm --prefix backend run test:frontend` (hoặc `npm --prefix backend test -- --frontend`).
- Worktree đã có chỉnh sửa trước đó trong `docs/04-product/roadmap.md` và `changelog.md`; sẽ giữ nguyên và chỉ ghép các dòng liên quan khi cập nhật tài liệu.

## Phạm vi triển khai theo thứ tự

### 1. Dashboard — chuyển nút xuất Excel

- Kiểm tra cấu trúc toolbar hiện tại trên desktop và breakpoint hẹp; chỉnh markup/CSS tối thiểu để export nằm cùng hàng, cùng chiều cao với cụm kỳ thống kê và tự xuống hàng gọn khi thiếu chỗ.
- Không sửa hàm export, tham số kỳ, endpoint hay định dạng/tên file.
- Test frontend: vị trí cấu trúc, responsive rules, handler và ba kỳ `today`/`7d`/`30d`.

### 2. Danh sách đặt sân — căn toolbar

- Chỉnh vùng kỳ thống kê, tải lại, xuất Excel thành một hàng flex căn đáy với khoảng cách thống nhất; label không làm select/nút lệch hàng; control cao khoảng 44px.
- Không đổi bộ lọc, refresh/polling hoặc export.
- Test frontend: markup/CSS cho alignment và xác nhận ba control/handler hiện tại còn nguyên.

### 3. Quản lý người dùng — bỏ nút tạo user giả

- Xóa nút disabled “Thêm người dùng mới · Sắp có” khỏi giao diện; chỉ bỏ code liên quan nếu xác minh không dùng chỗ khác.
- Giữ nguyên export, xem hồ sơ và khóa/mở khóa. Thêm chính xác hướng phát triển “Admin tạo tài khoản chủ sân/nhân viên” vào roadmap.
- Test frontend: không còn nút giả; export và hành động khóa/mở khóa vẫn hiện diện. Cập nhật changelog cho thay đổi.

### 4. Bật thêm cơ sở/sân

- Nối nút đầu trang đang disabled vào drawer CRUD hiện có; dùng chung luồng validate và form với sửa cơ sở. Khi tạo, gửi cơ sở và ít nhất một sân con trong API hiện có, tạo slot theo quy tắc hiện tại.
- Bắt buộc tên, địa chỉ, hotline hợp lệ, giờ mở nhỏ hơn giờ đóng, ít nhất một sân con; bổ sung kiểm tra trùng tên cơ sở cùng địa chỉ trong backend, transaction và thông báo tiếng Việt.
- Cập nhật danh sách/thống kê ngay sau API thành công; không báo thành công nếu refetch thất bại. Giữ nguyên dữ liệu form nếu API lỗi.
- Test frontend và backend: thiếu trường, hotline sai, giờ sai, không có sân, trùng tên+địa chỉ, tạo hợp lệ/atomic và số liệu cập nhật.

### 5. CRUD nâng cao, preview, ảnh, bản đồ và đồng bộ tức thì

- Giữ chung drawer/form cho tạo và sửa, có thể thêm sân con; sau thao tác mutation cập nhật màn hiện tại và phát sự kiện refetch cho màn admin khác. Người dùng tiếp tục nhận dữ liệu qua API/polling hiện có. Xóa luôn cần xác nhận.
- **Quy tắc xóa đã chốt:** giữ nguồn sự thật `business-flow.md`; cơ sở/sân có bất kỳ lịch sử booking nào đều không được xóa, không chỉ booking đang hiệu lực. Thông báo đề xuất tạm khóa. Không nới quy tắc bảo toàn lịch sử.
- Xem trước là giao diện chỉ đọc từ draft form, không lưu. Hiển thị các trường, ảnh, giá, chính sách và bản đồ đang nhập.
- Thêm chọn/kéo-thả tối đa 6 ảnh JPG/PNG/WEBP, tối đa 5 MB mỗi ảnh; kiểm tra MIME và chữ ký bytes ở frontend/backend, preview/tiến trình, xóa, chọn ảnh bìa và sắp thứ tự. Giữ tương thích cover cũ qua `image_url`; lưu URL ảnh và metadata ảnh mới trong DB.
- Local: lưu file an toàn dưới `infra/uploads` và phục vụ tĩnh từ `/uploads`. Online: dùng Cloudinary qua biến môi trường (không nhúng/bịa credentials); nếu chưa cấu hình Cloudinary trên Render thì upload online phải báo lỗi rõ, không giả thành công. Hướng dẫn người dùng tạo tài khoản/lấy biến môi trường sau khi triển khai.
- Geocoding địa chỉ qua Nominatim có debounce phía UI, cache và giới hạn tốc độ phía server; bản đồ OSM có marker kéo được, tọa độ gửi/lưu phía backend. Với địa chỉ cũ thiếu tọa độ, thử geocode khi mở sửa; nếu không tìm thấy thì hiển thị thông báo và cho đặt marker thủ công. Dùng attribution OSM. Đường dẫn Google Maps phía user dựa trên tọa độ đã lưu.
- Migration `014` tạo bảng gallery ảnh rỗng, không sửa/xóa dữ liệu cũ; ảnh cover cũ tiếp tục dùng `image_url`. Tọa độ đã tồn tại trong migration 002 nên không thêm cột trùng. Lịch sử giá dùng migration riêng `015`.
- Test: CRUD/refetch và stale/error handling; xóa có xác nhận + lịch sử booking bị từ chối; preview không gọi mutation; file sai chữ ký/định dạng/kích thước/giới hạn số ảnh bị từ chối; ảnh hợp lệ được lưu và trả URL; geocode thành công/không kết quả, tọa độ thủ công và cấu trúc Google Maps.

### 6. Lịch sử đổi giá và giá có hiệu lực toàn hệ thống

- Thêm lịch sử giá theo cơ sở/sân, loại giờ thường/cao điểm, giá cũ/mới, thời điểm, phạm vi và admin; chỉ thêm bản ghi cho mức giá thực sự đổi. Ghi lịch sử, cập nhật giá sân, khung `AVAILABLE` tương lai và audit trong cùng transaction; lỗi bất kỳ bước nào rollback toàn bộ.
- Bổ sung endpoint admin đọc lịch sử, lọc cơ sở/sân và khoảng ngày, phân trang mới nhất trước; mở nút lịch sử bằng drawer/modal tiếng Việt. Excel là phần tùy chọn nếu không làm ảnh hưởng tính đúng đắn.
- Giữ quy tắc giá hiện hữu: áp dụng cho slot tương lai đang `AVAILABLE`, không sửa slot `LOCKED`/`BOOKED`; slot mới sinh dùng giá cấu hình mới. Validate số nguyên dương trong giới hạn 1.000–10.000.000 VND.
- Không sửa giá snapshot của booking cũ. Kiểm chứng hold đang tồn tại, đơn đã thanh toán/hoàn/hủy/hoàn tất, tổng tiền và doanh thu vẫn lấy snapshot/payment đã ghi.
- Migration `015` thêm `price_history` (các cột định danh/phạm vi/thời điểm; lịch sử cũ không backfill vì không có nguồn giá cũ đáng tin cậy), không alter bảng booking. Migration `014` và `015` đã chạy/xác minh trên `sportbooking_test` local; chưa chạy trên Render.
- Test: giá hợp lệ/không hợp lệ, thay đổi thật và không đổi, transaction rollback khi ghi history/audit lỗi, filter/phân trang, cập nhật slot AVAILABLE, không đổi LOCKED/BOOKED, booking snapshot/doanh thu/hoàn tiền giữ nguyên và API polling nhìn thấy giá mới.

## Cổng kiểm thử và báo cáo

1. Hoàn tất từng mục rồi chạy test frontend mục đó và test backend liên quan trước khi bắt đầu mục kế tiếp.
2. Với thay đổi backend/schema, chạy test backend liên quan; sau mục 6 chạy toàn bộ test backend và frontend.
3. Chạy `git diff --check` cuối cùng. Không chạy migration lên Render/production và không tự tạo tài khoản/key dịch vụ.
4. Cuối task báo cáo từng mục/file, migration và cấu hình môi trường, kết quả test (kèm test hồi quy mới và trạng thái trước/sau nếu có), việc còn thiếu, cùng các bước kiểm tra tay trên local/Render.

## Kết quả triển khai

- Mục 1–3: đã hoàn tất; frontend tests đạt 383/383. Không đổi luồng export, đăng nhập/phân quyền hoặc chức năng quản lý user còn lại.
- Mục 4: đã nối luồng tạo cơ sở/sân và validation; frontend 383/383, backend 207/207.
- Mục 5: đã thêm CRUD/preview, upload, bản đồ/geocode và đồng bộ qua API/polling; frontend 385/385, backend 216/216. Cấu hình Cloudinary production chưa có và cần chủ dự án tự cung cấp.
- Mục 6: đã thêm cập nhật giá cùng price history/audit trong transaction, API lọc/phân trang và modal; frontend 386/386, backend 216/216. Giá booking cũ là snapshot; không sửa các slot LOCKED/BOOKED.
- Migration 014 và 015 chỉ chạy/xác minh trên `sportbooking_test`; không chạy migration trên Render. `git diff --check` cần đạt trước khi bàn giao.
- Chưa kiểm tra thủ công trên giao diện local hoặc Render; roadmap vẫn để module admin ở trạng thái Đang làm cho tới khi người dùng xác nhận. Không commit/push.
