# Kế hoạch T1–T3: ghép đội bóng đá và đủ khung giờ

## Chẩn đoán trước thay đổi

- `sportbooking_dev`: 29 sân/cơ sở hoạt động. Mỗi ngày 13–22/12/2026 có 457 khung trên 29 sân (mỗi sân 3–24); ngày 23–26/12 không có khung ở cả 29 sân. Khung mới nhất hiện tại: 22/12/2026.
- `backend/.env`: `APP_ENV=development`, `DB_NAME=sportbooking_dev`, `SLOT_GENERATOR_ENABLED=true`; `SLOT_DAYS_AHEAD` chưa đặt nên code mặc định 14 ngày. Biến generator trong terminal chẩn đoán không được đặt.
- Tiến trình Node cổng 3000 khởi động lúc 19:31, trước lần sửa `.env` lúc 19:37; tiến trình hiện tại không nạp lại cấu hình. `server.js` ghi `enabled`/`days` vào log lúc khởi động; sẽ xác nhận dòng log thật sau khi khởi động lại.
- `frontend/chi-tiet-san.js` chỉ tải ngày đang chọn; các ngày khác hiện “Chọn ngày” trước khi có dữ liệu.

## Thay đổi dự kiến

1. T1: bóng đá dùng `team_skill` và `team_gender` do đại diện B chọn trong popup, đối chiếu với tiêu chí A ở frontend và backend; không dùng/sửa hồ sơ cá nhân. Cho phép mở popup với yêu cầu bóng đá, kể cả hồ sơ cá nhân thiếu/không khớp. Môn khác giữ nguyên. Cập nhật các đoạn T1 tương ứng trong `docs/01-plan/business-flow.md` và `docs/02-design/spec.md` vì quy tắc hiện tại của hai tài liệu đang yêu cầu đối chiếu hồ sơ cá nhân.
2. T2: không sửa `.env` nếu cấu hình hiện tại vẫn là `true`; khởi động lại sẽ chạy generator một lần trên `sportbooking_dev`, generator chỉ chèn khung còn thiếu. Sau đó truy vấn lại từng ngày/từng sân trong 14 ngày, yêu cầu mọi sân hoạt động có khung mỗi ngày. Chỉ nếu generator vẫn để ngày/sân trống mới sửa code generator và thêm test.
3. T2 UI: tải số khung cho cả 14 ngày của sân được chọn, hiển thị trạng thái đang tải/lỗi rõ ràng thay vì “Chọn ngày” khi chưa biết; nạp lại khi đổi sân. Không thêm API phụ thuộc schema hay thư viện.
4. T3: dừng đúng PID đang nghe cổng 3000, khởi động lại server để xác nhận log cấu hình; dùng trang trình duyệt được chia sẻ để kiểm tra nếu truy cập được, nếu bị chặn đăng nhập báo “CHƯA XEM”.

## Kiểm chứng sau khi được duyệt

- Đọc lại số khung theo từng sân/ngày và xác nhận coverage đầy đủ 13–26/12/2026 (hoặc 14 ngày tại thời điểm chạy); không báo hoàn tất nếu còn cặp sân/ngày bằng 0.
- Chạy `npm test --prefix backend` và `npm run test:frontend --prefix backend` với runner giới hạn `sportbooking_test`.
- Không đổi schema, không cài thư viện, không commit/push và không dùng checkout/restore/stash/clean/reset.
