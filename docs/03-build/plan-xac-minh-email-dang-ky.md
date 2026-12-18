# Kế hoạch: Xác minh email khi đăng ký

## Mục tiêu
Ngăn tài khoản đăng ký bằng tên miền email sai chính tả bị tạo `ACTIVE` và không nhận mail. Chuyển tài khoản mới sang trạng thái chờ xác minh, xác nhận bằng link một lần, giới hạn gửi lại và chặn quên mật khẩu trước khi xác minh.

## Cấu trúc nguồn sự thật
- Business flow/spec phải giữ đăng nhập bằng email/mật khẩu, phân quyền và luồng đặt sân.
- `account_status` hiện có enum `ACTIVE`, `ADMIN_LOCKED`; migration mới thêm `PENDING_VERIFICATION`, không đổi ACTIVE/ADMIN_LOCKED cũ.
- Dùng chung `gmail.mailer` fetch-only đã có.
- Không lưu token thô; table xác minh dùng sha256 giống `password_reset_tokens`.

## Thay đổi backend
1. Chuẩn hóa email bằng `trim().toLower()`.
2. Thêm danh sách tên miền sai chính tả phổ biến và trả thông báo gợi ý có domain chuẩn.
   - Ví dụ `gmai.com`, `gmial.com`, `gamil.com`, `gmail.con`, `hotmial.com`, `yaho.com`.
3. Dùng `dns.promises.resolveMx` qua validator hiện có:
   - ENOTFOUND/ENXNXDOMAIN từ chối domain không có MX.
   - ENODATA/ENOMX kiểm tra fallback lookup theo thiết kế hiện có.
   - lỗi mạng/tạm thời fail-open, không chặn cứng.
4. Khi đăng ký hợp lệ:
   - tạo user `PENDING_VERIFICATION`;
   - tạo token xác minh ngẫu nhiên 32 byte, lưu sha256, hết hạn 30 phút;
   - vô hiệu token xác minh cũ của user;
   - gửi mail xác nhận qua Gmail.
   - response chỉ trả thông tin public không có token.
5. Route public:
   - `GET /api/v1/auth/verify-email?token=...`;
   - `POST /api/v1/auth/resend-verification` với thông báo chung và rate limit.
6. Login chặn `PENDING_VERIFICATION` bằng thông báo riêng yêu cầu xác minh.
7. Forgot password chỉ xử lý tài khoản `ACTIVE`; tài khoản chờ xác minh không gửi.

## Migration
- Migration 019:
  - ALTER `users.account_status` thêm `PENDING_VERIFICATION`;
  - tạo `email_verification_tokens(id,user_id,token_hash,expires_at,used_at,created_at)`;
  - khóa ngoài cascade, index phù hợp.
- Script migration chỉ cho `sportbooking_test`, `sportbooking_dev`; migration chạy lặp lại an toàn.
- Backup dev trước migrate.
- Không áp dụng test/TiDB/Render nếu không yêu cầu.

## Frontend
- Gợi ý tên miền sai ngay dưới ô email trên trang đăng ký.
- Hiển thị hướng dẫn kiểm tra email sau đăng ký thành công.
- Trang xác minh email xử lý success/error chung.
- Không nhúng script ngoài trên trang xác minh.

## Test
- Sai domain bị từ chối.
- DNS xác nhận ENOTFOUND từ chối; lỗi mạng fail-open.
- Đăng ký hợp lệ tạo `PENDING_VERIFICATION`, gửi mail xác nhận mock.
- Link xác minh hợp lệ chuyển ACTIVE.
- Token hết hạn/dùng lại bị từ chối.
- Gửi lại bị rate limit.
- Quên mật khẩu không gửi mail cho PENDING_VERIFICATION.
- Login chưa xác minh bị chặn.

## Sau test
- Chạy `npm --prefix backend run test:frontend`.
- Chạy `npm --prefix backend run test`.
- Chạy `git diff --check`.
- Cập nhật roadmap/changelog.

## Không làm
- Không sửa luồng đặt sân/giữ chỗ/thanh toán/vé QR/polling.
- Không đổi Gmail credential.
- Không commit/push.
