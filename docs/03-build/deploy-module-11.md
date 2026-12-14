# Yêu cầu triển khai Module 11

Trước khi triển khai backend có chức năng tự động nới lỏng lên TiDB, phải áp dụng và xác minh migration `012-add-match-auto-relax.sql` trên đúng database của môi trường triển khai. Migration 011 phải có trước; cột `match_requests.auto_relax` cần là `TINYINT(1) NOT NULL DEFAULT 0`.

Chỉ chuyển backend sang phiên bản mới sau khi migration thành công. Dùng quy trình migration và thông tin kết nối TiDB được quản lý an toàn; không ghi credentials vào tài liệu hoặc mã nguồn.

## Migration hồ sơ yêu thích môn thể thao

Trước khi triển khai backend có trường hồ sơ `favorite_sport`, áp dụng đúng một thay đổi schema trên database đích:

```sql
ALTER TABLE users
  ADD COLUMN favorite_sport VARCHAR(32) NULL;
```

Trên Render/TiDB, chạy SQL bằng quy trình quản trị database đã được phê duyệt sau khi xác nhận đang kết nối đúng database. Nếu cột đã tồn tại, không chạy lại câu `ALTER`; kiểm tra `information_schema.COLUMNS` xác nhận `users.favorite_sport` là `VARCHAR(32)` và cho phép `NULL`. Không ghi thông tin kết nối hoặc credentials vào tài liệu. Chỉ triển khai phiên bản backend mới sau khi kiểm tra migration thành công.

Với `sportbooking_dev`, dùng runner idempotent sau khi chủ dự án xác nhận đúng database; lệnh được ghi ở đây nhưng không tự chạy trong phiên triển khai này:

```powershell
node infra/database/migrate-user-favorite-sport.js --database=sportbooking_dev
```
