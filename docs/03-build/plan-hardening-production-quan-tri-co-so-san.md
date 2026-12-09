# Kế hoạch — Hardening production, ổn định database và quản trị cơ sở/sân

## Trạng thái

Đã duyệt; triển khai hoàn tất trong phạm vi; không deploy.

## Kiểm tra ban đầu

- Repository đúng là `dtthien07-droid/SportBooking-final`, nhánh `main`, remote `origin` đúng; worktree ban đầu sạch.
- README gốc đang ghi tên SportBooking-demo, nhưng remote và thư mục làm việc đều là SportBooking-final. Không sửa README ngoài phạm vi.
- Tên database production xác định là `sportbooking` từ cấu hình cục bộ và tài liệu dự án. Không đổi tên database.
- File `.env` cục bộ hiện trỏ tới TiDB nhưng khai báo `APP_ENV=development`; không hiển thị hoặc chỉnh sửa giá trị bí mật trong file này. Không khởi động server và không chạy test nào dùng cấu hình `.env` đó.
- Backend baseline không tích hợp: 43/43 đạt. Frontend baseline: 238/238 đạt.
- Không chạy integration suite trong baseline: có test thật ghi dữ liệu test và test slot-generator chủ động sinh khung giờ. Không migration, seed hoặc ghi dữ liệu TiDB.

## Nguyên nhân đã xác định

1. `database.js` chỉ chặn `sportbooking_system`, yêu cầu SSL cả với development, chưa giới hạn database production hoặc chặn root. TiDB có thể biểu diễn tài khoản root dưới tên có hậu tố `.root`.
2. Cookie secure mặc định `false` ở mọi môi trường; chỉ giá trị sai định dạng mới bị từ chối, chưa bắt buộc `true` trong production.
3. Slot generator hiện mặc định bật ở development và tắt ở test/production. Giá trị production tường minh `true` vẫn bật tác vụ khởi động; cần giữ mặc định an toàn và chỉ cho phép bật có chủ ý.
4. Lỗi truy vấn không có log production chẩn đoán có cấu trúc; lỗi 500 được trả thông báo chung. Log hiện có ở development có thể in toàn bộ stack/error, không bảo đảm loại bỏ SQL và dữ liệu nhạy cảm.
5. Hàng cơ sở có các nút Sửa/Xóa bị disable và không gắn handler; test frontend chủ động khẳng định trạng thái đó. Backend đã có PATCH cơ sở/sân và DELETE cơ sở với phân quyền, optimistic timestamp, transaction/audit và chặn mọi lịch sử booking. Chưa có API xóa sân; danh sách sân trong drawer đã nối sửa.

## Phạm vi dự kiến

- Backend: `backend/src/config/database.js`, `backend/src/auth/session.cookie.js`, `backend/src/facilities/slot-generator.js`, `backend/src/app.js`, `backend/src/server.js`, `backend/src/admin/admin.routes.js`, `backend/src/admin/facilities.service.js`.
- Frontend: `frontend/admin/admin-api.js`, `frontend/admin/facilities-page.js`, `frontend/quan-tri-san.html`.
- Test: cấu hình DB/cookie/slot generator; test quản trị cơ sở/sân và xử lý lỗi an toàn trong các test hiện hữu hoặc test mới tập trung.
- Docs sau khi hoàn tất: cập nhật dòng Module 3 trong `docs/04-product/roadmap.md` và thêm changelog; không sửa các module ngoài phạm vi.

## Hướng thực hiện

- Production chỉ chấp nhận database `sportbooking`, không chấp nhận tài khoản root (kể cả dạng tên TiDB kết thúc bằng `.root`) hoặc mật khẩu DB rỗng; test/development không bị áp guard production.
- `DB_SSL=false` được chấp nhận ở development để dùng MySQL/XAMPP localhost; production vẫn bắt buộc `DB_SSL=true`.
- Production bắt buộc `COOKIE_SECURE=true`; development giữ khả năng cookie không secure trên localhost.
- Slot generator mặc định tắt ngoài development, đặc biệt production; chỉ bật production khi được cấu hình tường minh. Không khởi động server hoặc gọi generator trong quá trình kiểm tra.
- Log lỗi DB chỉ gồm timestamp, DB error code/errno/sqlState, module/operation và request ID nếu có; không log message/stack, SQL, parameters, token, cookie, session hay dữ liệu cá nhân. API tiếp tục trả lỗi hệ thống chung cho lỗi nội bộ.
- Nối nút Sửa/Xóa cơ sở với API sẵn có. Bổ sung DELETE sân có optimistic timestamp, transaction và audit; từ chối xóa sân có booking reference/lịch sử để bảo toàn dữ liệu. Giữ nguyên middleware admin và validation hiện có.

## Kiểm chứng dự kiến

- `node --check` cho từng file JavaScript đã sửa.
- Chạy toàn bộ frontend test và backend test không tích hợp. Chạy test tích hợp chỉ khi xác nhận kết nối test giới hạn ở localhost; loại test slot-generator và mọi thao tác khởi động/sinh lịch.
- Test guard production cho database sai, user root, cấu hình đúng; test development/test không bị guard production chặn và `DB_SSL=false` hợp lệ ở localhost.
- Test cookie production thiếu/sai/đúng và development localhost; kiểm thử mặc định slot generator theo môi trường mà không gọi generator.
- Test log lỗi chỉ chứa trường cho phép và API không trả chi tiết DB; test phân quyền, validation, optimistic timestamp và ràng buộc booking khi sửa/xóa.
- Đối chiếu kết quả với baseline 43 backend test không tích hợp và 238 frontend test.

## Kết quả triển khai

- Backend không tích hợp: 53/53 đạt (baseline 43/43); frontend: 239/239 đạt (baseline 238/238).
- `node --check` cho JavaScript trong phạm vi và `git diff --check` đạt.
- Unit tests xác nhận guard database production (bao gồm từ chối mật khẩu rỗng), SSL development/test, cookie production/development và chặn khởi tạo app production khi cookie không secure, mặc định slot generator, log DB an toàn/request ID, quyền admin và xóa sân có optimistic timestamp/transaction/audit; booking history bị chặn.
- Thử kết nối đọc-only tới MySQL loopback với `DB_SSL=false` thất bại ở bước xác thực (`ER_ACCESS_DENIED_ERROR`) do không có thông tin đăng nhập local phù hợp. Cấu hình trả về `ssl: false` đã được test; không có dữ liệu được ghi.
- Không chạy integration suite, server, migration, seed hoặc slot generator; không kết nối TiDB.

## Giới hạn

- Không chỉnh sửa `.env`, không khởi động ứng dụng, không chạy migration/seed, không gọi TiDB hoặc sinh lịch, không deploy.
- Không đổi schema và không mở rộng sang Module 9, Module 11 hoặc module khác.
