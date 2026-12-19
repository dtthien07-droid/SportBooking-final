# Kế hoạch: Sửa STT cơ sở và ảnh thư viện cơ sở

## Kết quả điều tra

- Bảng admin hiện đặt tiêu đề “Mã cơ sở” nhưng render `facility.id`; API sắp theo `f.id DESC`. Đây là khóa `AUTO_INCREMENT`, không phải số thứ tự. Số sân đang hoạt động là số bản ghi sân (`courts`) có sân và cơ sở cùng hoạt động, không phải số cơ sở hay mã cơ sở.
- Admin gửi `images` theo `sort_order`/`is_cover`; backend lưu trong `facility_images`. API công khai `GET /api/v1/facilities/:id` trả `facility.images` đã đọc theo `sort_order` và `facility.image_url` theo ảnh bìa. API danh sách cũng trả `image_url` đã phân giải ảnh bìa.
- Trang chi tiết sắp ảnh bìa lên làm ảnh chính, lọc ảnh bìa khỏi danh sách phụ nhưng sau đó gọi `slice(1)`, làm mất ảnh phụ đầu tiên. Khi không còn thumbnail, phần tử “Chưa có thêm ảnh” vẫn hiện và ảnh chính không giãn hết chiều rộng.
- Người dùng được hiển thị với nhãn `Mã #…`; đơn dùng `booking_code`; khung giờ hiển thị giờ/trạng thái/mã đơn; bảng đánh giá không có cột ID. Không thấy trang nào khác dùng ID làm STT.

## Phạm vi thực hiện

1. Đổi tiêu đề cột `Mã cơ sở` thành `STT`; render số liên tục theo trang (trang admin hiện có 20 dòng/trang), giữ `facility.id` trong `data-facility-id` và các thao tác nội bộ.
2. Sửa gallery người dùng để ảnh bìa làm ảnh chính, mọi ảnh còn lại được render thành thumbnail theo thứ tự admin đã xếp; với một ảnh duy nhất, ẩn placeholder phụ và mở rộng ảnh chính.
3. Giữ nguyên API, schema, lưu trữ local/Cloudinary và logic đặt sân/thanh toán/dashboard. Không cần migration.
4. Thêm test frontend cho STT qua phân trang, thứ tự ảnh bìa/ảnh phụ và xử lý URL local/Cloudinary; mở rộng test backend hiện có để xác nhận API công khai trả đủ hai ảnh sau khi đổi thứ tự/ảnh bìa.
5. Không sửa các trang admin người dùng, booking, khung giờ/giá hoặc đánh giá vì chúng không dùng ID như số thứ tự.

## Kiểm tra

- Chạy toàn bộ backend tests bằng `npm test` trong `backend`.
- Chạy toàn bộ frontend tests bằng `npm run test:frontend` trong `backend`.
- Kiểm tra diff và xác nhận không thay đổi schema hoặc hợp đồng API.

## Giới hạn

Không commit/push; không thay đổi nghiệp vụ đặt sân, thanh toán, dashboard hoặc cấu trúc bảng.
