# Kế hoạch khắc phục Module 11 trên môi trường local

Ngày lập: 2026-12-11
Trạng thái: **Đã được duyệt; nguyên nhân schema đã khắc phục, E2E trình duyệt còn chờ phiên người dùng**

## Cập nhật thực hiện 2026-12-11

- Đã áp dụng và xác minh migration 011 trên `sportbooking_dev` sau khi người dùng cho phép. Không chạy seed/reset hoặc dùng booking 67 để thanh toán/test. Backend expiry job đã tự hết hạn booking 67 sau khi lock quá hạn; SELECT-only xác nhận booking `EXPIRED`, payment `PENDING`, slot 76254 `AVAILABLE`, không có matchmaking request. Không ghi dữ liệu để khôi phục.
- Đã bỏ mục menu “Tìm kiếm”, đổi trang chính thành `/phong-cho.html`, thêm redirect tương thích từ URL cũ, bộ lọc giờ bắt đầu và phân trang API. Trang chủ và phòng chờ tiếp tục lấy dữ liệu thật từ API.
- Integration test local `sportbooking_test` đạt: GET booking detail, GET pending hold, payment thành công tạo một request `SEARCHING`, list API và pagination. Fixture test được dọn; booking 67 không nằm trong test.
- Kết quả hiện tại: matchmaking service 12/12, payment integration 1/1, frontend 260/260, `node --check` và `git diff --check` đạt.
- API local chưa xác thực trả 401; browser chuyển route bảo vệ sang trang đăng nhập. Chưa có tài khoản test sẵn có được đăng nhập nên browser E2E payment/ghép vẫn **BLOCKED**; chưa thanh toán trên browser và chưa nghiệm thu Module 11 hoàn tất.

## 1. Kết quả điều tra đã xác minh

Chỉ đọc cấu hình hiện tại và database `127.0.0.1:3306/sportbooking_dev`; không chạy migration, không tạo payment, không thay đổi booking.

- Backend local port 3000 chạy với `MATCHMAKING_ENABLED=true`, `SLOT_GENERATOR_ENABLED=false`.
- Log backend cho thấy lỗi `ER_NO_SUCH_TABLE` / errno `1146` / SQLSTATE `42S02` trên các thao tác `GET /match-requests`, `GET /pending`, `GET /:id` và job `expireDueRequests`.
- Metadata `information_schema` xác nhận `match_requests` và `match_request_events` không tồn tại trong `sportbooking_dev`; các bảng nền booking, payment, notification, user và slot đều là InnoDB.
- API `GET /api/v1/bookings/:id` gọi `matchmakingService.getForBooking()` khi feature flag bật; hàm này truy vấn `match_requests`. Do đó payment page không tải được booking detail trước khi thanh toán.
- API `GET /api/v1/bookings/pending` gọi tiếp `getBooking()` cho booking đang chờ; lỗi tra match request làm header không tải được hold và hiện thông báo chung “Không thể cập nhật thông tin giữ chỗ”.
- Payment success có tạo match request trong cùng transaction khi booking có preference. Với hai bảng bị thiếu, transaction sẽ lỗi và rollback; không được bỏ qua bước này hoặc báo thành công giả.
- Booking `67` tồn tại: `PENDING`, payment `PENDING`, preference tìm đối đã lưu, lock còn hiệu lực tại thời điểm kiểm tra; chưa có payment attempt và không có match request. Không dùng booking này để thử thanh toán thật.
- Migration `011-create-match-requests.sql` chỉ tạo hai bảng mới và liên kết FK tới `bookings`/`users`; cả hai bảng chưa tồn tại. Chưa thực hiện migration do cần người dùng cho phép rõ ràng.
- Chưa có phiên đăng nhập trình duyệt được chia sẻ nên chưa thể đối chiếu Network của tài khoản hoặc xác nhận UI đã nhận code mới.

## 2. Bảng nguyên nhân → thành phần → hướng sửa

| Vấn đề | Nguyên nhân xác minh | Thành phần liên quan | Hướng sửa |
|---|---|---|---|
| Payment page lỗi hệ thống | `GET /api/v1/bookings/:id` gọi matchmaking, schema dev thiếu `match_requests` | `frontend/booking/payment-page.js`, `booking/bookings-api.js`, `backend/src/bookings/bookings.service.js`, `backend/src/matchmaking/matchmaking.service.js` | Chỉ sau khi được duyệt, áp dụng và xác minh migration 011; sau đó kiểm tra API GET với phiên chủ booking |
| Hold banner lỗi | `/bookings/pending` tải booking qua `getBooking`, tiếp tục truy vấn bảng matchmaking thiếu | `frontend/shared/header.js`, `backend/src/bookings/bookings.service.js` | Khôi phục schema đúng, giữ nguyên xử lý lỗi; xác minh API pending sau migration |
| Matchmaking list/API/job lỗi | Cả bảng request và event đều thiếu | `backend/src/matchmaking/matchmaking.repository.js`, `matchmaking.service.js`, `matchmaking.routes.js`, `backend/src/server.js` | Áp dụng migration 011 sau xác nhận; chạy API/test tích hợp local |
| “Tìm kiếm” là mục điều hướng riêng | Header và một số trang booking còn link/nhãn điều hướng tìm đối | `frontend/shared/header.js`, `lich-su-dat-san.html`, `chi-tiet-don-dat-san.html`, `dat-san-thanh-cong.html` | Bỏ mục khỏi header; đổi liên kết hữu ích thành “Xem phòng chờ” |
| Trang phòng chờ chưa định danh đúng | Trang hiện mang tên Tìm kiếm/Tìm đối chơi dù chức năng cần là danh sách phòng chờ | `frontend/tim-doi-choi.html`, `frontend/matchmaking/matchmaking-page.js`, trang chủ | Chuyển thành trang “Phòng chờ”, chỉ liên kết từ “Xem tất cả phòng chờ”; không tạo API hoặc module tìm kiếm mới |
| Filter/phân trang | API hiện chưa đủ bộ lọc/kết quả phân trang theo yêu cầu | `matchmaking.service.js`, `matchmaking.repository.js`, UI phòng chờ | Hoàn thiện bộ lọc trên API list hiện có; thêm phân trang và trạng thái tải/rỗng/lỗi |

## 3. Kế hoạch thực hiện sau khi duyệt

### A. Khôi phục schema và kiểm tra lỗi gốc

1. Xác nhận lại database đích đúng `127.0.0.1:3306/sportbooking_dev`.
2. Kiểm tra trạng thái các prerequisite/migration liên quan lần cuối và xác nhận runner sẽ không sửa schema ngoài phạm vi.
3. Chỉ khi người dùng cho phép, chạy đúng migration 011 đã kiểm tra: tạo `match_requests` và `match_request_events`; không chạy seed, reset, xóa dữ liệu hay thay `.env`.
4. Xác minh metadata cột, engine, FK, index, và xác nhận booking/payment hiện có không thay đổi.
5. Restart backend sau khi người dùng đồng ý; kiểm tra status/body API bằng phiên xác thực chủ booking, đọc backend log và đối chiếu request ID.

### B. Bỏ menu tìm kiếm riêng, giữ phòng chờ

1. Gỡ mục matchmaking khỏi header dùng chung và các header tĩnh của người chơi.
2. Chuyển trang danh sách thành **Phòng chờ** (không còn tiêu đề/trang “Tìm kiếm”); liên kết “Xem tất cả phòng chờ” trên trang chủ là đường dẫn chính.
3. Các nút từ booking detail/completion nếu cần sẽ mang tên “Xem phòng chờ”, không phải mục menu.
4. Trang chủ tải tối đa 4–6 yêu cầu `SEARCHING` còn hiệu lực qua API hiện có, không hiển thị PII; có carousel kéo/vuốt và empty state đúng câu chữ.
5. Phòng chờ toàn danh sách có filter môn/khu vực/ngày/khung giờ/mode/trình độ, xóa lọc, phân trang, loading/empty/error. Giữ điều kiện quyền/eligibility ở backend.

### C. Xác minh end-to-end thanh toán và ghép

1. Test unit các trạng thái không bật preference, RANDOM, CRITERIA, payment FAILURE/SUCCESS, idempotency và join cạnh tranh.
2. Chạy integration tests trên database test local sau khi xác minh runner chỉ dùng fixture tạm và cleanup; không dùng booking 67.
3. Browser: đăng nhập bằng tài khoản test sẵn có của người dùng; chọn booking test phù hợp và thanh toán theo hướng dẫn của người dùng. Không tự tạo tài khoản và không thanh toán booking dữ liệu hiện hữu.
4. Kiểm tra booking/payment/request/notification bằng SELECT-only sau thao tác test; không claim PASS nếu chưa có browser evidence.

## 4. File dự kiến

- `infra/database/migrations/011-create-match-requests.sql` (đã có; không sửa)
- `infra/database/migrate-bookings.js` (chỉ chỉnh nếu kiểm tra runner xác định cần thiết)
- `backend/src/bookings/bookings.service.js`
- `backend/src/bookings/bookings.repository.js`
- `backend/src/matchmaking/matchmaking.service.js`
- `backend/src/matchmaking/matchmaking.repository.js`
- `frontend/shared/header.js`
- `frontend/trangchu-user.html`
- `frontend/trangchu-user.js`
- `frontend/tim-doi-choi.html` hoặc trang phòng chờ được đổi tên
- `frontend/matchmaking/matchmaking-page.js`
- `frontend/booking/payment-page.js` (chỉ nếu phát hiện thêm lỗi sau khi schema được khôi phục)
- Test liên quan
- `docs/04-product/roadmap.md`, `docs/04-product/changelog.md` sau khi kết quả đã kiểm chứng

## 5. Ràng buộc

- Không migration/seed/reset/xóa dữ liệu nếu chưa được cho phép.
- Không thử thanh toán trên booking 67 hoặc booking dữ liệu thật khác.
- Không thay `.env`, không dùng TiDB/Render, không bật/tắt feature flag.
- Không commit/push/deploy và không discard thay đổi Git có sẵn.
- Không che lỗi API bằng empty state hoặc bỏ xác thực/kiểm tra nghiệp vụ.
- Giữ `SLOT_GENERATOR_ENABLED=false`.
