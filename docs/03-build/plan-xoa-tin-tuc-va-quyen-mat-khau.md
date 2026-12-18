# Kế hoạch: Xóa Tin tức thể thao và Quên mật khẩu qua Gmail API

## Phạm vi
1. Gỡ mục “Tin tức thể thao · Sắp có” khỏi header dùng chung và mọi nơi khác còn nhắc tới.
2. Bổ sung luồng quên mật khẩu và đặt lại mật khẩu bằng Gmail API fetch-only, migration và test.

## Mục 1 — Gỡ Tin tức thể thao
- Đọc và giữ cấu trúc header, CSS responsive, footer và các trang HTML hiện có.
- Xóa mục disabled khỏi [frontend/shared/header.js](../../frontend/shared/header.js), đồng thời gỡ nhắc tới trong các trang HTML/mockup còn tham chiếu.
- Xóa file/CSS/JS/test chỉ phục vụ mục này khi đối chiếu xác nhận không còn được dùng.
- Cập nhật roadmap mục hướng phát triển: thêm “Tin tức thể thao (RSS), email thông báo, Admin tạo tài khoản chủ sân/nhân viên” mà không sửa phần trạng thái hiện có.
- Chạy `npm --prefix backend run test:frontend` và `npm --prefix backend run test`, sau đó mới bắt đầu mục 2.

## Mục 2 — Quên mật khẩu qua email
- Theo dõi cấu trúc auth hiện có: `auth.routes`, `auth.service`, password helper, session repository và user repository.
- Thêm liên kết quên mật khẩu và hai trang giao diện nhập email/đặt lại mật khẩu theo cùng style auth.
- Thêm endpoint public chung thông báo, endpoint đặt lại mật khẩu, kiểm tra thời gian phản hồi và token.
- Thêm migration mới đánh số 018 tạo `password_reset_tokens`:
  - `id` bigint unsigned tự tăng;
  - `user_id` bigint unsigned liên kết `users(id)`;
  - `token_hash` varchar(64) unique;
  - `expires_at` datetime(3);
  - `used_at` datetime(3) null;
  - `created_at` datetime(3);
  - index theo user, hạn và trạng thái sử dụng.
  - SQL chạy lặp lại bằng kiểm tra bảng/cột/index, tương thích MySQL/TiDB, không sửa dữ liệu cũ.
- Dùng `crypto.randomBytes(32)`, lưu sha256 hex, vô hiệu token cũ chưa dùng và tạo token mới trong transaction cho email tồn tại, tài khoản ACTIVE.
- Reset password:
  - validate mật khẩu tối thiểu 8 ký tự và đúng quy tắc byte 72 của helper hiện tại;
  - hash bcrypt bằng helper hiện có;
  - trong một transaction băm token, kiểm tra hạn/chưa dùng, đổi mật khẩu, đánh dấu token đã dùng, vô hiệu token cùng user và revoke mọi session.
- Thêm bộ adapter Gmail fetch-only:
  - access-token POST OAuth và cache trong bộ nhớ;
  - send POST Gmail API;
  - mã hóa multipart/alternative text + HTML base64url;
  - tiêu đề tiếng Việt RFC 2047, Message-ID hợp lệ;
  - lỗi cấu hình/Gmail được log mà không lộ secret hoặc chi tiết cho client.
- Hỗ trợ `RESET_PASSWORD_MODE=email|demo`; demo chỉ log link trên server, production bắt buộc tường minh cho phép biến cấu hình bật rõ ràng nếu demo được dùng.
- Giới hạn 5 yêu cầu/giờ theo email và theo IP, vẫn trả cùng thông báo chung khi vượt.
- Không trả token/link qua API/log. Trang reset đặt `Referrer-Policy: no-referrer`, không nhúng script bên ngoài.
- Cập nhật `.env.example` với biến rỗng; không sửa `.env` thật; xác minh `.gitignore` đã bỏ qua `.env`.
- Test mock Gmail toàn bộ:
  - email tồn tại/không tồn tại thời gian/thông báo giống nhau;
  - token hash, token hết hạn, dùng lại, vô hiệu token cũ;
  - đổi mật khẩu revoke session;
  - rate limit email/IP, tài khoản khóa;
  - định dạng raw, tiêu đề tiếng Việt, làm mới OAuth token và lỗi;
  - demo production.
- Chạy migration trên `sportbooking_test`, xác minh lặp lại; trước migration `sportbooking_dev` thì backup bằng mysqldump vào `infra/backups`.
- Không áp dụng Render/TiDB; chỉ liệt kê lệnh SQL/địa chỉ cần chạy.
- Chạy `npm --prefix backend run test:frontend` và `npm --prefix backend run test` sau mục 2.
- Chạy `git diff --check`.
- Cập nhật roadmap và changelog sau khi test mục 2.

## Không trong phạm vi
- Không refactor luồng đặt sân, giữ chỗ, thanh toán, vé QR, polling hoặc phân quyền.
- Không thay framework hay cài thư viện Gmail/nodemailer/googleapis.
- Không commit, không push.
