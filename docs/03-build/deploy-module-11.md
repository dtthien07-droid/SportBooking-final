# Yêu cầu triển khai Module 11

Trước khi triển khai backend có chức năng tự động nới lỏng lên TiDB, phải áp dụng và xác minh migration `012-add-match-auto-relax.sql` trên đúng database của môi trường triển khai. Migration 011 phải có trước; cột `match_requests.auto_relax` cần là `TINYINT(1) NOT NULL DEFAULT 0`.

Chỉ chuyển backend sang phiên bản mới sau khi migration thành công. Dùng quy trình migration và thông tin kết nối TiDB được quản lý an toàn; không ghi credentials vào tài liệu hoặc mã nguồn.
