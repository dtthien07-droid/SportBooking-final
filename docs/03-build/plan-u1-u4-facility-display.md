# Kế hoạch — U1–U4 hiển thị chi tiết sân

## Phạm vi

- Chỉ thực hiện U1–U4 ở frontend và test frontend; không đổi backend, schema, mockups, giá, hay hành vi nghiệp vụ ngoài vị trí/chính sách hiển thị đã nêu.
- Giữ nguyên các thay đổi chưa commit hiện có trong worktree; không commit/push.

## Cách thực hiện

### U1 — Nút trên trang chi tiết sân

- Bỏ hai nút “Chia sẻ” và “Lưu lại” khỏi `frontend/chi-tiet-san.html`.

### U2 — Thể thức ghép đối

- Bỏ selector `gameMode` khỏi trang chi tiết sân.
- Đã kiểm tra `frontend/chi-tiet-san.js`: `continueToBooking()` hiện không đưa thể thức sang URL hay dữ liệu lựa chọn của trang đặt sân; trang đặt sân lấy preference từ `match_format`.
- Chuyển lựa chọn `match_format` hiện có trong `frontend/dat-san.html` ra ngoài khối tiêu chí, nhưng giữ nó bên trong phần tùy chọn Ghép đối để hiện khi bật tìm đối cả với ghép ngẫu nhiên và theo tiêu chí.
- Giữ chọn Đơn/Đôi cho cầu lông và pickleball, ẩn với bóng đá; giữ nguyên field/value `match_format` gửi trong preference, không đổi giá/schema. Thẻ trận, popup và kết quả ghép tiếp tục render từ preference hiện có.

### U3 — Bố trí nút bản đồ

- Chỉnh hàng tiêu đề khối “Bản đồ & Vị trí di chuyển” trong `frontend/chi-tiet-san.html` để nút áp sát phải, có thể xuống dòng trên màn hình nhỏ mà không tràn; giữ nguyên URL và hành vi mở bản đồ.
- Đã tìm thấy một khối có tiêu đề này; không đổi các liên kết bản đồ khác.

### U4 — Định dạng số sao

- Dùng chung formatter `SportBookingFormat.formatFacilityRating()` để hiển thị tối đa một chữ số thập phân và bỏ số 0 thừa ở trang chủ, tìm sân, chi tiết/đánh giá và trang quản trị cơ sở.
- Giữ nguyên dữ liệu, thứ tự sắp xếp, giá trị rating và quy tắc ẩn rating thiếu; chỉ thay chuỗi hiển thị.

## File dự kiến

- Sửa `frontend/chi-tiet-san.html`, `frontend/dat-san.html`, `frontend/booking/booking-page.js`.
- Sửa `frontend/trangchu-user.html`/`frontend/trangchu-user.js`, `frontend/chi-tiet-san.html`/`frontend/chi-tiet-san.js`, `frontend/admin/facilities-page.js` và các script include cần thiết để tái sử dụng formatter chung.
- Thêm/cập nhật test tập trung cho chi tiết sân, preference ghép đối, map responsive, và formatter rating trong `frontend/tests/`.

## Kiểm thử

- Frontend tests: kiểm tra U1–U4, bao gồm lựa chọn Đơn/Đôi khi bật/tắt ghép đối và với cả hai chế độ, format không hiển thị cho bóng đá, cùng các số `4.5000 → 4.5` và `5.0000 → 5`.
- Chạy `npm test -- --frontend` và `npm test` từ `backend/`.
- Kiểm tra `git diff --check`, xác nhận diff chỉ thuộc phạm vi U1–U4/test, không sửa backend/schema/mockups.
