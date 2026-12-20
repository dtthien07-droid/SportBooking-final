# Roadmap — SportBooking
- Vé điện tử (FR-07): trang hoàn tất có QR cục bộ và trang vé điện tử dùng chung payload văn bản; icon SVG không phụ thuộc font Material Symbols; kiểm tra trình duyệt local do người dùng xác nhận ngày 14/12/2026: **Hoàn thành (local)**.

Nguồn: [docs/01-plan/business-flow.md](../01-plan/business-flow.md). Cập nhật trạng thái sau mỗi tính năng xong.

Trạng thái: Chưa làm / Đang làm / Xong / Hoàn thành (local)

| # | Module | Mã | Nhóm | Trạng thái | Ghi chú |
|---|---|---|---|---|---|
| 1 | Đăng ký, đăng nhập, phân quyền, hồ sơ | FR-01, FR-03 | Cốt lõi | Hoàn thành (local) | N1–N4: đăng ký/đăng nhập, phân quyền, hồ sơ và hai trang pháp lý công khai; dialog đăng ký đọc trực tiếp toàn văn, chỉ đồng ý sau khi đọc hết cả hai; hồ sơ lưu/hiện/cập nhật giới tính, môn và trình độ; email chuẩn hóa và kiểm tra DNS theo quy tắc fail-open mạng/time-out. Người dùng xác nhận kiểm tra thủ công local: đăng ký, đăng nhập, hồ sơ, phân quyền, Điều khoản và Chính sách đều đạt (14/12/2026). Backend tests 202/202; frontend tests 372/372. Migration `users.favorite_sport VARCHAR(32) NULL` đã chạy trên `sportbooking_test` và `sportbooking_dev` local; chưa chạy trên Render/TiDB. |
| 2 | Seed 29 sân, khung giờ, API sân, trang chủ, tìm sân | FR-04, FR-05 | Cốt lõi | Xong | API khách cho danh sách/trang chủ/tìm sân/chi tiết chỉ công khai cơ sở đang mở có ít nhất một sân con hoạt động; dùng `Cache-Control: no-store`; cơ sở không đủ điều kiện trả 404 ở trang chi tiết. Job tự sinh khung giờ nền mỗi giờ theo `SLOT_DAYS_AHEAD` (mặc định 14, UTC+7), đọc giờ hoạt động từng cơ sở và giá từng sân, chỉ chèn khung thiếu, bỏ khung đã qua, giữ nguyên LOCKED/BOOKED. 09/12/2026 đã sinh 5.941 slot cho 09/12–22/12/2026; chạy lần hai zero slot. |
| 3 | Admin quản lý cơ sở, sân, khung giờ, giá | FR-04 | Cốt lõi | Hoàn thành | Đã triển khai giao diện thêm/sửa/xóa/khóa cơ sở và sân, preview, upload gallery ảnh, geocoding/map, cập nhật qua polling và modal lịch sử giá. Xóa cơ sở/sân bị chặn nếu từng có booking history; đề xuất tạm khóa. Giá mới cập nhật các slot AVAILABLE tương lai trong transaction cùng lịch sử giá và audit; slot LOCKED/BOOKED và snapshot đơn cũ giữ nguyên. Migration 014 (gallery) và 015 (price_history) đã chạy/xác minh trên sportbooking_test local, chưa chạy Render. Test hiện tại: frontend 386/386, backend 216/216. Giao diện Admin đã được xác nhận hoàn thành. |
| 4 | Đặt sân, giữ chỗ 10 phút, chống đặt trùng | FR-06, FR-12 | Cốt lõi | Hoàn thành (local) | Booking flow backend and integration coverage are implemented. Pending booking conflicts include `pending_booking_id` and `remaining_seconds`; expired PENDING holds are expired and released inside the create transaction; authenticated `GET /bookings/pending` returns only the caller's active hold. The shared header shows the active hold, countdown, continue-payment and cancel actions on every authenticated page using the shared header, except the documented hidden pages; create/cancel/successful payment refresh it immediately. `npm test` on `sportbooking_test`: 34/34. Người dùng xác nhận kiểm tra trình duyệt local ngày 14/12/2026: đặt sân, chặn đặt trùng, hết hạn giữ chỗ và hủy đơn đạt; trang thanh toán kiểm tra lại trạng thái từ server khi countdown về 00:00, giữ luồng thành công nếu đã thanh toán, và chuyển đơn chưa thanh toán sang thông báo hết hạn với tự chuyển về trang chủ sau 5 giây. Người dùng xác nhận thêm các tiêu chí 4.1–4.3, 4.7 (bao gồm tài khoản khác thấy khung giờ đang giữ) và 4.8 đều đạt local. |
| 5 | Thanh toán giả lập, vé QR | FR-07 | Cốt lõi | Hoàn thành (local) | Trang thanh toán lấy Bước 2 từ mockup, hiển thị dữ liệu API; nút xác nhận gửi SUCCESS, FAILURE chỉ hiện với `?demo=1`. QR chuyển khoản được vẽ cục bộ từ `SPORTBOOKING|<booking_code>|<amount_due>`, không phải VietQR; QR vé vẫn encode mã booking. Thanh bước dùng chung trên `dat-san.html`, `thanh-toan.html` và `dat-san-thanh-cong.html`. Frontend tests 26/26, `npm test` trên `sportbooking_test` 34/34; người dùng xác nhận kiểm tra trình duyệt local ngày 14/12/2026: thanh toán và vé QR đạt. Thông báo thuộc module 8; hủy/hoàn tiền thuộc module 6. |
| 6 | Hủy và hoàn tiền | FR-08 | Cốt lõi | Xong | Hủy PENDING/CONFIRMED trong transaction; hoàn 100%/50%/0% trên `paid_amount`, preview chỉ chủ đơn, giải phóng slot và xóa `match_preference`; job chuyển đơn đủ giờ sang COMPLETED mỗi phút. Preview có `seconds_until_start` và `server_time`; popup có đếm ngược/mức hoàn và khóa hủy khi đã bắt đầu. Migration 006 đã áp dụng/xác minh trên `sportbooking_test`; backend `npm test` 52/52 hai lượt; người dùng xác nhận kiểm tra hủy đơn trên trình duyệt local ngày 14/12/2026. Quy tắc hoàn tiền/preview chưa được xác nhận trong lượt kiểm tra này. |
| 7 | Lịch sử đặt sân | FR-09 | Cốt lõi | Xong | Lịch sử/chi tiết, điều hướng quay lại an toàn, API tóm tắt theo user, tìm kiếm mã/cơ sở và lọc môn; thẻ khóa ảnh, giới hạn địa chỉ, nút Hủy nhanh theo trạng thái server, icon SVG và nhóm nút tự xuống dòng. Sau hủy, lấy lại chi tiết từ server, dựng lại riêng thẻ bằng renderer chung, cập nhật summary; thông báo nằm ngoài thẻ và tự ẩn. Thẻ Trận ghép: chủ đơn mở chi tiết booking, người xin ghép chỉ mở kết quả; tab Tất cả gộp match của chủ vào booking và đếm theo thẻ, tab Trận ghép giữ nguyên; badge Tất cả là số booking cộng trận ghép của người khác, còn Trận ghép đếm mọi trận; số đếm dùng chung phép tính và ổn định qua tab, reload, polling; link Xem trận ghép nằm trên booking. Live Radar trên chi tiết đơn thêm link xem thông tin đối thủ chỉ khi `MATCHED`; trang kết quả khử tên sân/cơ sở trùng nhau. GET lịch phía frontend bỏ qua cache; HTTP create→SUCCESS→cancel→GET lịch trống→đặt lại đạt; backend `npm test` 205/205, frontend hiện tại 381/381. Kiểm thử thủ công trên trình duyệt ngày 15/11/2026 (người dùng xác nhận): đăng nhập và các chức năng chính hoạt động; không còn lỗi tải dữ liệu, chuyển hướng bất thường hoặc lỗi JavaScript ảnh hưởng nghiệp vụ. Thay đổi mới giao diện: **CHƯA XEM**. |
| 8 | Thông báo trong app | FR-17 | Cốt lõi | Xong | API riêng theo user; các sự kiện thanh toán, hết hạn và hủy đơn được phân bổ đúng BOOKING_HOLD/PAYMENT trong transaction, không đổi schema. PAYMENT được ghi trước BOOKING_HOLD; API sắp `created_at DESC, id DESC`; tab lọc đúng category. Trang và popup chuông dùng chung kiểu SVG/màu theo loại, thẻ 3 vùng, nhãn/trạng thái chưa đọc, nút hành động và khử tên sân/cơ sở trùng; đọc một tin cập nhật số đếm tại chỗ. Backend `npm test` 93/93, frontend 232/232. Kiểm thử thủ công trên trình duyệt ngày 15/11/2026 (người dùng xác nhận): đăng nhập và các chức năng chính hoạt động; không còn lỗi tải dữ liệu, chuyển hướng bất thường hoặc lỗi JavaScript ảnh hưởng nghiệp vụ. |
| 9 | Đánh giá sân | FR-18 | Nâng cao | Hoàn thành (local) | Review theo trạng thái booking `COMPLETED`, giới hạn một review/booking; hỗ trợ tạo/sửa, ẩn danh, summary/list công khai và quản trị ẩn review. Test backend `npm test` trên `sportbooking_test`: 194/194; frontend: 345/345 (14/12/2026). Giao diện Module 9 do người dùng kiểm tra thủ công trên local và xác nhận đạt. Chưa triển khai Render/TiDB. |
| 10 | Admin: dashboard, quản lý user, booking ngoại lệ | FR-10, FR-11, FR-19 | Cốt lõi | Xong | Sửa ghi admin, thông báo cho khách và đồng bộ giờ/giá đã qua HTTP tests tập trung trên `sportbooking_test`; không migration/đổi schema. `node --check`: 127 file đạt. Bổ sung xuất Excel dùng module chung cho Dashboard, Người dùng, Cơ sở & Sân, Khung giờ & Giá; Đơn đặt sân giữ xuất hiện tại qua module chung. Backend `npm test`: 93/93; frontend: 232/232. Schema `sportbooking_dev` đã đối chiếu chỉ đọc, đủ bảng/cột; không migration/đổi schema. Kiểm thử thủ công trên trình duyệt ngày 15/11/2026 (người dùng xác nhận): đăng nhập, phân quyền và các chức năng chính hoạt động; không còn lỗi JavaScript ảnh hưởng nghiệp vụ. Bổ sung lọc booking hợp lệ theo user tồn tại và cutoff 2026-11-15 17:00 UTC; `sportbooking` SELECT xác nhận 66 tổng → 2 hợp lệ, các kỳ today/7d/30d đều khớp dashboard/danh sách/sáu nhóm trạng thái; 2 slot đặt hợp lệ trong tuần 16–22/11. |
| 11 | Tìm đối, ghép, nới lỏng | FR-13–15 | Nâng cao | Hoàn thành (local) | Luồng tìm/ghép/nới lỏng, lịch sử và quyền A/B đã được kiểm thử trên local; liên hệ chỉ trả cho hai bên ở `MATCHED`, trạng thái Hết hạn/Đã hủy tách biệt, yêu cầu bóng đá khai trình độ đội và đội nam/nữ. Vai trò xin ghép theo thể thức: `SINGLES` → `INDIVIDUAL`, `DOUBLES` → `TEAM_REP`; backend xác thực và request cũ không có `format` vẫn tương thích. Người dùng xác nhận kiểm tra thủ công thay đổi vai trò trên local đạt. Trang kết quả ghép chỉ hiển thị tên cơ sở/sân một lần khi trùng; giao diện thay đổi này **CHƯA XEM**. Backend `npm test` trên `sportbooking_test`: 205/205; frontend hiện tại: 381/381. Giao diện Module 11 do người dùng kiểm tra thủ công trên local và xác nhận đạt; người dùng cũng xác nhận lịch ngày 27/12 đã có khung giờ. Chưa triển khai Render/TiDB; cần áp dụng/xác minh migration 011 và 012 trên đúng môi trường trước khi deploy. |
| 12 | Realtime (polling 5 giây) | FR-16 | Nâng cao | Hoàn thành (local) | Có poll dữ liệu 5s: header khách — chuông + banner giữ chỗ (`shared/header.js:296`, dừng khi tab ẩn); lưới khung giờ (`chi-tiet-san.js:760–764`); lịch sử (`booking/booking-history-page.js:669`); chi tiết đơn (`booking/booking-detail-page.js:399`); trang tìm đối (`matchmaking/matchmaking-page.js`, dừng khi tab ẩn); 5 trang admin qua `admin/admin-shell.js:114` (mặc định 5000ms, lùi 10/20/30s khi lỗi) với ETag/304. Người dùng xác nhận kiểm tra thủ công Module 12 trên local bằng hai trình duyệt và hai tài khoản, đều đạt. Không áp dụng polling theo thiết kế (trang tĩnh hoặc chỉ đếm ngược): trang chủ, tìm sân, danh sách thông báo (chuông vẫn poll qua header), vé điện tử, hoàn tất, hồ sơ, thanh toán (chỉ đếm ngược 250ms). Chỉ xác nhận hoàn thành trên local; chưa có xác nhận triển khai Render/TiDB. |
| 13 | Hotline và trạng thái vé điện tử | FR-07, FR-09 | Cốt lõi | Xong | Đồng bộ hotline nền tảng qua `SportBookingConstants` + `shared/footer.js`; đối chiếu trạng thái vé với dữ liệu thật `booking_tickets` và `payment_status`, còn hiển thị `VÉ ĐÃ VÔ HIỆU` khi đơn đã hủy/hoàn tiền, đồng bộ giữa lịch sử và chi tiết. Footer gán hotline sau khi mount; vé thiếu mã QR và lỗi dựng đơn được xử lý riêng, không làm sập danh sách. |
| 14 | Quên mật khẩu, tin tức RSS | | Tùy chọn | Hoàn thành (local) | Đã gỡ mục “Tin tức thể thao · Sắp có” khỏi header/menu/mockup; giữ hướng phát triển: Tin tức thể thao (RSS) và Admin tạo tài khoản chủ sân/nhân viên. Luồng quên/đặt lại mật khẩu dùng Gmail API fetch-only và migration 018; đăng ký tài khoản mới tạo trực tiếp `ACTIVE`, không tạo hoặc gửi token xác minh email. Migration 020 bỏ bảng token xác minh cũ; chưa tự áp dụng lên local/TiDB. Dùng `infra/database/check-schema.js` để đối chiếu danh sách bảng/số cột sau khi người dùng chạy migration thủ công trên từng database. Tài khoản PENDING cũ đăng nhập và quên mật khẩu bình thường. Validator email dùng chung 6 lớp, cấu hình TLD/nhà cung cấp/miền trường-công ty tại backend; frontend lấy cấu hình công khai và báo lỗi sớm. DNS MX/fallback A-AAAA dùng timeout 3 giây, cache ngắn hạn, fail-open với lỗi mạng; ENOTFOUND/ENODATA chặn. Checkbox đăng ký chỉ bỏ qua cảnh báo tên miền lớp 3. Gợi ý mềm màu cam không chặn tên miền nhãn đầu ngắn/đảo vị trí gần nhà cung cấp phổ biến. Quên mật khẩu trả `400 INVALID_EMAIL` cho lớp 1-4 lỗi và cùng `200` trung tính cho ACTIVE/PENDING/missing; ACTIVE và PENDING nhận reset mail. Link reset dùng `APP_BASE_URL`; nếu biến rỗng hoặc không hợp lệ không tạo link hỏng và log lỗi rõ ràng. Không ghi email/token/secret/link đầy đủ vào log. Không chạy migration Render/TiDB. |

- 2026-12-19: Sửa tương thích TiDB cho bảy truy vấn `LIMIT`/`OFFSET` của matchmaking; `GET /courts/:id/time-slots` không còn dùng bind LIMIT trong bước chuyển request quá hạn. Backend 255/255 và frontend 400/400 test đạt; chưa xác minh trực tiếp trên Render/TiDB.

Khoảng cách đã biết giữa mockup/tài liệu và code (link trang cũ ở `profile/profile.html:22`, chữ Tennis/VIP/"bán kính 5km" còn sót, hàng mẫu admin bị JS thay khi tải…) được liệt kê đầy đủ tại Guide mục 9.7, ghi nhận 15/11/2026 — chưa sửa code.

## Áp dụng migration 014/015 cho local

Trước khi cập nhật schema `sportbooking_dev`, sao lưu database và xác nhận `backend/.env` đang trỏ đúng DB local. Chạy từ thư mục gốc repository:

```powershell
node infra/database/migrate-facility-images.js --database=sportbooking_dev
node infra/database/migrate-price-history.js --database=sportbooking_dev
```

Hai script kiểm tra schema sau khi chạy và có thể chạy lặp lại; chỉ cho phép `sportbooking_dev` hoặc `sportbooking_test`. Không nhắm `sportbooking_test` khi đang cập nhật local dev. Với bản online, áp dụng các SQL migration 014 và 015 bằng quy trình migration production đã duyệt **trước khi deploy ứng dụng**; các script local trên cố ý từ chối database production.

## Module 3 frontend: Chi tiết sân và lưới chọn khung giờ

Ghi chú: Module 3 frontend theo phạm vi màn hình; hàng số 3 trong bảng roadmap tổng thể vẫn là module Admin và không thay đổi.
Trạng thái chung: **Hoàn thành (local)** theo xác nhận kiểm thử thủ công của người dùng ngày 14/12/2026.

## Hạng mục bổ sung — Ảnh đại diện

| Việc | Trạng thái | Ghi chú |
|---|---|---|
| Upload/xóa avatar qua kho ảnh dùng chung và endpoint chỉ dành cho chủ tài khoản | Code và test tự động xong; chờ kiểm thủ công local | Migration 016 `users.avatar_url` đã chạy/xác minh lặp lại trên `sportbooking_test` và `sportbooking_dev`; backup dev ở `infra/backups/sportbooking_dev_before_016_017.sql`; không chạy production. |
| Hiển thị avatar trên hồ sơ, header, Admin, đánh giá công khai và Tìm đối/Ghép kèo | Code và test tự động xong; chờ kiểm thủ công local | Backend 227/227, frontend 393/393; polling header 5 giây; avatar đánh giá ẩn danh không được trả về client. Chưa kiểm Render. |

## Hạng mục bổ sung — Ảnh đính kèm đánh giá

| Việc | Trạng thái | Ghi chú |
|---|---|---|
| Upload/xóa tối đa 3 ảnh trên đánh giá của chủ đơn | Code và test tự động xong; chờ kiểm thủ công local | Migration 017 `review_images` đã chạy/xác minh lặp lại trên `sportbooking_test` và `sportbooking_dev`; backup dev ở `infra/backups/sportbooking_dev_before_016_017.sql`; không chạy production. |
| Hiển thị ảnh ở chi tiết sân và Admin; ẩn cùng review ẩn | Code và test tự động xong; chờ kiểm thủ công local | Backend review tests 21/21; frontend 393/393. JPG/PNG/WEBP, kiểm MIME/chữ ký, giới hạn 5 MB/ảnh, progress, kéo-thả, preview và xóa từng ảnh. Chưa kiểm Render. |

## Hạng mục bổ sung — Chân trang hồ sơ cá nhân

| Việc | Trạng thái | Ghi chú |
|---|---|---|
| Bỏ dòng tagline cũ chỉ có trong trang hồ sơ | Code và test tự động xong; chờ kiểm thủ công local | Chân trang cũ là markup riêng, không phải component chung. Giữ nguyên `shared/footer.js` và khoảng đệm dưới trang; frontend 394/394. Chưa kiểm Render. |

| # | Việc | Trạng thái | Ghi chú |
|---|---|---|---|
| 3.1 | Đối chiếu mockup, trường API và luồng chọn khung | Xong | API có đủ trường quan trọng; gallery nhiều ảnh và số lượng/nội dung đánh giá không có nên không tạo dữ liệu giả. |
| 3.2 | Nối trang chi tiết, sân con, trạng thái lịch và lựa chọn khung liền kề | Hoàn thành (local) | Người dùng xác nhận kiểm thử thủ công Module 3 trên local đạt. |
| 3.3 | Test lựa chọn giờ liền kề, không liền kề, bỏ đầu/giữa/cuối | Xong | 4/4 test `frontend/tests/slot-selection.test.js` đạt. |
| 3.4 | Smoke test giao diện với API đang chạy tại localhost:3000 | Hoàn thành (local) | Người dùng xác nhận kiểm thử thủ công trên local đạt; không đánh dấu cho môi trường Render/TiDB. |
| 3.5 | Đồng bộ ảnh bìa giữa Admin, API cơ sở, tìm sân và chi tiết sân | Xong | Backend/frontend tự động 219/219 và 388/388; chưa kiểm thủ công trên local/Render. |

## Module 4: Đặt sân, giữ chỗ, chống đặt trùng (FR-06, FR-12)

Nguồn: [business-flow.md mục 3 (bước 4-6, 10), 6.1, 6.2, quy tắc 1-4](../01-plan/business-flow.md).  
Trạng thái chung: **Đang làm**

Cập nhật 2026-11-08: Backend hold/đọc/hủy, expiry job và bộ integration test đã được triển khai; frontend trang xác nhận, đồng hồ server, hủy và xử lý 401/409/410 đã được triển khai. Browser smoke test với API giả xác nhận tổng tiền, countdown 10:00, hủy, tiếp tục sau reload, lỗi 401 và 409. Backend `npm test` trên `sportbooking_test`: 93/93; frontend tests: 232/232.

| # | Việc | Trạng thái |
|---|---|---|
| 4.1 | Chọn một hoặc nhiều khung giờ liền kề, cùng sân, cùng ngày | Hoàn thành (local) |
| 4.2 | Khóa giờ đã qua và giờ bắt đầu cách hiện tại dưới 15 phút | Hoàn thành (local) |
| 4.3 | Màn hình xác nhận: tổng giá, chọn cọc 50% hoặc toàn bộ, bật/tắt tìm đối | Hoàn thành (local) |
| 4.4 | Tạo đơn `PENDING` và khóa nguyên tử tất cả khung giờ (`lock_expires_at` = +10 phút) | Xong |
| 4.5 | Chống đặt trùng bằng transaction và ràng buộc duy nhất | Xong |
| 4.6 | Mỗi user tối đa một đơn `PENDING`; cho tiếp tục hoặc hủy đơn cũ | Xong |
| 4.7 | Lịch trống coi lock quá hạn là trống; hiển thị "Đang được giữ chỗ" cho người khác | Hoàn thành (local) — người dùng xác nhận tài khoản khác thấy khung giờ đang giữ |
| 4.8 | Tác vụ nền mỗi phút: `PENDING` hết hạn thành `EXPIRED`, trả khung `AVAILABLE`, gửi thông báo | Hoàn thành (local) — UI thanh toán xác minh trạng thái đơn chưa thanh toán khi hết hạn; tác vụ nền/backend giữ nguyên |
| 4.9 | Quay lại tiếp tục đơn `PENDING` còn hạn, không gia hạn lock | Xong |
| 4.10 | Test: đặt hợp lệ, đặt trùng bị từ chối, giờ đã qua, thiếu dữ liệu, lock hết hạn thì lịch trống | Xong |

## Module 1 UI: Hồ sơ cá nhân (FR-03)

- Đã làm mới giao diện trang hồ sơ theo mockup, giữ nguyên thao tác sửa hồ sơ/đổi mật khẩu, trạng thái, API và header chung.
- Ẩn các khối mockup không có dữ liệu/chức năng API; kiểm thử frontend 34/34 file đạt.
- Kiểm tra trình duyệt với API giả: responsive desktop/mobile, không tràn ngang, focus bàn phím rõ. Xác nhận với API thật: **Chờ người dùng xác nhận**.

## Cập nhật Admin người dùng và ánh xạ hồ sơ

- Admin đọc giới tính/trình độ từ `users.gender`/`users.skill_level`, hiển thị nhãn tiếng Việt dùng chung với hồ sơ; Excel xuất cùng nhãn. Mã tài khoản, SĐT và email hiển thị riêng.
- Đăng ký cho phép chưa cung cấp giới tính/trình độ; giá trị chưa có vẫn là `NULL`/“Chưa cập nhật”.
- Test tự động: frontend 390/390, backend `sportbooking_test` 220/220. Chưa kiểm tra thủ công local/Render.
