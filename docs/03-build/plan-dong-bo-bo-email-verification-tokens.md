# Kế hoạch: Đồng bộ bỏ bảng email verification tokens

## Mục tiêu
- Giữ nguyên migration 019; thêm migration kế tiếp, 020, có thể chạy lặp lại và chỉ chứa `DROP TABLE IF EXISTS email_verification_tokens`.
- Cung cấp script chỉ đọc để in database đang kết nối, tên từng bảng và số cột; dùng cùng script trên local và TiDB để đối chiếu.
- Ghi rõ migration không tự chạy khi ứng dụng khởi động và hướng dẫn lệnh chạy thủ công trên local.
- Cập nhật changelog và ghi chú phù hợp trong roadmap.

## Rà soát hiện trạng
- Tìm kiếm toàn repository cho `email_verification_tokens`: tìm thấy migration 019, ghi chú lịch sử trong changelog và plan cũ về xác minh email. Không tìm thấy tham chiếu trong code runtime backend/frontend; do đó không thấy code nào còn đọc hoặc ghi bảng này.
- Tìm kiếm test và script cho bộ đếm schema/migration: không thấy test nào đếm tổng số bảng hoặc số migration cần sửa.
- `backend/src/server.js` gọi các bước kiểm tra schema Admin và matchmaking khi khởi động, nhưng không thực thi migration.
- Bộ test mặc định có các kiểm thử tích hợp database; không chạy test nào kết nối database nếu chưa được xác nhận phạm vi an toàn.

## Thay đổi dự kiến sau khi duyệt
1. Tạo `infra/database/migrations/020-drop-email-verification-tokens.sql`; không sửa hoặc xóa migration 019.
2. Tạo script chỉ đọc dưới `infra/database/` dùng cấu hình kết nối hiện có, chỉ chạy các câu `SELECT` trên database hiện hành và `information_schema.TABLES`/`COLUMNS`, in tên database/bảng và số cột, đóng pool khi xong.
3. Rà soát lại các test đếm schema/migration; nếu không có thì không tạo thay đổi test không cần thiết.
4. Cập nhật mục liên quan trong `docs/04-product/roadmap.md` và thêm mục ngày 2026-12-20 vào `docs/04-product/changelog.md`. Giữ nguyên nội dung plan lịch sử và migration 019.
5. Hướng dẫn chạy migration thủ công bằng MySQL CLI trên `sportbooking_dev`; hướng dẫn chạy script đối chiếu trên từng môi trường.

## Xác minh
- Kiểm tra cú pháp script và nội dung migration, xác nhận chỉ truy vấn đọc trong script.
- Chạy test không kết nối database nếu phù hợp. Không tự chạy migration, không kết nối/chạy truy vấn lên local hoặc TiDB.
- Không thể chạy toàn bộ backend test suite nếu suite đó kết nối hoặc ghi vào `sportbooking_test`; báo rõ giới hạn này thay vì truy cập database.
- Chạy `git diff --check` và rà soát toàn bộ diff.
