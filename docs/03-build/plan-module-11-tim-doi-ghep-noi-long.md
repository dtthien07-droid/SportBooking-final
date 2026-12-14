# Module 11 — Kế hoạch tìm đối, ghép và nới lỏng (FR-13–15)

Ngày khảo sát: 2026-12-11  
Trạng thái: **Đã được duyệt để triển khai. DB local được phép xác minh và dùng cho migration/integration test chỉ sau khi xác nhận đúng `sportbooking_test`.**

Kế hoạch này dựa trên nội dung hiện có trong [`business-flow.md`](../01-plan/business-flow.md), [`spec.md`](../02-design/spec.md), [`roadmap.md`](../04-product/roadmap.md) và mã nguồn ở worktree hiện tại. Các tài liệu nguồn có thay đổi chưa commit; chỉ tích hợp các yêu cầu Module 11 đã được người dùng nêu, không ghi đè nội dung khác.

## 1. Hiện trạng đã xác minh

- Roadmap đánh dấu Module 11 — Tìm đối, ghép, nới lỏng — **Chưa làm**; Module 12 đã có polling 5 giây ở một số trang booking.
- Backend hiện dùng Node.js/Express, CommonJS, `mysql2` và transaction InnoDB; schema migrations gần nhất đang có số `010`. Chưa có bảng hay module `match_requests`.
- `bookings.match_preference` đã được thêm ở migration 004. Khi `MATCHMAKING_ENABLED` không bật, `app.js` truyền `false` vào bookings service; `/auth/me` trả feature flag và frontend chỉ gửi preference khi flag là `true`. `.env.example` đặt flag `false`. Không đọc `.env` thật và không xác định trạng thái flag đang chạy.
- Booking được tạo `PENDING` với payment `PENDING`; payment thành công được xử lý trong transaction: payment chuyển `PAID`, booking chuyển `CONFIRMED`, slots chuyển `BOOKED`, notification và ticket được ghi. Payment thất bại không xác nhận booking.
- Booking service hiện xác thực sở hữu khi hủy, hoàn tiền theo Module 6, giải phóng slot và đặt `match_preference = NULL`. Hủy sự cố của Admin có transaction riêng trong admin service. Chưa có xử lý yêu cầu/đối thủ liên quan vì module ghép chưa tồn tại.
- Booking đặt sân khóa các hàng `time_slots` theo ID trong transaction; unique court/date/start và trạng thái slot chống hai booking cùng chiếm một slot. Không có logic hiện tại để kiểm tra một người có booking ở sân khác trùng thời gian.
- `notifications` đã hỗ trợ category `MATCH`; backend cho phép lọc category này, frontend đã có kiểu hiển thị MATCH. Tab MATCH trong `thong-bao.html` vẫn `disabled` và JS bỏ qua thao tác chọn tab.
- Frontend đã có lựa chọn tìm đối ở trang đặt sân, khu vực trạng thái ghép ở chi tiết booking, khu “các trận đang chờ đối thủ” ở trang chủ và navigation/placeholder ghép đối. Chi tiết booking hiện chủ động ẩn các trạng thái và vô hiệu hóa nút. `chi-tiet-san.js` chưa có tương tác tìm đối. Một số liên kết trỏ tới `tim-doi-choi.html`, nhưng trang đó chưa tồn tại.
- Server chạy job booking hết hạn mỗi phút; chưa có job hết hạn yêu cầu ghép.
- `migrate-bookings.js` có cơ chế kiểm tra schema/foreign key và áp dụng một số migration theo từng hàm. Trong worktree hiện tại, migration 010 tồn tại nhưng runner không có bước áp dụng 010; kiểm tra migration 009 trong runner đã đòi cột `is_anonymous`, trong khi file 009 hiện tại chưa tạo cột đó. Cần xác minh tình trạng migration trên DB được phép và xử lý điểm này trước khi dựa vào runner để áp dụng 011.
- Test tích hợp hiện yêu cầu `APP_ENV=test`, `DB_NAME=sportbooking_test`, host `127.0.0.1:3306`, SSL tắt và slot generator tắt; một số test có fixture và cleanup. Không chạy test trong giai đoạn này vì test runner có thể kết nối và ghi DB.
- Người dùng đã duyệt: tự tạo request trong transaction khi payment SUCCESS nếu có preference; coi mọi booking `CONFIRMED`/`PENDING` còn lock giao nhau trên mọi sân là conflict; đóng góp = 50% tổng giá snapshot tất cả khung booking, làm tròn `CEILING`; B phải khai báo format nếu request yêu cầu, kể cả `RANDOM`; từ chối nếu thiếu profile cần thiết cho `CRITERIA`; ghi `JOIN_REQUESTED` và `MATCHED` như hai sự kiện/thông báo riêng; ghi lỗi kỹ thuật theo event/correlation ID khi DB khả dụng và không hứa in-app notification khi DB outage.

## 2. Nguồn nghiệp vụ/thiết kế áp dụng

- Business-flow mục 4.2 và quy tắc 6–8: A là chủ booking; B là user khác, không có sân trùng giờ; ghép cùng sân/cùng khung; một người hoặc một đại diện đội; ngẫu nhiên hoặc theo giới tính/trình độ/thể thức; B đóng góp 1/2 giá sân trực tiếp; hủy booking sau khi ghép phải báo B.
- Business-flow quy tắc 7: chu kỳ tìm kết thúc tại `min(cycle_started_at + 10 phút, giờ bắt đầu slot đầu - 10 phút)`; chu kỳ đầu hết hạn vào `WAITING_RELAX` với 10 phút quyết định; tối đa một lần nới lỏng, chỉ bỏ điều kiện giới tính và trình độ; deadline phải còn cho phép chu kỳ hai kết thúc trước slot đầu 10 phút.
- Spec mục 4: đề xuất bảng `match_requests` với `booking_id UNIQUE`, trạng thái, tiêu chí, người tham gia, mã ghép unique, đóng góp và các deadline/index.
- Spec mục 5.4: đề xuất API mở, liệt kê, xin ghép, nới lỏng và hủy; mục 6 yêu cầu tác vụ hết hạn chạy lặp an toàn; mục 7 yêu cầu transaction/khóa hàng và kiểm tra lại tiêu chí, booking B, khung giờ trước commit.
- Spec giao diện yêu cầu hiển thị trạng thái chu kỳ và deadline; booking detail/history phải phản ánh kết quả. Roadmap mô tả Module 11 chưa triển khai.

## 3. Kế hoạch triển khai sau khi duyệt

### 3.1 Database và migration

1. Xác minh đích DB local, engine và schema hiện tại chỉ sau khi được duyệt rõ ràng; tuyệt đối không dùng `sportbooking_system`, TiDB, Render hoặc DB chứa dữ liệu cần bảo toàn.
2. Tạo `infra/database/migrations/011-create-match-requests.sql` sau migration 010:
   - InnoDB, `utf8mb4`; FK tới bookings, owner user và matched user.
   - `booking_id UNIQUE`; `match_code UNIQUE`; index cho `(status, cycle_expires_at)`, `(status, relax_decision_expires_at)`, `(owner_user_id, status)`.
   - Trạng thái `SEARCHING`, `WAITING_RELAX`, `MATCHED`, `CANCELLED`, `EXPIRED`; giới hạn relaxation một lần bằng validation server và constraint phù hợp MariaDB 10.4.
   - Giữ thông tin giá/đóng góp trong match request, không tạo payment hoặc bảng thanh toán mới.
   - Thêm bảng `match_request_events` bất biến cùng migration để ghi transition, actor, event key, lỗi đã làm sạch và correlation ID; unique event key chống duplicate, index theo request/booking, event type và lỗi.
3. Bổ sung nhận diện, áp dụng và xác minh migration 011 trong `infra/database/migrate-bookings.js` theo kiểu từ chối schema áp dụng dở dang hiện có. Trước khi chạy, xác minh và xử lý tương thích migration 010 đang có trong worktree; không tự chạy migration.

### 3.2 Backend

1. Tạo domain `backend/src/matchmaking/` gồm routes, service và repository; mount trong `backend/src/app.js`, yêu cầu xác thực và feature flag ở backend. Khi flag tắt, không cho đọc/ghi tính năng qua API; không tự thay đổi cấu hình môi trường.
2. API dự kiến theo spec:
   - `GET /api/v1/match-requests` và `GET /api/v1/match-requests/:id`: danh sách phù hợp và chi tiết an toàn; A/B mới xem được kết quả riêng.
   - Tự tạo request sau payment SUCCESS trong cùng transaction với booking CONFIRMED nếu có `match_preference`; `POST /api/v1/bookings/:id/match-requests` chỉ do chủ booking gọi để đảm bảo/tạo idempotent hoặc retry request từ preference đã lưu.
   - `POST /api/v1/match-requests/:id/join`: chỉ user khác chủ; kiểm tra trạng thái/deadline, mọi tiêu chí, hồ sơ đủ dữ liệu, booking xung đột trên mọi sân và request khác của B giao nhau.
   - `POST /api/v1/match-requests/:id/relax` và `/cancel`: chỉ chủ request; hủy chỉ đổi request, kể cả sau match, không đổi booking/payment/slot.
   - Admin chỉ đọc KPI trên `/api/v1/admin/dashboard` và timeline `/api/v1/admin/match-requests/events`; không có API Admin can thiệp kết quả.
3. Xử lý cạnh tranh là ưu tiên cao nhất:
   - Join dùng transaction; khóa match request bằng `SELECT ... FOR UPDATE`, kiểm tra lại `SEARCHING` và deadline ngay trước update.
   - Khóa user và các booking/slot/request liên quan theo thứ tự ổn định; kiểm tra mọi booking `CONFIRMED` và `PENDING` còn lock chồng giờ (mọi sân) và request khác của B có thời gian giao nhau.
   - `CRITERIA`: khớp mọi criterion A đã chọn; thiếu/null profile field cần xác minh thì không đủ điều kiện. `RANDOM`: bỏ lọc gender/skill nhưng vẫn kiểm tra format đã chọn và các điều kiện chung.
   - Tạo request sau payment SUCCESS trong transaction xác nhận. Nếu đến lúc thanh toán lead time đã dưới 30 phút, vẫn xác nhận booking/payment, không tạo request, ghi event và thông báo A lý do. Lỗi kỹ thuật tạo request rollback toàn transaction; không báo payment thành công khi transaction chưa commit.
   - `booking_id UNIQUE` và `match_code UNIQUE` là lớp bảo vệ DB. Chỉ tạo một mã `SPB-MATCH-xxxx` sau khi một join thắng; request sau trả `409 MATCH_ALREADY_JOINED` hoặc mã lỗi tương đương, không ghi thêm notification.
   - Ghi trạng thái, `match_request_events` và notifications trong cùng transaction; event key riêng chống notification/event trùng khi API/job chạy lại.
4. Hết hạn: job server-side chạy mỗi phút, không phụ thuộc lượt truy cập. Mỗi chu kỳ tối đa 10 phút, deadline `min(cycle_started_at + 10 phút, first_slot_start - 10 phút)`. Chu kỳ đầu → `WAITING_RELAX` + cửa sổ quyết định tối đa 10 phút + notification A; nới lỏng mở chu kỳ hai tối đa 10 phút, giữ format/sân/giờ; hết deadline/cửa sổ hoặc không còn thời lượng dương trước cutoff → `EXPIRED`. `EXPIRED` không đổi booking `CONFIRMED`, payment, slot `BOOKED` hay refund.
5. Tích hợp vòng đời booking:
   - Khi user hủy booking hoặc Admin hủy sự cố, chuyển request liên quan sang `CANCELLED` cùng transaction. Nếu đã ghép, báo B; không tạo thay đổi payment/refund ngoài luồng hiện hữu.
   - Notification category `MATCH` theo sự kiện tạo request, xin ghép, match, chờ/nới lỏng, hết cửa sổ, hết hạn, chủ hủy, booking hủy sau match và lỗi xử lý. Lỗi nghiệp vụ trả inline/API; lỗi kỹ thuật được ghi correlation ID/event và báo user nếu DB còn ghi được. DB outage không thể bảo đảm in-app notification.
6. Admin: thêm count toàn lịch sử cho tổng request và từng status, số lỗi processing, timeline/event list đọc-only trong Dashboard; không có quyền sửa kết quả hay can thiệp match.

### 3.3 Frontend

1. Dùng `frontend/booking/booking-page.js` và phần lựa chọn sẵn có trên `dat-san.html` để gửi preference khi flag bật; giữ disabled/placeholder khi tắt.
2. Nối trạng thái từ API vào `frontend/booking/booking-detail-page.js` và các panel có sẵn trong `chi-tiet-don-dat-san.html`: đang tìm, chờ nới lỏng, đã ghép, đã hủy, hết hạn; hiện mã ghép, đối tác và đóng góp khi phù hợp; hành động chỉ xuất hiện theo quyền/trạng thái.
3. Tích hợp danh sách request phù hợp vào khu lịch/khung giờ và khu matchmaking có sẵn trên trang chủ; thao tác xin ghép hiển thị kết quả rõ ràng, cập nhật sau xung đột.
4. Cho lịch sử booking hiển thị tình trạng match của A và kết quả của B theo dữ liệu server, không dựng dữ liệu mẫu.
5. Hoàn thiện `tim-doi-choi.html` đang được liên kết nhưng chưa tồn tại, dùng cho danh sách/kết quả của B và tái sử dụng shell/panel giao diện hiện có.
6. Mở tab `MATCH` ở `thong-bao.html` và bỏ nhánh chặn tab trong `notifications-page.js`; điều hướng tới trang có kiểm tra quyền A/B.
7. Poll trạng thái match tối đa 5 giây, dừng khi tab ẩn/trang rời theo pattern hiện có; không dùng polling làm cơ sở bảo vệ nghiệp vụ.

### 3.4 Kiểm thử

- Backend service/unit: validation mode/criteria, ownership, CONFIRMED + PAID, lead time 30 phút, request trùng, contribution/deadlines, WAITING_RELAX/relax một lần, disabled flag.
- Backend integration trên DB local đã được xác nhận riêng: không phải chủ; payment chưa PAID; booking chưa đủ thời gian; xung đột; tiêu chí gender/skill/format; join song song hai B (một thành công, một 409); một match code và tối đa một bộ notification; deadline/job chạy lặp; relax hết hạn/chu kỳ hai; cancel request không cancel booking; cancel booking sau MATCHED thông báo B và giữ nguyên kết quả refund Module 6.
- Admin tests: ADMIN role, KPI theo từng status/error, event history phân trang/lọc và không có mutation/intervention.
- Frontend tests: mở/tạo yêu cầu từ booking hợp lệ; danh sách phù hợp; join thành công và lỗi conflict; relax/cancel; đủ năm trạng thái; notification MATCH; admin dashboard/event history; polling 5 giây và không poll khi tab ẩn.
- Chạy test frontend và unit không cần DB trước; integration chỉ sau khi người dùng duyệt DB local, xác minh chính xác target `sportbooking_test` và migration. Không seed/reset/xóa dữ liệu dùng chung.
- Không báo PASS nếu chưa có output test tương ứng. Browser smoke test local chỉ thực hiện khi có backend/DB local được xác nhận.

### 3.5 Tài liệu sau khi hoàn tất

Sau khi triển khai và kiểm thử, cập nhật trực tiếp phần Module 11 trong `docs/04-product/roadmap.md` và thêm changelog; cập nhật spec/business-flow chỉ khi người dùng duyệt thay đổi nghiệp vụ cần thiết. Không sửa nội dung Module 1–10 ngoài phần tích hợp booking/payment/notification bắt buộc.

## 4. Các quyết định đã xác nhận

1. **Thể thức của B:** B khai báo format nếu request có format; phải khớp kể cả `RANDOM`, vì mode này chỉ bỏ lọc giới tính và trình độ.
2. **Profile thiếu:** từ chối `CRITERIA` nếu thiếu dữ liệu profile cần để đối chiếu.
3. **Notification join/match tức thời:** lưu event `JOIN_REQUESTED` và `MATCHED` riêng; A nhận thông báo riêng cho từng sự kiện, A và B đều nhận thông báo thành công. Mỗi event dùng khóa idempotency.
4. **Lỗi hệ thống:** ghi event đã làm sạch với correlation/request ID và thông báo user nếu DB ghi được. Khi DB không khả dụng, trả lỗi rõ và ghi server log nếu có thể; không cam kết in-app notification.
5. **Làm tròn khoản 50%:** `CEILING` tới VND kế tiếp khi tổng giá snapshot là số lẻ.
6. **Database:** người dùng cho phép xác minh và dùng `sportbooking_test` local cho migration/integration test sau khi xác nhận target. Không dùng DB từ xa hoặc `sportbooking_system`; không seed/reset/xóa dữ liệu.
7. **Lead time giảm trước payment:** nếu booking preference còn nhưng lúc payment thành công slot đầu còn dưới 30 phút, vẫn xác nhận booking/payment, không mở request, ghi event và báo A lý do.

## 5. Kết quả giai đoạn khảo sát

- Chưa có module ghép thực tế ở backend/database; FR-13–15 mới có preference booking, feature flag, notification category và placeholder UI.
- Migration dự kiến tiếp theo là 011, nhưng trạng thái áp dụng migration 010 trên DB chưa được xác minh; không thể khẳng định migration nào đã chạy.
- Business-flow/spec và kế hoạch đã được cập nhật theo các quyết định đã xác nhận. Việc dùng DB chỉ giới hạn `sportbooking_test` local sau khi xác minh target; không seed/reset/xóa dữ liệu, không thay đổi `.env` và không bật feature flag.
- Giữ nguyên toàn bộ thay đổi sẵn có trong worktree.
