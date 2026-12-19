# Kế hoạch — Bỏ xác minh email khi đăng ký

> Phạm vi: bỏ bước xác minh email khỏi đăng ký và đăng nhập, giữ email chỉ cho quên mật khẩu. Business flow/spec là nguồn nghiệp vụ. Tài liệu hiện tại không bắt buộc xác minh email; đây là thay đổi tương thích để tài khoản mới và tài khoản cũ PENDING đều hoạt động như ACTIVE.

## 1. Backend

### Đăng ký

- Đổi mặc định `accountStatus` của đăng ký thành `ACTIVE`.
- `createAuthService.register` không tạo token hoặc gọi mail xác minh.
- Không còn ghi đè tài khoản PENDING; PENDING cũ phải được xem như tài khoản hợp lệ.
- Giữ kiểm tra email trùng với thông báo hiện có và không thay validation định dạng/domain.

### Đăng nhập

- Xóa nhánh chặn `PENDING_VERIFICATION`.
- `PENDING_VERIFICATION` và `ACTIVE` đều được phép đăng nhập; `ADMIN_LOCKED` giữ nguyên.
- Dữ liệu PENDING chưa migrate vẫn hoạt động trong code.

### Route xác minh

- Xóa route `GET /api/v1/auth/verify-email`.
- Xóa route `POST /api/v1/auth/resend-verification`.
- Xóa route `POST /api/v1/auth/change-pending-email`.
- Không tạo/xóa migration hoặc bảng/cột xác minh.
- Service/repository xác minh không còn được khởi tạo hoặc được gọi từ app/routes.

### Quên mật khẩu

- Cho phép gửi reset cho tài khoản có status `ACTIVE` hoặc trạng thái hợp lệ khác nhưng không chặn PENDING.
- Tiếp tục không gửi mail cho `ADMIN_LOCKED`.
- Chuẩn hóa mọi link reset dùng một biến duy nhất `APP_BASE_URL`.
- `APP_BASE_URL` phải là URL HTTP(S), không có `/dat-lai-mat-khau.html`, không có `/` cuối khi thông báo cấu hình Render.
- Khi biến rỗng hoặc không hợp lệ: log rõ lỗi cấu hình và không tạo link hỏng.
- Mọi lỗi gửi Gmail vẫn `console.error`/logger và người dùng nhận cùng response trung tính.
- Không log secret, raw token, URL đầy đủ hoặc email đầy đủ.

## 2. Frontend

- Đăng ký thành công chuyển thẳng về `/dang-nhap.html?registered=1`.
- Xóa trang `frontend/xac-minh-email.html`.
- Xóa link điều hướng, thông báo và handler liên quan xác minh.
- Hộp xác minh trong trang đăng ký/xác minh cũ không còn xuất hiện.
- Quên mật khẩu giữ response neutral và không thay đổi rate limit.

## 3. Test

- Cập nhật auth service: đăng ký mới ACTIVE, không gọi mail verification.
- Cập nhật login: PENDING có thể đăng nhập.
- Xóa hoặc vô hiệu test service/repository/route xác minh.
- Cập nhật test quên mật khẩu:
  - PENDING được xem là status hợp lệ và nhận reset mail.
  - ACTIVE nhận reset mail.
  - ADMIN_LOCKED không nhận mail.
  - `APP_BASE_URL` rỗng không tạo link; log lỗi cấu hình.
  - gửi mail lỗi vẫn log và response trung tính.
- Cập nhật frontend auth: đăng ký chuyển login, không redirect xac-minh-email.
- Chạy toàn bộ backend và frontend.
- Chạy `git diff --check`.
- Không chạy migration và không commit.

## 4. Dữ liệu TiDB

- Không chạy câu SQL.
- Sau triển khai, người dùng chạy thủ công:

```sql
UPDATE users
SET account_status = 'ACTIVE', updated_at = UTC_TIMESTAMP(3)
WHERE account_status = 'PENDING_VERIFICATION';
```

## 5. Hoàn tất

- Cập nhật roadmap/changelog sau code/test.
- Liệt kê file sửa/xóa, biến Render cần thêm, câu SQL TiDB.
- Không xóa bảng/cột token xác minh.
