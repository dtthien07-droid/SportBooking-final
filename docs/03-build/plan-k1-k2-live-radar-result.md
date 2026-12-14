# Kế hoạch: Điều hướng Live Radar và địa điểm kết quả ghép

## Phạm vi

- Chỉ sửa giao diện chi tiết đơn và trang kết quả ghép cùng các frontend tests trực tiếp liên quan.
- Không sửa backend, schema, giá hoặc dữ liệu; không commit/push.

## Hiện trạng

- Khối Live Radar trên chi tiết đơn hiển thị thông tin khi ghép thành công nhưng chưa có nút dẫn sang trang kết quả.
- Trang kết quả ghép ghép chuỗi tên cơ sở và tên sân trực tiếp, nên có thể lặp nếu hai tên giống nhau.

## Thay đổi dự kiến

1. Thêm nút “Xem thông tin đối thủ” trong Live Radar; mặc định ẩn và chỉ hiện khi trạng thái hiệu lực là `MATCHED`, dẫn tới `/ghep-doi-thanh-cong.html?request_id=<id>`.
2. Ẩn nút khi render lại sang mọi trạng thái khác để tránh giữ liên kết cũ.
3. Trang kết quả chỉ hiển thị tên cơ sở một lần nếu tên sân trùng tên cơ sở; vẫn hiển thị cả hai nếu khác.
4. Thêm test cho trạng thái `MATCHED` và không `MATCHED`, URL request ID, tên trùng/khác; chạy `npm test -- --frontend` từ `backend/`.

## Tài liệu tham chiếu

- `docs/01-plan/business-flow.md`: quyền và trang kết quả A/B sau `MATCHED`.
- `docs/02-design/spec.md`: kết quả ghép chỉ hiển thị với người tham gia và liên kết từ chi tiết.
