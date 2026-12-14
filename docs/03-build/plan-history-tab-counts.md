# Kế hoạch sửa số đếm tab lịch sử đặt sân

## Phạm vi

- Chỉ sửa trang lịch sử đặt sân và test frontend liên quan.
- Không đổi API, backend, schema, luồng tìm kiếm/lọc môn hoặc dữ liệu.
- Không commit/push.

## Gốc lỗi

`loadBookings()` gọi `updateMatchCounts()` trước khi xử lý nhánh tab hiện tại. Hàm này cộng tổng booking với toàn bộ yêu cầu ghép; ở tab `Trận ghép`, các trận do chính người xem làm chủ đơn bị cộng lần nữa, dù chúng đã nằm trong số booking. Tab `Tất cả` tính lại theo các thẻ thực sự hiển thị và loại trùng, nên số badge thay đổi khi chuyển tab. Các nhánh tab khác cũng có thể ghi badge qua đường cập nhật riêng.

## Cách sửa

1. Thêm test hồi quy cho số đếm tab `Tất cả` và `Trận ghép` khi chuyển qua lại; khẳng định số đếm nhất quán sau tải trang và tự làm mới.
2. Tạo một hàm tính/cập nhật badge dùng chung: `Tất cả` đếm booking cộng trận ghép không được booking của chủ đơn đại diện; `Trận ghép` đếm mọi trận ghép của người xem.
3. Dùng chung phép tính ở các nhánh `Tất cả`, `Trận ghép` và các tab trạng thái; bảo toàn bộ lọc tìm kiếm và môn hiện tại.
4. Chạy test hồi quy trước sửa để xác nhận FAIL, sau sửa xác nhận PASS; chạy `npm test -- --frontend` và kiểm tra diff.

## Tiêu chí nghiệm thu

- Với dữ liệu hiện tại: `Tất cả` hiển thị 88, `Trận ghép` hiển thị 3 bất kể tab đang chọn.
- Badge không nhảy sau tải lại hoặc lần tự làm mới.
- Search và lọc môn giữ nguyên hành vi hiện tại.
- Chỉ frontend/test liên quan thay đổi; không commit/push.
