# Kế hoạch F1–F5: hoàn thiện giao diện tìm đối

## Phạm vi

Chỉ thay đổi trải nghiệm đặt sân và popup chi tiết/xin ghép theo F1–F5. Không thay schema, không sửa tính năng khác, không chỉnh dữ liệu `sportbooking_dev`.

## Căn cứ kiểm tra

- Đã đọc `docs/01-plan/business-flow.md` và `docs/02-design/spec.md`; giữ nguyên quy tắc tiêu chí, yêu cầu hồ sơ và ghép cùng sân/khung giờ.
- Backend đọc `users.skill_level` trực tiếp trong các truy vấn hồ sơ; xác nhận thêm bằng truy vấn chỉ đọc trên `sportbooking_dev`: `NULL` có 2 hồ sơ, `INTERMEDIATE` có 1 hồ sơ.
- Cấu hình kiểm tra trong `backend/run-tests.js` yêu cầu `DB_NAME=sportbooking_test`.

## Thay đổi dự kiến

1. `frontend/dat-san.html` và `frontend/booking/booking-page.js`: với bóng đá đổi nhãn trình độ thành “Trình độ đội”, mô tả ba mức theo đội, đánh số liên tục theo các mục đang hiển thị và không tính mục thể thức bị ẩn.
2. `frontend/matchmaking/join-confirmation.js`: với bóng đá chỉ hiển thị/gửi “Đại diện đội”; giữ nguyên lựa chọn cá nhân và đại diện đội cho môn khác. Đưa popup lên trên menu, giới hạn chiều cao theo viewport và cho cuộn; định dạng ngày tiếng Việt có thứ trong tuần; không lặp tên cơ sở nếu trùng tên sân.
3. `backend/src/matchmaking/matchmaking.service.js`: xác thực lại ở server rằng người xin ghép trận bóng đá chọn `TEAM_REP`; các môn khác không đổi. Phân biệt thiếu `skill_level` với trình độ không khớp trong dữ liệu đối chiếu trả về, không thay schema.
4. Chỉ bổ sung/chỉnh các test liên quan trong `frontend/tests/matchmaking-page.test.js`, `frontend/tests/matchmaking-g1.test.js` và `backend/tests/matchmaking.service.test.js` (hoặc test gần nhất nếu cấu trúc hiện tại yêu cầu).

## Xác minh sau khi được duyệt

- Chạy test backend với cấu hình an toàn `sportbooking_test`: `npm test --prefix backend`.
- Chạy test frontend: `npm run test:frontend --prefix backend`.
- Kiểm tra popup trên trình duyệt được chia sẻ nếu khả dụng; nếu không, báo “CHƯA XEM”.
- Kiểm tra diff để bảo đảm không đổi schema và không phát sinh chỉnh sửa ngoài F1–F5.
