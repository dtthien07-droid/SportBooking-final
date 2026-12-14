# Kế hoạch P1–P5 — Trang chủ, thẻ trận, lịch sử tìm đối và nới lỏng

Trạng thái: **Chờ người dùng duyệt trước khi sửa code**

## 1. Ranh giới và baseline

- Chỉ thực hiện các yêu cầu P1–P5 và kiểm chứng V1–V3 của yêu cầu hiện tại.
- Giữ nguyên đặt sân, thanh toán, lịch sử đơn ngoài phần được nêu, tài khoản B và các khối Admin khác.
- Dùng các thay đổi chưa commit hiện có làm baseline; không checkout, restore, stash, clean, reset, commit hoặc push. Trước khi sửa từng file, đọc và tích hợp nội dung hiện tại.
- Chỉ dùng MySQL/MariaDB local. Chỉ đọc `sportbooking_dev`; mọi kiểm thử ghi dữ liệu phải xác nhận `APP_ENV=test`, `DB_NAME=sportbooking_test`.
- Không đọc/chỉnh mockup trong `docs/02-design/mockups/`; không thêm thư viện; không thay nội dung chữ ngoài yêu cầu.
- Trước khi sửa code, đối chiếu lại `business-flow.md`, `spec.md` và README của từng thư mục trách nhiệm. Sau duyệt, chỉ cập nhật trực tiếp tài liệu liên quan P4 và roadmap/changelog theo quy trình dự án.

## 2. P1 — Đơn của A trên trang chủ

1. Tái hiện riêng trường hợp A có request và kiểm tra status, JSON của `GET /api/v1/match-requests/owned`, `server_time`, console/UI và nhánh render trang chủ.
2. Xác minh nguyên nhân chính xác bằng request thật trên `sportbooking_test`; không coi việc thiếu lời gọi API là nguyên nhân nếu Network/kiểm thử chứng minh API đã được gọi.
3. API hiện có `GET /match-requests/owned`; repository hiện giới hạn `SEARCHING`/`WAITING_RELAX`, booking `CONFIRMED`, payment `PAID`, cơ sở/sân active. Kiểm tra từng điều kiện với dữ liệu tái hiện để xác định bộ lọc nào làm mất request; không nới quyền sở hữu.
4. Điều chỉnh view-model/render để tối đa 5 đơn của A nằm đầu khối, hiển thị đúng trạng thái, tên sân/cơ sở không trùng, ngày giờ, countdown theo `server_time`, hai nút cùng chiều cao/cùng hàng; bỏ toàn bộ khu khi không có đơn. Giữ nguyên và luôn dùng tiêu đề “Các trận đấu của người khác” cho danh sách còn lại.
5. Thêm test cho không có đơn, một đơn, nhiều hơn 5 đơn, `WAITING_RELAX`, lỗi API và trạng thái rỗng của danh sách người khác; ghi nguyên nhân xác minh vào báo cáo cuối.

## 3. P2 — Module render thẻ trận dùng chung

1. Sửa `frontend/matchmaking/matchmaking-card.js` và CSS liên quan để bỏ avatar/khung người tạo, thay bằng dòng chữ nhỏ “Chủ trận: …”; giữ nguyên thứ tự và căn trái.
2. Dùng một dòng trạng thái có chiều cao thống nhất cho đủ/không đủ điều kiện; vùng nút là grid hai cột, gap 12px, hai nút cao 44px, cuối thẻ. Bố cục thẻ co giãn đồng đều trên trang chủ và Phòng chờ.
3. Áp màu môn/tiêu chí/đóng góp/nút bằng biến CSS có tương phản; giữ nguyên nội dung hiện hữu ngoài câu trạng thái đủ điều kiện được yêu cầu.
4. Test DOM cho avatar vắng mặt, dòng trạng thái đủ/không đủ điều kiện, đúng cấu trúc grid và cùng chiều cao nút.

## 4. P3 — Header và tab lịch sử

1. Thêm “Tìm đối - Ghép kèo” vào `frontend/shared/header.js` đúng vị trí, active state cho `phong-cho.html`, và menu di động dùng chung.
2. Thêm tab bàn phím-accessible, `aria-selected`, URL state `?tab=phong-cho|lich-su`; mặc định Phòng chờ, giữ nguyên bộ lọc/danh sách hiện tại.
3. Dùng nhóm riêng cho yêu cầu do A tạo và trận B đã xin ghép; API chỉ đọc cho request của chủ đăng ký trước `:id`, yêu cầu xác thực, `Cache-Control: no-store`, không trả dữ liệu người khác. Reuse API `mine` cho lịch sử B nếu đáp ứng đủ trường/status.
4. Trả dữ liệu mọi trạng thái cần thiết, sắp xếp mới nhất trước, phân trang; render chip lọc/trạng thái/tiêu chí, mã ghép và tên đối tác rút gọn khi có; không hiển thị email/SĐT/enum thô hoặc dữ liệu giả.
5. Tách loading/error/empty state và retry của từng nhóm; cập nhật nhãn dùng chung hiện có; giữ bộ lọc responsive không cuộn ngang và footer cùng lề.
6. Test URL/tab/keyboard/ARIA, API ownership, phân trang, trạng thái trống và lỗi độc lập từng nhóm.

## 5. P4 — Chuyển trạng thái đúng hạn, công thức và auto-relax

### 5.1 Chuyển trạng thái lười và quét nền

- Tách một helper chuyển trạng thái idempotent, chạy trong transaction cho một request, dùng chung bởi tác vụ nền và các luồng đọc/ghi có chạm request quá hạn.
- Bao phủ chi tiết đơn, owned/mine, danh sách Phòng chờ, time-slots, xin ghép, nới lỏng và hủy; ghi event/notification đúng một lần trong cùng transaction.
- Rút riêng chu kỳ quét match xuống tối đa 20 giây bằng biến môi trường/hằng số có mặc định; không đổi chu kỳ tác vụ khác.
- Đồng hồ chi tiết đơn chạm 0 thì làm mới ngay, không chờ vòng polling kế tiếp.
- Test HTTP thật: chuyển trạng thái trong lần đọc đầu tiên, lần đọc lặp không thêm transition/notification, cùng hành vi qua tác vụ nền.

### 5.2 Công thức quyết định

- Sửa `backend/src/matchmaking/match-schedule.js`: cửa sổ quyết định là clamp(10% searchable, 30 phút, 6 giờ); nếu chu kỳ đầu để lại dưới 30 phút tới hard stop thì dùng phần còn lại, nhưng chỉ cho nới lỏng khi còn ít nhất 10 phút.
- Giữ nguyên giá trị deadline đã lưu của request cũ; `MATCH_CYCLE_OVERRIDE_MINUTES` tiếp tục ghi đè.
- Thêm `MATCH_MIN_DECISION_MINUTES` vào cấu hình, `.env.example`, `GET /api/v1/match-config`; frontend chỉ lấy ngưỡng từ API, không hard-code phút/giờ.
- Bổ sung test bảng cho searchable 8 ngày, 1 ngày, 3 giờ, 2 giờ 59 phút, 40 phút, override và không đủ thời gian; cập nhật quy tắc nới lỏng trong `business-flow.md` và phần API/config tương ứng trong `spec.md`.

### 5.3 Nới lỏng và ghép

- Khi `relaxed=true`, đổi hiển thị chi tiết A và xác nhận B theo đúng nhãn/chip được yêu cầu; không để lộ tiêu chí giới tính/trình độ cũ.
- Kiểm tra và test backend để ghép sau nới lỏng bỏ gender/skill nhưng vẫn đối chiếu format nếu có.

### 5.4 Tự động nới lỏng tùy chọn

- Thêm `auto_relax` mặc định tắt vào preference/request, UI đặt sân và chi tiết đơn. Do migration 011 đã có trong baseline, trước khi chọn migration xác minh lịch sử trên `sportbooking_test`; ưu tiên migration mới idempotent nếu 011 đã áp dụng, không ghi vào DB dev.
- Khi hết chu kỳ 1, auto-relax chuyển thẳng sang chu kỳ 2 và thông báo MATCH một lần; khi tắt, giữ nhánh chờ quyết định.
- Test HTTP thật cho cả hai nhánh, quyền chủ request, thông báo idempotent và trường hợp không đủ thời gian.

## 6. P5 — Chỉ khối sức khỏe tìm đối của Admin

- Chỉ sửa khối `match_overdue_unprocessed` ở dashboard: nhãn và dòng “Bình thường là 0”; 0 dùng nền/chữ trung tính, >0 mới đỏ.
- Không đổi số liệu, API hay khối Admin nào khác. Bổ sung test cho giá trị 0 và >0.

## 7. File dự kiến và kiểm chứng

- Backend: `backend/src/matchmaking/` (routes/service/repository/schedule), `backend/src/server.js`, config, API time-slots nếu cần, migration và `.env.example`.
- Frontend: `frontend/matchmaking/`, `frontend/shared/header.js`, `frontend/trangchu-user.js`/HTML, `frontend/phong-cho.html`, chi tiết đơn, đặt sân, Admin dashboard/HTML, CSS dùng chung và test liên quan.
- Tài liệu: `docs/01-plan/business-flow.md`, `docs/02-design/spec.md`, `docs/04-product/roadmap.md`, `docs/04-product/changelog.md`. Không sửa `phieu-yeu-cau.md` hay mockup.
- Chạy test frontend liên quan; `node --check` từng JS đã sửa; `npm test` backend và frontend hai lượt theo cấu hình test. Kiểm tra DB name trước mọi test HTTP tích hợp có ghi.
- Nếu trình duyệt headless sẵn có chạy được, chụp ảnh vào thư mục tạm trong repo (không commit), kiểm tra các trang/trạng thái yêu cầu và đo DOM top/height của nút. Nếu không chạy được, báo đúng “CHƯA XEM BẰNG TRÌNH DUYỆT”.
- Cuối cùng kiểm tra `git diff --stat` theo từng file; giải thích file ngoài P1–P5 nếu có. Không ghi PASS nếu chưa thực thi kiểm chứng đó.
- Chưa chạy test, migration, server hoặc trình duyệt trong giai đoạn lập kế hoạch này.
