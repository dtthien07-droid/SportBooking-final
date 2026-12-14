# Kế hoạch Q1–Q7 — Trang chủ, lịch sử, ghép đối và trạng thái

Trạng thái: **Chờ người dùng duyệt trước khi sửa code**

## 1. Phạm vi và bảo vệ baseline

- Chỉ thực hiện Q1–Q7 và các kiểm chứng V1–V3 đã nêu; không thay đổi nội dung thẻ ở các mục chỉ yêu cầu màu/bố cục.
- Giữ nguyên mọi thay đổi chưa commit hiện có. Đọc và tích hợp diff của file liên quan trước khi sửa; không checkout, restore, stash, clean, reset, commit hoặc push.
- Chỉ dùng MySQL/MariaDB local. Chỉ đọc `sportbooking_dev`; mọi kiểm thử ghi dữ liệu phải xác nhận `APP_ENV=test`, `DB_NAME=sportbooking_test`.
- Không cài thư viện, không sửa `docs/02-design/mockups/`, không chạy slot generator trên dev.
- Trước khi sửa từng thư mục trách nhiệm, đọc README tương ứng. Đã đọc README frontend/backend/infra/docs và `business-flow.md`, `spec.md`.

## 2. Chẩn đoán chỉ đọc đã xác minh

- Q5, booking history/status: `sportbooking_dev` có request `EXPIRED` gắn booking `COMPLETED`. `matchmaking.repository.js:getRequestDetails` đặt `effective_status='CANCELLED'` chỉ vì `b.status <> 'CONFIRMED'` hoặc payment không còn `PAID`; vì vậy lịch sử giữ nhãn `Hết hạn` theo status request, còn chi tiết đọc `CANCELLED`. Điều kiện frontend/backend cũng đang hiện câu “Booking sân đã bị hủy hoặc không còn xác nhận” cho mọi status khác `CONFIRMED`, gồm `COMPLETED`.
- Q5, RANDOM: worker `advanceDueRequestInTransaction` xử lý hết chu kỳ 1 bằng nhánh `auto_relax` hoặc `setRequestWaitingRelax`, không kiểm tra `search_mode='CRITERIA'`. DB có event `WAITING_RELAX` cho request `RANDOM`; request đó được chuyển tiếp qua `RELAXED`, xác nhận lỗi xảy ra thật. Không cần thêm schema nếu dùng được `match_request_events` (`CANCELLED` của chủ và `BOOKING_CANCELLED` của luồng booking); fallback suy từ status booking khi event vắng mặt.
- Q7: `backend/.env` đang có `APP_ENV=development`, `DB_NAME=sportbooking_dev`, `SLOT_GENERATOR_ENABLED=false`; `SLOT_DAYS_AHEAD` chưa đặt, mặc định 14. `MAX(service_date)` trong `sportbooking_dev.time_slots` là `2026-12-22`. Code server chạy generator ngay khi bật và lặp lại mỗi 60 phút; không có lịch chạy khi cờ tắt.
- Lệnh chạy bù một lần (người dùng tự chạy, từ `backend`; không thực hiện trong phiên này):

  ```powershell
  node -e "require('dotenv').config(); const {getPool,closePool}=require('./src/config/database'); const {runSlotGenerator}=require('./src/facilities/slot-generator'); runSlotGenerator(getPool(),{daysAhead:14,logger:console}).catch(error=>{console.error(error);process.exitCode=1}).finally(closePool)"
  ```

  Lệnh dùng cấu hình local hiện có và chỉ chèn khung còn thiếu theo logic generator. Xác nhận `DB_NAME=sportbooking_dev` trước khi tự chạy. Để generator tự duy trì sau đó, đặt `SLOT_GENERATOR_ENABLED=true` và giữ server chạy; lần chạy đầu diễn ra khi khởi động, tiếp theo mỗi giờ.

## 3. Thực hiện sau khi duyệt

1. **Q1 trang chủ:** sửa renderer/CSS tại `frontend/trangchu-user.js` và `frontend/trangchu-user.html` để render nhóm trận người khác ở trên, nhóm của bạn dưới; chỉ thêm separator/nhãn khi cả hai nhóm có dữ liệu; màu nhóm của bạn dùng biến CSS; giữ chữ thẻ và hàng nút hiện tại. Thêm test cấu trúc/thứ tự/điều kiện separator.
2. **Q2 Phòng chờ:** dùng module nhãn chung hiện có; thêm biến màu riêng cho hai nhóm, chip tiêu đề, viền trái thẻ và chip filter đang chọn. Chỉ đổi màu; không đổi nội dung thẻ/trạng thái. Bổ sung kiểm tra DOM/CSS liên quan.
3. **Q3 lịch sử đặt sân:** tải trận ghép riêng với đơn đặt sân; lỗi trận ghép thông báo riêng và không làm hỏng danh sách đơn. Tab “Tất cả” gộp thẻ trận ghép và đơn, dùng đúng thẻ trận ghép, sắp xếp chung mới nhất trước; đếm theo số thẻ hiển thị. Giữ các tab trạng thái chỉ có booking; áp dụng tìm kiếm/lọc môn cho cả hai loại. Thêm test focused cho gộp/đếm/lọc/thứ tự/lỗi tải.
4. **Q4 thông tin liên hệ:** chỉ API chi tiết kết quả trả liên hệ đối phương sau khi xác thực trạng thái `MATCHED` và viewer là A/B; người thứ ba 404, trạng thái khác/hủy không trả liên hệ. API danh sách không thêm SĐT/email. UI dùng `textContent`, chỉ render trường thật với `tel:`/`mailto:`, thêm ghi chú bảo mật và hai dòng đồng ý ở đúng vị trí. Cập nhật test HTTP trên test DB và `business-flow.md`, `spec.md`; không đổi mockup.
5. **Q5 trạng thái ghép:** tạo/reuse hàm thuần ánh xạ dùng chung cho Phòng chờ/Lịch sử và chi tiết. Tách `EXPIRED`, `CANCELLED` do chủ, `CANCELLED` do booking/admin; suy fallback từ event hiện có rồi booking status, không thêm schema trừ khi phát hiện thiếu event không thể phân biệt. Chỉ câu hủy booking khi booking thật sự `CANCELLED`/`EXPIRED`; `COMPLETED` hiển thị trung tính. Ngăn `RANDOM` vào `WAITING_RELAX`; trạng thái RANDOM hiển thị “Ngẫu nhiên”, chỉ CRITERIA + `relaxed=true` mới hiển thị “Đã nới lỏng tiêu chí”. Bổ sung test thuần 4 trường hợp × trạng thái booking và HTTP thật cho cancellation/RANDOM.
6. **Q6 thanh toán:** ẩn toàn bộ dòng mã giao dịch khi không có mã thật; giữ dòng phương thức cọc. Cập nhật test `buildPaymentSummary` và hiển thị; không đổi phần khác trong khối.
7. **Q7:** không sửa generator. Chỉ báo cáo chẩn đoán và lệnh tự chạy đã nêu.

## 4. Kiểm chứng sau khi duyệt

- Chạy test frontend cho Q1–Q6; kiểm tra thứ tự/đếm/trạng thái, không enum thô, không `innerHTML` chứa dữ liệu API. Chạy `node --check` cho từng JS được sửa.
- Chạy HTTP integration trên `sportbooking_test` cho quyền liên hệ A/B/third-party và không lộ API danh sách; trạng thái CANCELLED hai nguồn; RANDOM không vào WAITING_RELAX.
- Chạy `npm test` backend và frontend hai lượt với `APP_ENV=test`, `DB_NAME=sportbooking_test`; không để cấu hình trỏ dev.
- Nếu browser headless có sẵn và chạy được, chụp các trang/trạng thái yêu cầu vào thư mục tạm trong repo rồi xóa ảnh trước khi kết thúc. Nếu không chạy được, ghi chính xác **CHƯA XEM BẰNG TRÌNH DUYỆT**.
- Báo `git diff --stat` theo từng file và gắn từng file với Q tương ứng. Báo cáo cuối tối đa 14 dòng; không ghi PASS nếu chưa thực chạy.
- Không chạy migration ở dev. Nếu sau triển khai phát sinh schema mới đã được người dùng duyệt, chỉ nêu lệnh migration yêu cầu; không tự chạy trên dev.

## 5. File dự kiến

- Frontend: `frontend/trangchu-user.html`, `frontend/trangchu-user.js`, `frontend/phong-cho.html`, `frontend/lich-su-dat-san.html`, `frontend/booking/booking-history-page.js`, `frontend/booking/booking-history-state.js`, `frontend/booking/booking-detail-page.js`, `frontend/booking/payment-summary.js`, `frontend/chi-tiet-don-dat-san.html`, `frontend/ghep-doi-thanh-cong.html`, `frontend/dat-san.html`, module matchmaking liên quan và test tập trung tương ứng.
- Backend: route/service/repository matchmaking liên quan và test unit/integration.
- Tài liệu sau khi duyệt: `docs/01-plan/business-flow.md`, `docs/02-design/spec.md`, `docs/04-product/roadmap.md`, `docs/04-product/changelog.md`.
- Không sửa slot generator trong Q7. Danh sách file thực tế phải được thu hẹp theo diff hiện tại và chỉ bao gồm thay đổi thuộc Q1–Q6.
