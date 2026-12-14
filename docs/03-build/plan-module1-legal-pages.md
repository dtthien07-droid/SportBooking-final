# Kế hoạch — Hoàn thiện trang pháp lý Module 1

## Nguồn yêu cầu

- `docs/01-plan/business-flow.md`: đăng ký yêu cầu mở và đọc Điều khoản sử dụng cùng Chính sách bảo mật; hai văn bản phải công khai, không cần đăng nhập, có liên kết ở footer. Dịch vụ gồm đặt sân, giữ chỗ 10 phút, thanh toán mô phỏng, thông báo trong app và ghép đối.
- `docs/02-design/spec.md`: trang đăng nhập/đăng ký và footer phải liên kết tới hai trang pháp lý công khai.
- Business flow quy định SĐT/email của đối phương chỉ hiển thị cho hai bên A/B khi yêu cầu ghép ở trạng thái `MATCHED`; danh sách và người thứ ba không được nhận thông tin liên hệ.

## Phạm vi

- Tạo hai trang tĩnh tiếng Việt, đọc được khi chưa đăng nhập: `/dieu-khoan.html` và `/chinh-sach-bao-mat.html`.
- Thay placeholder ở footer dùng chung bằng liên kết đến hai trang.
- Thêm liên kết đến hai trang ở cả form đăng ký hiện hành `/dang-ky.html` và trang đăng ký cũ `/auth/register.html`.
- Rút gọn nội dung pháp lý nhúng trong hai form để nhất quán với trang công khai; giữ nguyên hai `.sb-legal-document`, nội dung cuộn và `termsAccepted` để không đổi logic đăng ký.
- Nội dung chỉ mô tả hành vi có trong hệ thống; nêu rõ SĐT/email chỉ được chia sẻ cho A/B sau khi ghép thành công (`MATCHED`). Không thêm cam kết về xóa dữ liệu, mã hóa, thời hạn lưu trữ, email hỗ trợ hoặc dịch vụ chưa được xác minh.
- Không sửa backend, API, đăng nhập, phân quyền, schema hoặc luồng đồng ý đăng ký.

## File dự kiến

- Tạo `frontend/dieu-khoan.html`.
- Tạo `frontend/chinh-sach-bao-mat.html`.
- Sửa `frontend/shared/footer.js`.
- Sửa `frontend/dang-ky.html` và `frontend/auth/register.html`, giữ nguyên cấu trúc mà `frontend/shared/app.js` cần để bật checkbox sau khi đọc đủ hai văn bản.
- Tạo test tập trung tại `frontend/tests/legal-pages.test.js` để kiểm tra trang công khai, liên kết footer/form, nội dung liên hệ khi `MATCHED`, và cấu trúc consent gate không đổi.
- Sau khi hoàn tất, cập nhật trạng thái liên quan trong `docs/04-product/roadmap.md` và ghi nhận trong `docs/04-product/changelog.md`.

## Kiểm thử

- Chạy `npm test -- --frontend` từ `backend/`.
- Chạy `npm test` từ `backend/`.
- Xác nhận không có thay đổi trong `backend/` hoặc `infra/`.

## Các mục Module 1 khác còn chờ xác nhận

- Smoke test thủ công bước 11 cho luồng đăng ký/đăng nhập/hồ sơ.
- Xác nhận trang hồ sơ với API thật; roadmap hiện chỉ ghi nhận kiểm tra giao diện bằng API giả.
- Quên mật khẩu được roadmap xếp là tùy chọn ở Module 14, không nằm trong phạm vi triển khai này.
