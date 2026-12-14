# Kế hoạch sửa lỗi chạy thật — Tìm đối (13/12/2026)

## Phạm vi đã chốt
- Chỉ sửa F1 phần khối tìm đối trên trang chi tiết, F2–F5 và các điều kiện liên quan trực tiếp trong backend/frontend tìm đối.
- Theo duyệt có điều kiện: thêm/điều chỉnh riêng thẻ Live Radar bên phải trong `chi-tiet-don-dat-san.html`; thẻ và khối dưới dùng cùng một lần tải booking, view-model và module nhãn. Không sửa `dat-san-thanh-cong.html` / `booking-complete-page.js`.
- Không sửa đặt sân, thanh toán, admin, trang chủ, Phòng chờ, lưới giờ hoặc bố cục/màu/chữ ngoài thông báo lỗi yêu cầu; không thêm thư viện.
- Chỉ đọc `sportbooking_dev`; mọi kiểm thử HTTP/DB dùng `APP_ENV=test`, `DB_NAME=sportbooking_test`; không commit/push.
- Giữ nguyên các thay đổi đang có trong worktree; không checkout/restore/stash/clean/reset.

## Chẩn đoán đã xác minh
- Báo cáo: [diagnosis-matchmaking-runtime-2026-12-13.md](./diagnosis-matchmaking-runtime-2026-12-13.md).
- Cột thiếu duy nhất so với migrations 011/012 trên `sportbooking_dev`: `match_requests.auto_relax`; events đủ cột.
- Khi giả lập schema thiếu cột, API booking detail nuốt `ER_BAD_FIELD_ERROR` thành `creation_error=MATCH_SCHEMA_NOT_READY`; POST mở và GET request lỗi do `Unknown column 'auto_relax' in 'field list'`.
- Lead time không phải gốc lỗi: parse giờ Việt Nam là `+07:00`; 8 giờ và 3 giờ cho phép, 2:59 bị từ chối. UI hiện ánh xạ quá rộng `creation_error` và API errors.
- Quy tắc đã chốt cho thiếu cột: GET đọc được với giá trị mặc định; thao tác ghi cần cột trả 503 `MATCH_SCHEMA_NOT_READY`. Nếu thiếu bảng tìm đối, API tìm đối trả 503; API booking không thuộc phần tìm đối tiếp tục hoạt động.
- API kết quả hiện đọc `request_id` trên URL trang rồi gọi `GET /api/v1/match-requests/:id`; backend đã giới hạn người xem theo vai A/B khi MATCHED, không lấy email/SĐT; frontend chưa phân nhánh trạng thái khác MATCHED.

## Thay đổi đã triển khai sau khi duyệt
1. Backend: một lớp đọc match request dùng chung cho booking detail, GET request và lịch sử; projection tương thích cột tùy chọn cũ bằng mặc định. Log lỗi lạ đầy đủ code/sqlMessage/request id; chỉ ánh xạ schema thiếu đã xác định sang 503 tiếng Việt.
2. Backend: kiểm tra cột một lần lúc khởi động, chỉ cảnh báo khi thiếu và in lệnh migration; không tự chạy migration, không kết nối/ghi `sportbooking_dev` trong kiểm thử.
3. Backend: giữ điều kiện lead theo giờ bắt đầu khung đầu tiên và `MATCH_MIN_LEAD_MINUTES`; thêm test 8h, 3h, 2h59, cùng lý do riêng cho booking hết hạn/chưa thanh toán.
4. Frontend chi tiết: thẻ Live Radar bên phải (đang có ở trang khác, chưa có trong `chi-tiet-don-dat-san.html`) và khối tìm đối dưới dùng chung một lần tải booking/view-model; lỗi schema, thiếu thời gian, mạng/lỗi lạ phân biệt rõ; thử lại thật; gửi mở có trạng thái chờ và cập nhật tại chỗ khi thành công.
5. Frontend kết quả: giữ `request_id` nhất quán; hiển thị đối phương đúng cho A/B; các trạng thái chưa ghép/hết hạn/hủy có nội dung và nút quay lại, không render khung kết quả rỗng; thử lại hoạt động.
6. Thêm test tập trung tại các bộ test matchmaking hiện có; cập nhật roadmap/changelog đúng phạm vi sau khi xác minh hoàn tất.

## Kiểm chứng đã thực hiện
- HTTP thật trên `sportbooking_test`: đủ schema và mô phỏng thiếu `auto_relax`; chi tiết booking, mở request, trang kết quả; role A/B/third-party; history/booking legacy nhất quán; thiếu bảng.
- Kiểm tra frontend mapping/view-model/state/render an toàn bằng `textContent`, không enum thô hoặc `innerHTML` dữ liệu API; chạy test frontend liên quan.
- `node --check` từng JS đã sửa; `npm test` backend và frontend hai lượt theo `APP_ENV=test`, `DB_NAME=sportbooking_test`; kiểm tra cuối schema test đã phục hồi.
- Thử trình duyệt chỉ nếu có headless sẵn; nếu không ghi đúng “CHƯA XEM BẰNG TRÌNH DUYỆT”. Không chạy migration trên dev.

Đã triển khai trong phạm vi được duyệt. `sportbooking_dev` chưa migration theo ràng buộc; thao tác ghi tìm đối tại dev sẽ trả 503 `MATCH_SCHEMA_NOT_READY` đến khi chạy migration. Browser test trên `sportbooking_test` đạt các luồng chưa bật, SEARCHING, MATCHED và kết quả cho A/B. Frontend đạt 318/318 hai lượt; backend đạt 183/187 hai lượt với ba test lỗi ngoài phạm vi được ghi trong báo cáo chẩn đoán.
