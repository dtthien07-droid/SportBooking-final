# Kế hoạch: Vai trò xin ghép theo thể thức

## Phạm vi

- Chỉ sửa giao diện xác nhận xin ghép ở frontend và kiểm tra đầu vào xin ghép ở backend.
- Không đổi schema, dữ liệu hiện có, cách tính tiền đóng góp, giá, hay các luồng ghép khác.
- Không commit/push.

## Hiện trạng và nguyên nhân

- `frontend/matchmaking/join-confirmation.js` đang hiển thị select “Tham gia với vai trò”; người xin ghép có thể chọn `INDIVIDUAL` hoặc `TEAM_REP` cho cầu lông/pickleball bất kể thể thức của trận.
- `backend/src/matchmaking/matchmaking.service.js` hiện bắt buộc `TEAM_REP` cho bóng đá và đối chiếu `format` nếu request có thể thức, nhưng chưa đối chiếu `participant_kind` với `SINGLES`/`DOUBLES`.
- Yêu cầu cũ không có `format` vẫn được phép qua kiểm tra vai trò mới, giữ tương thích mà không cập nhật dữ liệu.
- Tiền đóng góp đang tính bằng `CEILING(snapshot_total / 2)` cho toàn booking/request. Theo business-flow, đó là một nửa giá sân cho phía B; nếu B là một đội/cặp thì họ tự chia số tiền này, hệ thống không quản lý số tiền mỗi thành viên trả.

## Thay đổi dự kiến

1. Thêm test frontend cho nhãn theo thể thức và payload vai trò tự chọn:
   - `SINGLES` → “Bạn tham gia cá nhân (1 đấu 1)”, `INDIVIDUAL`.
   - `DOUBLES` → “Bạn đại diện cho cặp của mình (2 người)”, `TEAM_REP`.
   - Bóng đá → “Bạn đại diện đội”, `TEAM_REP`.
   - Request cũ không có `format` tiếp tục gửi vai trò mặc định `INDIVIDUAL` và vẫn xin ghép được.
2. Thêm test backend chứng minh trước thay đổi rằng vai trò sai với `SINGLES`/`DOUBLES` hiện được chấp nhận; sau đó thêm validate từ chối các tổ hợp không khớp.
3. Với request không có `format`, giữ nguyên hành vi backend hiện tại; không migration hay sửa dữ liệu.
4. Chạy `npm test -- --frontend` và `npm test` từ `backend/`; xác nhận test hồi quy liên quan đạt.

## Xác nhận ngoài phạm vi

- Không thay đổi công thức hoặc số tiền đóng góp cho thể thức Đôi.
- Không sửa schema hoặc chuyển đổi các request cũ.
