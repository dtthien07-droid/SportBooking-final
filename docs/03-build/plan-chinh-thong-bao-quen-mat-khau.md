# Kế hoạch: Sửa thông báo quên mật khẩu

## Mục tiêu

Cập nhật form quên mật khẩu, API và test để phân biệt email nhập không hợp lệ với email hợp lệ nhưng không tiết lộ tài khoản.

## Quy tắc

1. Email sai định dạng hoặc tên miền sai chính tả phổ biến trả lỗi validation rõ ràng.
2. Khi tên miền có gợi ý, thông báo gồm:
   - `Email không hợp lệ.`
   - `Bạn có phải muốn nhập @gmail.com?`
3. Email hợp lệ về định dạng dù đã đăng ký, chưa đăng ký hoặc chưa xác minh luôn trả:
   - cùng mã `200`;
   - cùng chuỗi thông báo;
   - không gửi mail ngoài tài khoản `ACTIVE`.
4. Chuỗi phản hồi chuẩn:
   - `Nếu email này đã đăng ký trên hệ thống, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu. Vui lòng kiểm tra hộp thư đến và cả mục thư rác (Spam). Chỉ email đã đăng ký trên SportBooking mới nhận được thư.`
5. Mã lỗi backend cho email không hợp lệ: `400`, code `INVALID_EMAIL`.
6. Không đổi luồng đặt lại mật khẩu/token đã sửa; không in token, secret hoặc link vào log.

## Thay đổi backend

- `password-reset.service.js` dùng chung hàm chuẩn hóa và gợi ý tên miền của module `email-domain.validator.js`.
- `normalizeEmail` phải phân biệt email không hợp lệ và tên miền typo.
- Thêm `gil.com` vào danh sách tên miền sai chính tả, cùng với các tên miền đã có.
- `requestReset`:
  - format invalid/typo trả `{ ok:false, code:'INVALID_EMAIL', message:'Email không hợp lệ.', suggestion }`, không gọi repository hay mail.
  - email hợp lệ dùng cùng nhánh return hiện tại và cùng chuỗi generic mới.
  - chỉ `ACTIVE` mới tạo token và gửi mail.
- `forgot-password` route:
  - `400` cho `code === 'INVALID_EMAIL'`;
  - `200` cho mọi email hợp lệ.
- Giữ sleep tối thiểu khoảng 300ms cho mọi nhánh email hợp lệ để hạn chế thời gian lộ tồn tại tài khoản.

## Thay đổi frontend

- Form quên mật khẩu hiển thị chữ đỏ ngay dưới ô email.
- Tái sử dụng danh sách/gợi ý tên miền đã dùng ở đăng ký bằng cách cung cấp hàm email chung cho trang quên mật khẩu.
- Thêm `aria-invalid`, `aria-describedby` và vùng thông báo ngay dưới ô email.
- Form không gọi API khi email sai định dạng hoặc typo.
- API `400` trả `Email không hợp lệ.` và gợi ý do backend.
- Response `200` hiển thị thông báo trung tính/xanh, không đỏ.
- Lỗi fetch kỹ thuật không được fallback thành thông báo đỏ mang ý nghĩa email không hợp lệ.

## Test

### Unit

- Email thiếu `@`, thiếu domain hoặc quá dài: `400 INVALID_EMAIL`, không lookup/create/mail.
- `gil.com`, `gmai.com`, `gmial.com`, `gmail.con`: trả gợi ý `@gmail.com`.
- Email hợp lệ chưa đăng ký cùng response/cùng `status=200` với email đã đăng ký ACTIVE.
- Email hợp lệ PENDING_VERIFICATION/ADMIN_LOCKED không nhận mail và dùng cùng response.
- Chuỗi cũ không còn xuất hiện trong password reset service/frontend/docs liên quan.

### Frontend

- Email sai định dạng hiển thị đỏ dưới ô email.
- Tên miền typo hiển thị `Email không hợp lệ.` và dòng gợi ý.
- Email hợp lệ hiển thị chuỗi mới bằng màu trung tính.
- Không gọi API trước khi validate frontend.

### Regression

- Route/hiển thị reset mật khẩu cũ không đổi.
- Chạy toàn bộ backend và frontend test.

## Cập nhật tài liệu

- Cập nhật roadmap/changelog để ghi thay đổi thông báo và test.
- Không sửa `phieu-yeu-cau.md`, `business-flow.md`, `spec.md`.

## Cấu trúc và nhật ký

- Chỉ sửa các file liên quan.
- Không commit, không ghi token/secret/link/email nhạy cảm vào log/test.

## Sau test

- Chạy `npm --prefix backend run test:password-reset`
- Chạy `npm --prefix backend run test:frontend`
- Chạy `npm --prefix backend run test`
- Chạy `git diff --check`
