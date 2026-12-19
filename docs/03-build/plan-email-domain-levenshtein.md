# Kế hoạch — Gợi ý tên miền email bằng khoảng cách gần đúng

> Phạm vi: cải tiến validation email dùng chung cho đăng ký và quên mật khẩu. Business flow tại [business-flow.md](../01-plan/business-flow.md) là nguồn nghiệp vụ; thiết kế tại [spec.md](../02-design/spec.md) là nguồn giao diện/API. Kế hoạch chỉ mô tả thay đổi dự kiến, chưa triển khai code.

## 1. Mục tiêu

Thay danh sách cố định tên miền đánh máy bằng hàm so khớp Levenshtein/Damerau-Levenshtein dùng chung ở backend và frontend.

- Danh sách phổ biến: `gmail.com`, `yahoo.com`, `outlook.com`, `hotmail.com`, `icloud.com`, `live.com`, `msn.com`, `yahoo.com.vn`.
- Bổ sung tên miền email trường/doanh nghiệp của project nếu repository đang có dữ liệu hoặc cấu hình hiện hành; không cố tình gợi ý tên miền không được dự án xác nhận.
- Gợi ý khi tên miền nhập không nằm trong danh sách phổ biến nhưng khoảng cách đến ít nhất một miền phổ biến:
  - tối đa 2 ký tự với tên miền bình thường;
  - tối đa 1 ký tự với tên miền ngắn.
- Không chặn sai thật khác biệt lớn hoặc miền công ty/trường hợp lệ.

## 2. Hành vi API

### Đăng ký

- Chuẩn hóa email trước validation.
- Gọi hàm gợi ý tên miền chung của backend.
- Nếu nghi gõ sai và người dùng chưa xác nhận bỏ qua, trả `400` theo lỗi validation với code `INVALID_EMAIL` và gợi ý đầy đủ `Bạn có phải muốn nhập @<domain>?`.
- Nếu có cơ chế xác nhận rõ ràng trong payload, cho phép đăng ký với miền nghi gõ sai chỉ khi client gửi cờ xác nhận tương ứng như `confirmEmailDomain: true`.
- Cờ xác nhận không được bỏ qua format email, DNS hoặc các validation khác; chỉ bỏ qua lớp gợi ý typo.
- Nếu không thêm cơ chế xác nhận, không thay đổi trường payload ngoài email hiện tại.

### Quên mật khẩu

- Dùng cùng hàm `suggestEmailDomain` của backend cho mọi kiểm tra phía server.
- Tên miền nghi gõ sai trả `400 INVALID_EMAIL` kèm `suggestion`.
- Email hợp lệ và không nghi gõ sai tiếp tục trả cùng phản hồi `200` trung tính cho email đã đăng ký lẫn chưa đăng ký.
- Không thực hiện lookup hoặc gửi mail khi request bị chặn là typo.

## 3. Giao diện

### Frontend dùng chung

- Cập nhật `SportBookingEmail.suggestEmailDomain` trong [app.js](../../frontend/shared/app.js) bằng cùng quy tắc khoảng cách.
- Giữ `normalizeEmail` và `validateEmail` như bộ validation hiện có.
- Hiển thị màu đỏ ngay dưới ô email khi gợi ý xuất hiện.
- Tên miền công ty/trường hợp không nằm trong danh sách không tự động bị gợi ý nếu khoảng cách không đủ.

### Đăng ký

- Khi nhập hoặc submit, hiển thị gợi ý bằng tên miền gần nhất.
- Không gửi request hoặc chặn submit khi người dùng chưa xử lý gợi ý.
- Nếu thêm checkbox "Tôi chắc chắn email này đúng", chỉ gửi cờ xác nhận khi checkbox được chọn; không dùng chung cờ này cho quên mật khẩu.
- Có thể dùng hành vi chọn gợi ý để thay địa chỉ email trong ô trước khi submit.

### Quên mật khẩu

- Kiểm tra gợi ý phía client trước fetch.
- Nếu API trả `400 INVALID_EMAIL`, giữ gợi ý dưới ô email; không thay phản hồi `200` hợp lệ thành thông báo khác.

## 4. File dự kiến sẽ sửa

| File | Thay đổi |
|---|---|
| [email-domain.validator.js](../../backend/src/auth/email-domain.validator.js) | Thêm Levenshtein/Damerau-Levenshtein, danh sách phổ biến và hàm gợi ý dùng chung backend. |
| [auth.service.js](../../backend/src/auth/auth.service.js) | Trả `INVALID_EMAIL` với suggestion; tích hợp cờ xác nhận đăng ký nếu cơ chế checkbox được duyệt. |
| [password-reset.service.js](../../backend/src/auth/password-reset.service.js) | Chuyển hoàn toàn sang hàm gần đúng dùng chung; giữ phản hồi bảo mật `200`. |
| [auth.routes.js](../../backend/src/auth/routes/auth.routes.js) | Giữ mapping `INVALID_EMAIL` sang `400`; không thay phản hồi trung tính `200`. |
| [app.js](../../frontend/shared/app.js) | Thay danh sách fixed bằng thuật toán frontend tương thích cùng ngưỡng và hiển thị lỗi đỏ. |
| [dang-ky.html](../../frontend/dang-ky.html) | Thêm checkbox xác nhận miền nếu cơ chế override được duyệt và giữ vùng lỗi email. |
| [quen-mat-khau.html](../../frontend/quen-mat-khau.html) | Hiển thị gợi ý API/client ngay dưới ô email. |

## 5. Test dự kiến

### Backend unit

- Nghi gõ sai phải được gợi ý: `gail.com`, `gmial.com`, `gmai.com`, `gnail.com`, `gmail.co`, `hotmal.com`.
- Không gợi ý: `gmail.com`, `outlook.com`.
- Thêm miền công ty/trường hợp hợp lệ như `student.tdtu.edu.vn`, `example.co.jp` hoặc miền tương ứng đang được project sử dụng; không gợi ý nếu không gần đủ.
- Kiểm tra đầy đủ tên miền ngắn dùng ngưỡng 1 ký tự.
- Kiểm tra Damerau-Levenshtein bắt đổi vị trí hoặc transposition.

### Backend integration/service

- Quên mật khẩu: các typo trên trả `400 INVALID_EMAIL`, không lookup/mail.
- Quên mật khẩu: email hợp lệ existing/missing trả cùng phản hồi `200`.
- Đăng ký: typo trả `400 INVALID_EMAIL` hoặc cho phép khi có cờ xác nhận đúng.
- Đăng ký: miền công ty/trường hợp hợp lệ không bị chặn nhầm.

### Frontend

- Nghi gõ sai hiển thị đỏ dưới ô email cho đăng ký và quên mật khẩu.
- `gmail.com` và `outlook.com` không hiển thị gợi ý.
- Miền công ty/trường hợp không bị chặn nhầm theo cùng thuật toán.
- Đăng ký gửi checkbox xác nhận nếu được triển khai.

## 6. Xác minh

- Chạy test focused backend frontend liên quan email/domain và password reset.
- Chạy toàn bộ test backend và frontend bằng test runner hiện có.
- Chạy `git diff --check`.
- Không commit.
- Không chạy migration hay thay schema/database.
- Sau feature hoàn tất mới cập nhật [roadmap.md](../04-product/roadmap.md) và [changelog.md](../04-product/changelog.md), nhưng không tự thay trạng thái mục cũ.

