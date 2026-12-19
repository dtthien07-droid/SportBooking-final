# Kế hoạch: Sửa luồng đặt lại mật khẩu

## Mục tiêu

Chẩn đoán và sửa các trường hợp liên kết đặt lại mật khẩu bị báo sai, đồng thời tách rõ thông báo token sai/hết hạn/đã dùng với thông báo mật khẩu không đạt yêu cầu.

## Kết luận chẩn đoán ban đầu

- Token tạo mới là chuỗi ngẫu nhiên 32 byte, mã hóa `base64url`, rồi lưu `sha256(rawToken)`.
- Khi dùng, backend hash lại chuỗi nhận được bằng cùng hàm SHA-256 trước khi truy vấn `password_reset_tokens.token_hash`.
- Cơ chế tạo token mới chủ động set `used_at` cho mọi token chưa dùng của cùng user rồi insert token mới trong cùng transaction. Vì vậy token cũ không còn hợp lệ sau khi tạo token mới.
- Repository kiểm tra `used_at IS NULL`, `expires_at > UTC_TIMESTAMP(3)` và tài khoản `ACTIVE`.
- `APP_BASE_URL` đang được bỏ dấu `/` cuối rồi ghép `/dat-lai-mat-khau.html?token=...`; raw token dùng `encodeURIComponent` để dựng query. Cấu hình cần là origin đầy đủ, ví dụ `https://domain`, không có `/dat-lai-mat-khau.html`.
- Chuỗi base64url không chứa ký tự cần xử lý đặc biệt nhưng query vẫn phải giữ encode/decode đúng. Frontend dùng `URLSearchParams` để lấy token, phù hợp `encodeURIComponent`.
- Hiện backend gom ba trường hợp: mật khẩu thiếu/nhỏ hơn 8 ký tự/mật khẩu xác nhận không khớp/mật khẩu quá 72 byte và token sai/hết hạn/đã dùng đều dùng `Liên kết không hợp lệ hoặc đã hết hạn`.
- Frontend cũng kiểm tra độ dài và khớp mật khẩu trước khi gửi API, rồi dùng chính thông báo token sai cho lỗi mật khẩu.
- Test hiện tại còn khẳng định ba trạng thái token cùng thông báo và chưa tách lỗi mật khẩu, cần bổ sung test riêng.

## Thay đổi backend

1. Tách kết quả validate:
   - Token thiếu/sai/đã dùng/hết hạn/tài khoản không hợp lệ: `Liên kết không hợp lệ hoặc đã hết hạn.`
   - Token đã dùng: có thể dùng thông báo riêng `Liên kết đặt lại mật khẩu đã được sử dụng.`
   - Token hết hạn: có thể dùng thông báo riêng `Liên kết đặt lại mật khẩu đã hết hạn.`
   - Mật khẩu `< 8` ký tự: `Mật khẩu phải có ít nhất 8 ký tự.`
   - Mật khẩu xác nhận không khớp: `Mật khẩu nhập lại không khớp.`
   - Mật khẩu trên 72 byte UTF-8: `Mật khẩu vượt quá độ dài cho phép.`
2. Validate mật khẩu trước khi hash và trước tra token, để lỗi mật khẩu không làm đồng bộ trạng thái token hay token bị dùng.
3. Repository trả trạng thái token có kiểm soát thay vì `null` chung; dùng chung cho unit/integration:
   - `INVALID`;
   - `USED`;
   - `EXPIRED`;
   - `VALID`;
4. Khi trả token không hợp lệ/đã dùng/hết hạn, không ghi token, hash, secret, email hay link vào log.
5. Giữ transaction khi đổi mật khẩu và vô hiệu toàn bộ token chưa dùng của user; không thay cấu trúc bảng.
6. Giữ nguyên quy tắc 30 phút và chỉ token ACTIVE mới được reset.

## Thay đổi frontend

1. Tách validate:
   - Thiếu hoặc dưới 8 ký tự hiển thị thông báo mật khẩu.
   - Hai mật khẩu không khớp hiển thị thông báo khớp mật khẩu.
   - Không dùng thông báo token cho lỗi nhập mật khẩu.
2. Vẫn giữ thông báo token của backend cho token sai/hết hạn/đã dùng.
3. Khi mất kết nối/API lỗi kỹ thuật, không tự ghi là liên kết hết hạn nếu backend không trả trạng thái token; hiển thị thông báo thử lại chung.

## Kiểm thử

### Unit

- Token được tạo thành 32 byte ngẫu nhiên và hash lưu trữ là SHA-256 64 ký tự.
- Raw token không được lưu vào repository/log/mail text ngoài link hợp lệ.
- Hai lần tạo token cho cùng user vô hiệu token cũ.
- Dùng đúng raw token mới: SHA-256 trong truy vấn khớp hash đã lưu.
- Sai token: thông báo token sai.
- Token đã dùng: thông báo đã dùng riêng.
- Token hết hạn: thông báo hết hạn riêng.
- Thiếu mật khẩu, dưới 8 ký tự, xác nhận không khớp, trên 72 byte UTF-8: thông báo mật khẩu riêng.
- Mật khẩu hợp lệ nhưng token sai: không hash hoặc commit mật khẩu.
- Không log token, secret, APP_BASE_URL hoặc link đầy đủ.

### Frontend

- Mật khẩu dưới 8 ký tự không gọi API và hiển thị yêu cầu đúng.
- Mật khẩu xác nhận không khớp không gọi API.
- Token thiếu/trả 400 token sẽ hiển thị thông báo token, không hiển thị lỗi mật khẩu.
- Response token đã dùng/hết hạn hiển thị đúng hai thông báo tương ứng.

### Integration

- Tạo user ACTIVE, tạo token A rồi token B.
- Token A sau đó `INVALID/USED` (token cũ bị vô hiệu).
- Token B còn hợp lệ trong 30 phút và reset thành công.
- Token B dùng lại bị `USED`.
- Token cũ hoặc hết hạn không đổi password/session.
- Link query encode/decode base64url giữ đúng raw token.
- Với `APP_BASE_URL` có hoặc không có slash cuối, link chỉ có một slash phân cách.

## Cấu hình cần xác minh

- `APP_BASE_URL` phải là origin hợp lệ không chứa path trang reset.
- `RESET_PASSWORD_MODE=email` mới gửi mail; mode demo không được bật ở production.
- `BCRYPT_ROUNDS` hợp lệ; test không ghi secret thật.

## Lệnh kiểm thử

- `npm --prefix backend run test:password-reset`
- `npm --prefix backend run test:frontend`
- `npm --prefix backend run test`
- `git diff --check`

## Sau test

- Cập nhật `docs/04-product/roadmap.md` và `docs/04-product/changelog.md` sau khi hoàn tất tính năng.
- Không commit hoặc push.

## Không làm

- Không thay đổi luồng đặt sân, ghép đôi, thanh toán hoặc xác minh email.
- Không đổi secret/credential Gmail.
- Không thêm log chứa token/link/mật khẩu.
