# Kế hoạch — Kiểm tra email đa lớp dùng chung

> Phạm vi: tăng cường chặn email gõ sai cho đăng ký, quên mật khẩu, gửi lại xác minh và đổi email. Business flow tại [business-flow.md](../01-plan/business-flow.md) là nguồn nghiệp vụ; spec tại [spec.md](../02-design/spec.md) là nguồn giao diện/API.

## 1. Mục tiêu

Tạo một pipeline kiểm tra email dùng chung ở backend, đồng thời frontend gọi cùng danh sách/quy tắc để báo lỗi sớm.

Các lớp:

1. Cú pháp: chuẩn hóa trim + lowercase; đúng một `@`; giới hạn độ dài tên/phần miền/nhãn; không khoảng trắng/ký tự cấm/dấu chấm lặp/dấu chấm đầu-cuối; TLD 2 ký tự trở lên và chỉ chữ cái; phát hiện nhiều email dán liền, dấu phẩy thay dấu chấm, thiếu dấu chấm và đuôi lặp.
2. TLD: chấp nhận TLD phổ biến; TLD gần đúng một TLD phổ biến trả gợi ý riêng.
3. Tên miền: tên miền nhà cung cấp được phép; bỏ qua qua danh sách cấu hình trường/công ty hoặc qua checkbox đăng ký; phát hiện typo bằng Damerau-Levenshtein, subsequence, bàn phím gần nhau, nhãn thừa và ghép chữ.
4. DNS: `resolveMx`, fallback A/AAAA; MX/A có chứng cứ thì qua, ENOTFOUND/ENODATA chặn, lỗi mạng/SERVFAIL/timeout fail-open; timeout 3 giây; cache ngắn hạn trong bộ nhớ.
5. Xác minh tài khoản: đăng ký tạo `PENDING_VERIFICATION`; chưa xác minh không login/nhận quên mật khẩu; resend/change email dùng cùng validator. PENDING hết hạn/đổi email có quy tắc tránh chiếm email người khác.
6. Quên mật khẩu: mọi lỗi lớp 1-4 trả `400 INVALID_EMAIL`, giữ phản hồi `200` trung tính cho mọi tài khoản hợp lệ, chỉ ACTIVE nhận mail và giữ timing tương đương.

## 2. Nguồn cấu hình chung

- Thêm một file cấu hình duy nhất cho TLD, nhà cung cấp và miền cấu hình bỏ qua.
- Backend đọc cấu hình trực tiếp cho validation.
- Frontend lấy cấu hình từ endpoint công khai của backend thay vì sao chép danh sách; thêm fallback tĩnh tối thiểu chỉ để giữ trang hoạt động nếu cấu hình chưa tải, không dùng như nguồn cấu hình độc lập.
- API cấu hình không tiết lộ trạng thái tài khoản hoặc dữ liệu nhạy cảm.

## 3. Backend

### Module validator

- Mở rộng [email-domain.validator.js](../../backend/src/auth/email-domain.validator.js) thành một pipeline duy nhất trả:
  - `VALID` hoặc code lỗi lớp;
  - `suggestion` có thể thiếu;
  - mã mức: `INVALID_SYNTAX`, `INVALID_TLD`, `SUSPICIOUS_DOMAIN`, `DOMAIN_NOT_ACCEPTING_MAIL`;
  - không trả trạng thái tài khoản.
- Chuẩn hóa một lần bằng trim/lowercase.
- Giữ DNS fail-open cho lỗi tạm thời và timeout.
- Thêm cache `Map` ngắn hạn theo tên miền; cache phải phân biệt kết quả tồn tại/không tồn tại/lỗi, không cache lỗi tạm thành kết quả không tồn tại.
- Không ghi email đầy đủ/token/secret/link. Chỉ log trạng thái và email che bớt nếu logging cần thiết.

### Đăng ký

- Đăng ký dùng hàm pipeline chung trước mọi lookup tài khoản.
- Lớp 3 chỉ bị bỏ qua khi payload gửi `confirmEmailDomain` hoặc tên tương thích hiện có và checkbox được chọn.
- Tên miền trường/công ty trong cấu hình cho phép bỏ qua gợi ý lớp 3.
- Giữ tài khoản PENDING ở ngày tạo; ACTIVE vẫn `409 ACCOUNT_CONFLICT`.
- Khi PENDING tồn tại và token hết hạn hoặc tài khoản quá 24 giờ, cho đăng ký lại ghi đè PENDING đó sau khi đã kiểm tra lớp 1-4 và các ràng buộc SĐT.
- Không cho ghi đè PENDING vì input email nhầm: yêu cầu xác minh email mới và vô hiệu token cũ. Nếu ACTIVE tồn tại, trả thông báo hiện tại/giữ bảo mật.

### Xác minh và đổi email

- Màn hình sau đăng ký che email, ví dụ `d***@gmail.com`, và có nút resend/change email.
- Resend dùng pipeline cùng cấu hình và giữ response trung tính.
- Endpoint đổi email chỉ cho tài khoản PENDING_VERIFICATION của phiên người dùng; nếu thiếu/sai/pENDING ACTIVE thì không đổi.
- Đổi email chạy lại lớp 1-4, kiểm tra ACTIVE trùng, vô hiệu token xác minh cũ và gửi token mới.
- API không trả raw token/link.

### Job dọn PENDING

- Thêm job định kỳ xóa hoặc đánh dấu hết hạn tài khoản PENDING quá 7 ngày.
- Tạo log chỉ số lượng, không ghi danh sách email.
- Thích “đánh dấu hết hạn” nếu schema hiện tại không hỗ trợ xóa an toàn; kế hoạch triển khai sẽ đối chiếu migration hiện có trước code.

### Quên mật khẩu

- Mọi lỗi lớp 1-4 trả `400 INVALID_EMAIL` kèm `suggestion` khi có.
- Email hợp lệ qua 4 lớp trả cùng payload `200` cho ACTIVE/PENDING/missing.
- Chỉ ACTIVE tạo token/gửi mail.
- Giữ rate limit email/IP và thời gian tối thiểu/timing ngẫu nhiên nhẹ để sát độ trễ.

## 4. Frontend

- Cập nhật đăng ký/quên mật khẩu dùng các hàm chung trong [app.js](../../frontend/shared/app.js).
- Hiển thị màu đỏ ngay dưới ô email; nút thay bằng gợi ý chỉ áp dụng cho suggestion lớp 2/3.
- Checkbox đăng ký chỉ bỏ qua lớp 3; không bỏ qua lớp 1, 2, 4.
- Quên mật khẩu không gọi API nếu frontend phát hiện lỗi lớp 1-3; lỗi DNS chỉ backend xác nhận.
- Trang xác minh hiển thị email che bớt, resend và đổi email với trạng thái loading/rate limit.
- Cập nhật chuỗi thông báo cũ để đồng bộ với các code mới, không thêm thông tin tồn tại tài khoản.

## 5. Cấu trúc file và migration

- Code auth tiếp tục nằm trong `backend/src/auth`, UI trong `frontend` đúng domain.
- Cấu hình ở `backend/src/config/email-domains.json` hoặc tên tương đương sau khi đối chiếu pattern config hiện có.
- Không thêm file tài liệu/code vào root; mọi tài liệu nằm trong `docs`.
- Đổi schema/database chỉ khi đối chiếu thực tế cho thấy cần; migration mới phải idempotent và chỉ cho test/dev nếu quy trình dự án yêu cầu.

## 6. Test

### Backend table-driven

Tối thiểu các trường hợp:

- Được gợi ý: `gl.com`, `gil.com`, `gail.com`, `gmial.com`, `gmai.com`, `gmial.com`, `gnail.com`, `gmaill.com`, `gmail.co`, `gmail.con`, `gmail.cm`, `gmail.comm`, `gmail.com.com`, `gmailcom`, `gmail,com`, `a@@gmail.com`, `a b@gmail.com`, `a@gmail`, `a@.com`, `a@gmail..com`, `hotmal.com`, `yaho.com`, `outlok.com`, `iclod.com`.
- Qua: `gmail.com`, `outlook.com`, `yahoo.com.vn`, `hotmail.com`, `ten.ho+tag@gmail.com`, miền trường/công ty cấu hình.
- Phát hiện TLD lặp: `gmail.com.vn.vn`.
- Cờ checkbox chỉ bỏ qua lớp 3.

### DNS mock

- MX có record qua.
- Không MX fallback A/AAAA qua.
- ENOTFOUND/ENODATA chặn.
- SERVFAIL/EAI_AGAIN/timeout fail-open.
- Cache MX/DNS hoạt động ngắn hạn.

### Bảo mật và auth

- Quên mật khẩu existing/missing/PENDING cho cùng status và message hệt nhau.
- Không gửi mail PENDING/ADMIN_LOCKED/missing.
- PENDING quá 24 giờ/token hết hạn cho đăng ký lại ghi đè; ACTIVE không ghi đè.
- Resend/change email chạy đúng validator và vô hiệu token cũ.
- Login PENDING bị chặn.
- Không log email/token/secret/link đầy đủ.

### Frontend

- Gợi ý và nút thay email ở đăng ký/quên mật khẩu.
- Checkbox gỡ cảnh báo lớp 3 nhưng không gỡ lỗi lớp 1/2/4.
- Trạng thái sau đăng ký che email và chứa resend/change.
- So sánh chuỗi thông báo cũ qua test grep.

## 7. Kiểm tra hoàn tất

- Chạy test frontend liên quan auth/email.
- Chạy test backend email, password reset, verification và toàn bộ backend.
- Chạy `git diff --check`.
- Cập nhật [roadmap.md](../04-product/roadmap.md) và [changelog.md](../04-product/changelog.md) sau khi code/test đạt.
- Không commit.
