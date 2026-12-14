# Kế hoạch N1–N4 — Pháp lý, đăng ký, hồ sơ và email

## Nguồn và phạm vi

- Theo `docs/01-plan/business-flow.md` và `docs/02-design/spec.md`; không sửa hai tài liệu nguồn này.
- Giữ và tích hợp thay đổi chưa commit hiện có trong trang pháp lý, form đăng ký, footer, test, roadmap/changelog và kế hoạch Module 1; không ghi đè các thay đổi ngoài phạm vi.
- `docs/02-design/mockups/` chỉ đọc. Không thêm thư viện, không gửi email xác nhận, không commit/push.
- Chỉ đổi schema bằng đúng một cột mới: `users.favorite_sport VARCHAR(32) NULL`. Không sửa/xóa cột hay cấu trúc khác.

## N1 — Trang Điều khoản và Chính sách bảo mật

- Hoàn thiện `frontend/dieu-khoan.html` và `frontend/chinh-sach-bao-mat.html` để nội dung và giao diện khớp mockup tương ứng; không sửa các file mockup.
- Chỉ thêm một mục ngắn, cùng kiểu trình bày, nêu SĐT/email của hai bên chỉ được hiện cho A/B khi ghép thành công (`MATCHED`) nếu nội dung mockup chưa nói điều này.
- Giữ các liên kết trang công khai ở footer.
- Đối chiếu mockup với hành vi thật về thanh toán, hủy/hoàn tiền, dữ liệu thu thập/lưu trữ và bảo mật; giữ nguyên nội dung mockup và ghi rõ các chỗ khác trong báo cáo cuối, không tự “sửa cho đúng”.

## N2 — Đồng ý trong form đăng ký

- Sửa cả `frontend/dang-ky.html` và `frontend/auth/register.html`: bỏ hai khối văn bản nhúng cùng dòng “Bản đầy đủ” lặp; giữ một checkbox đồng ý và hai liên kết.
- Hai liên kết mở dialog đọc tài liệu toàn văn lấy trực tiếp từ hai trang N1 (iframe cùng origin, không tạo bản sao nội dung); đóng dialog không làm mất dữ liệu form.
- Checkbox mặc định bị khóa; chỉ mở khóa sau khi cả hai văn bản đã được mở và cuộn đến cuối. Có hướng dẫn rõ ràng.
- Hỗ trợ bàn phím, đóng bằng Escape, focus/điều hướng phù hợp và bố cục cuộn dùng được trên điện thoại.

## N3 — Lưu và hiện hồ sơ đăng ký

- Lưu dữ liệu đăng ký qua API/backend: `gender`, `skill_level` và `favorite_sport`; map `ADVANCED` từ form thành `GOOD` trong schema. Không thay các giá trị dữ liệu khác.
- Migration mới, riêng biệt và chạy lặp an toàn, chỉ thêm `users.favorite_sport VARCHAR(32) NULL`; chạy và xác minh trên `sportbooking_test`. Không chạy migration trên `sportbooking_dev`.
- Cập nhật các truy vấn đăng ký, session và hồ sơ để API trả đủ ba trường; cho phép cập nhật chúng qua API hồ sơ; trang `frontend/profile/profile.html` và `frontend/shared/app.js` tải, hiện, lưu đúng dữ liệu.
- Với tài khoản cũ chưa có giá trị, giữ `NULL`/rỗng; giao diện hiển thị “Chưa cập nhật”, không gán giá trị mặc định.
- Cập nhật tài liệu deploy hiện có để ghi bước chạy migration trên Render/TiDB và lệnh dành cho `sportbooking_dev`; chỉ ghi hướng dẫn, không chạy lệnh dev.

## N4 — Chuẩn hóa và xác minh email

- Frontend chuẩn hóa email bằng trim + chữ thường trước khi validate/gửi; kiểm định định dạng và độ dài, hiển thị lỗi gần trường.
- Backend tiếp tục chuẩn hóa, validate định dạng/độ dài và kiểm tra trùng trên giá trị chuẩn hóa trước khi tạo tài khoản.
- Dùng module `dns` có sẵn của Node để kiểm tra DNS tên miền nhận thư. Tên miền không tồn tại bị từ chối; lỗi mạng và timeout cho qua. Không thêm thư viện.
- Tiêm resolver/timeout vào kiểm thử để mọi test DNS độc lập mạng thật; không triển khai gửi email xác nhận.

## File dự kiến

- Frontend: `frontend/dieu-khoan.html`, `frontend/chinh-sach-bao-mat.html`, `frontend/dang-ky.html`, `frontend/auth/register.html`, `frontend/shared/app.js`.
- Backend: `backend/src/auth/auth.service.js`, `backend/src/auth/profile.service.js`, `backend/src/auth/repositories/user.repository.js`, `backend/src/auth/repositories/session.repository.js`, `backend/src/auth/middleware/require-auth.js`; thêm helper DNS nếu cần theo cấu trúc hiện tại.
- Kiểm thử: bổ sung test tập trung tại các test auth/profile/email hiện hữu và `frontend/tests/legal-pages.test.js`/`frontend/tests/profile-page.test.js`.
- Database/deploy: thêm một migration idempotent và runner an toàn dưới `infra/database/`; cập nhật `docs/03-build/deploy-module-11.md`.
- Sau khi hoàn tất mới cập nhật `docs/04-product/roadmap.md` và `docs/04-product/changelog.md`.

## Kiểm thử và xác minh

1. Thêm test cho các hành vi yêu cầu và chạy trước implementation để xác nhận FAIL.
2. Test N1/N2 kiểm tra nội dung và link trang, chỉ có một consent checkbox, dialog dùng đúng trang toàn văn, đủ hai lần cuộn mới bật checkbox, và form giữ nguyên dữ liệu.
3. Test N3 kiểm tra lưu/đọc/cập nhật dữ liệu, map `ADVANCED` → `GOOD`, tài khoản cũ `NULL` không bị tự điền; chạy migration hai lần và kiểm tra chỉ có cột mới trên `sportbooking_test`.
4. Test N4 kiểm tra định dạng, trim/lowercase, email trùng; DNS NXDOMAIN bị từ chối, lỗi mạng/time-out được cho qua bằng resolver giả.
5. Chạy `npm test` backend và `npm test -- --frontend` từ `backend/`; xác nhận PASS sau implementation. Không chạy migration trên `sportbooking_dev`.
6. Chỉ ghi giao diện đã xem nếu thực sự kiểm tra trong trình duyệt; nếu chưa xem, báo “CHƯA XEM”.
