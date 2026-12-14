# Backend
Làm: API, validate dữ liệu, logic nghiệp vụ.
Không làm: code giao diện, đặt tài liệu ở đây (tài liệu vào /docs).

Chạy local: copy `.env.example` thành `.env`, chọn `APP_ENV=test`/`sportbooking_test` khi chạy test. Cấu hình tìm đối:
- `MATCH_MIN_LEAD_MINUTES=180`
- `MATCH_CLOSE_BEFORE_MINUTES=120`
- `MATCH_CYCLE_OVERRIDE_MINUTES` để trống khi dùng chu kỳ chuẩn; đặt số phút dương để trình diễn nhanh.
