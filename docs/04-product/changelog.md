# 2026-12-20 — Bỏ bảng token xác minh email

- Tìm kiếm toàn repository không còn thấy code runtime backend/frontend đọc hoặc ghi `email_verification_tokens`; giữ nguyên migration 019 và ghi chú lịch sử.
- Thêm migration 020 idempotent `DROP TABLE IF EXISTS email_verification_tokens`; migration không tự chạy khi ứng dụng khởi động và chưa được áp dụng lên database.
- Thêm script chỉ đọc `infra/database/check-schema.js`, in tên database, từng bảng và số cột để người dùng đối chiếu local với TiDB.
- Không có test nào đếm tổng số bảng hoặc migration cần cập nhật. Không tự kết nối hoặc thay đổi database.

# 2026-12-19 — Sửa LIMIT/OFFSET matchmaking cho TiDB

- Chuẩn hóa và nhúng literal số nguyên an toàn cho cả 7 LIMIT/OFFSET trong matchmaking repository; bỏ limit/offset khỏi bind parameters, giữ các bind còn lại.
- `GET /courts/:id/time-slots` chuyển trạng thái request quá hạn trước khi đọc slots; đường chuyển trạng thái gọi `getDueRequestIdsForCourtDate`, vốn dùng `LIMIT ?`. Đã sửa cùng ba truy vấn ID hết hạn.
- Rà `backend/src`: không thấy bind `undefined` chắc chắn nào khác; các điểm LIMIT còn lại dùng số đã kiểm tra hoặc bộ lọc đã chuẩn hóa. Không tìm thấy lỗi boolean/Date đủ chắc chắn để sửa.
- Backend tests: 255/255 PASS; frontend tests: 400/400 PASS. Không chạy migration; không commit/push.

# 2026-12-18 — Gợi ý mềm tên miền email

- Thêm gợi ý mềm màu cam cho đăng ký và quên mật khẩu khi tên miền qua tất cả lớp kiểm tra nhưng nhãn đầu ngắn gần đúng hoặc đảo/subsequence với Gmail, Yahoo, Outlook, Hotmail hoặc iCloud.
- `lg.com` và `gm.com.vn` được gợi ý Gmail nhưng không chặn gửi; `gmail.com`, `outlook.com` và miền trong danh sách miễn gợi ý không hiển thị.
- Nút thay tên miền giữ nguyên phần tên email và chỉ đổi phần tên miền; quên mật khẩu vẫn giữ phản hồi bảo mật trung tính.
- Cấu hình nhà cung cấp gợi ý mềm và miền miễn gợi ý nằm trong file cấu hình email chung.
- Test email tập trung và toàn bộ frontend/backend đạt; `git diff --check` sạch. Không commit/push.

# 2026-12-18 — Chuẩn hóa validator email đa lớp

- Thêm pipeline email dùng chung cho đăng ký, quên mật khẩu, resend và đổi email PENDING: cú pháp/TLD, gợi ý tên miền nhà cung cấp, DNS MX/A-AAAA và quy tắc xác minh tài khoản.
- TLD, nhà cung cấp, TLD sai gần đúng và miền trường/công ty hợp lệ được đặt trong một file cấu hình backend; frontend tải cấu hình công khai, giữ fallback hợp lệ và hiển thị gợi ý/nút checkbox rõ ràng.
- DNS dùng timeout 3 giây, cache bộ nhớ ngắn hạn và fail-open cho lỗi mạng/SERVFAIL/time-out; ENOTFOUND/ENODATA chặn.
- Bổ sung job dọn tài khoản PENDING quá 7 ngày và route đổi email PENDING vô hiệu token cũ bằng tạo token xác minh mới.
- Quên mật khẩu giữ phản hồi trung tính cho ACTIVE/PENDING/missing và chỉ ACTIVE nhận mail; không ghi email/token/secret/link đầy đủ vào log.
- Test backend email/verification 11/11, password reset 17/17, frontend toàn bộ và backend toàn bộ đều PASS; `git diff --check` sạch. Không commit/push.

# 2026-12-18 — Gợi ý tên miền email bằng khoảng cách gần đúng

- Thay danh sách tên miền typo cố định bằng hàm chung dùng Damerau-Levenshtein ở backend và frontend; danh sách phổ biến gồm Gmail, Yahoo, Outlook, Hotmail, iCloud, Live, MSN và Yahoo Việt Nam.
- `gail.com`, `gmial.com`, `gmai.com`, `gnail.com`, `gmail.co` và `hotmal.com` được gợi ý sửa; `gmail.com`, `outlook.com` và miền công ty/trường hợp lệ không bị chặn nhầm. Ngưỡng so khớp là 1 ký tự cho tên miền ngắn và 2 ký tự cho tên miền thường.
- Đăng ký và quên mật khẩu dùng cùng hàm. Đăng ký trả `400 INVALID_EMAIL` kèm gợi ý khi chưa xác nhận, có checkbox “Tôi chắc chắn email này đúng” để bỏ qua sau khi người dùng xác nhận; quên mật khẩu giữ phản hồi `200` trung tính cho email hợp lệ đã/chưa đăng ký.
- Frontend 399/399 PASS; backend 254/254 PASS; test email tập trung 10/10 PASS; password reset tập trung 17/17 PASS; `git diff --check` sạch. Không commit/push.

# 2026-12-15 — Gỡ nút giả In/Chia sẻ/PDF ở chi tiết đơn và vé

- Gỡ các nút In đơn, Chia sẻ và Tải Hóa Đơn / Vé (PDF) khỏi trang chi tiết đơn; gỡ các nút In vé, Chia sẻ và Tải PDF khỏi trang vé điện tử. Căn lại vùng tiêu đề, giữ nguyên QR, thanh toán, hủy đơn, Live Radar và các thao tác khác.
- Đồng bộ hai mockup chi tiết đơn/vé. Không tìm thấy endpoint backend in/PDF; không đổi backend hoặc database. Giữ nguyên các nút “Sắp có” khác và chức năng chia sẻ mời bạn.
- Frontend tests: 395/395; backend tests: 229/229; `git diff --check` sạch. Chưa kiểm tra thủ công trình duyệt desktop/màn hình hẹp.

# 2026-12-14 — Bỏ tagline cũ ở trang hồ sơ cá nhân

- Xóa riêng footer markup “SportBooking · Đặt sân thể thao dễ dàng” khỏi trang Hồ sơ cá nhân và bỏ CSS margin riêng của footer đó; giữ lại padding cuối trang.
- Footer cũ chỉ là markup tĩnh trong trang hồ sơ; các trang khác dùng component trong `shared/footer.js`, không thay đổi component này.
- Frontend tests: 394/394 PASS; `git diff --check` sạch. Chưa kiểm thủ công trên trình duyệt local/Render. Không đổi logic.

# 2026-12-14 — Ảnh đính kèm đánh giá sân

- Mở rộng kho ảnh dùng chung sang category `reviews`; không tạo cơ chế lưu ảnh riêng. API chỉ cho chủ review tải/xóa ảnh; kiểm MIME/chữ ký bytes, JPG/PNG/WEBP, tối đa 5 MB/ảnh, tên UUID và dọn file khi xóa.
- Thêm migration 017 tạo `review_images` với khóa ngoại cascade và thứ tự ảnh; migration chỉ thêm bảng, chạy lặp lại an toàn. Đã áp dụng/xác minh chạy lại trên `sportbooking_test` và `sportbooking_dev`; trước khi cập nhật dev đã tạo `infra/backups/sportbooking_dev_before_016_017.sql` bằng mysqldump (2,469,374 bytes). Không áp dụng production.
- Modal đánh giá hỗ trợ kéo-thả/chọn tối đa 3 ảnh, xem trước, xóa, progress và nhắc tránh ảnh có mặt người khác; chi tiết sân và Admin hiển thị thumbnail mở kích thước lớn. Ảnh đánh giá ẩn không xuất hiện trong API công khai; admin vẫn có thể xem ảnh.
- Test hồi quy ban đầu FAIL do service chưa có `addReviewImage`; sau sửa backend review tests 21/21 và frontend 393/393 PASS trên `sportbooking_test`/local. Chưa kiểm thủ công trình duyệt local/Render.
- Không có biến môi trường mới; dùng cấu hình kho ảnh hiện có. Không commit/push.

# 2026-12-14 — Ảnh đại diện người dùng

- Mở rộng `facility-image-storage.js` thành kho ảnh dùng chung cho cơ sở và avatar; avatar chỉ nhận JPG/PNG/WEBP, tối đa 5 MB, kiểm tra chữ ký bytes, tên ngẫu nhiên, xóa ảnh cũ local/Cloudinary. Production Cloudinary thiếu cấu hình trả lỗi rõ.
- Thêm migration 016 `users.avatar_url` nullable/default NULL; đã áp dụng/xác minh lặp lại trên `sportbooking_test` và `sportbooking_dev` sau khi tạo backup `infra/backups/sportbooking_dev_before_016_017.sql`. Không áp dụng production; chưa thêm biến môi trường.
- Thêm endpoint `/api/v1/users/me/avatar` chỉ thao tác tài khoản đăng nhập; giao diện hồ sơ có chọn/kéo-thả, preview, progress, đổi/xóa, kiểm chữ ký trước upload.
- Đồng bộ avatar trên header qua polling 5 giây, hồ sơ, Admin người dùng/đơn, đánh giá công khai không ẩn danh và Tìm đối/Ghép kèo; ảnh lỗi về chữ cái đầu, API không trả avatar cho đánh giá ẩn danh.
- Backend: 227/227; frontend: 393/393. Hồi quy avatar ban đầu FAIL 2/2 do service chưa có upload/xóa; sau triển khai PASS. Chưa kiểm thủ công trên trình duyệt local/Render.

# 2026-12-14 — Hiển thị giới tính và trình độ trong quản lý người dùng
- API Admin lấy `gender`/`skill_level` trực tiếp từ `users`, dùng chung hàm ánh xạ với API hồ sơ; Excel cũng xuất nhãn tiếng Việt tương ứng.
- Danh sách Admin tách tên, mã `#ID`, số điện thoại và email thành các dòng riêng; SĐT trống ghi “Chưa cập nhật”. Đăng ký cho phép bỏ qua giới tính/trình độ và lưu `NULL`, không đặt giá trị cho user cũ.
- Thêm kiểm thử thay đổi hồ sơ → API Admin, null/enum/Excel và trạng thái đăng ký không chọn. Test hồi quy frontend/backend thất bại trước khi sửa; frontend đạt 390/390, backend trên `sportbooking_test` đạt 220/220.
- Không migration; chưa kiểm tra thủ công trên local/Render. Không commit/push.

# 2026-12-14 — Đồng bộ ảnh bìa cơ sở trên Admin và giao diện người dùng
- API cơ sở dùng chung quy tắc chọn ảnh bìa từ `facility_images`, fallback `facilities.image_url`; danh sách Admin và API người dùng trả cùng URL.
- Bảng Admin, form/preview, trang chủ, tìm sân và chi tiết sân dùng URL bìa chuẩn hóa; ảnh lỗi quay về placeholder. Lưu đổi/xóa/sắp xếp tiếp tục refetch qua luồng hiện có.
- Thêm hồi quy đổi ảnh bìa và xóa bìa (ảnh kế tiếp/không còn ảnh). Test backend trước sửa FAIL do danh sách Admin không trả `image_url`; frontend test trước sửa FAIL do thiếu hàm chọn bìa.
- Frontend tests: 388/388; backend tests trên `sportbooking_test`: 219/219. Không cần migration; chưa kiểm tra thủ công trên local/Render.
- Không commit/push.

# 2026-12-14 — Áp dụng migration 014/015 cho sportbooking_dev
- Sao lưu trước thay đổi tại `infra/backups/sportbooking_dev_before_014_015.sql` (2,464,971 bytes); thư mục `infra/backups/` được thêm vào `.gitignore`.
- Chạy `migrate-facility-images.js` và `migrate-price-history.js` với `--database=sportbooking_dev`, sau đó chạy lại cả hai script để xác nhận idempotent. Không chạy migration trên `sportbooking_test` hoặc Render.
- Xác minh hai bảng mới tồn tại và đang rỗng; số dòng 15 bảng cũ không đổi (29 cơ sở, 29 sân, 96 đơn, 18.280 khung giờ). Các trường `facilities.image_url` hiện trống ở cả 29 cơ sở, nên không thể xác nhận ảnh bìa cũ hiển thị bằng dữ liệu local hiện tại.
- Backend khởi động lại và `/health` trả 200; API dữ liệu yêu cầu phiên đăng nhập nên chưa kiểm tra được bằng HTTP 200 trong phiên này. Kiểm tra khởi động mới cảnh báo song ngữ khi thiếu migration và chỉ rõ lệnh áp dụng dev/test; đã thêm unit tests.
- `npm --prefix backend run test:frontend`: 386/386; `npm --prefix backend test`: 219/219; `git diff --check` sạch. Không commit/push.

# 2026-12-14 — Quản trị cơ sở, ảnh/bản đồ và lịch sử giá
- Bật tạo cơ sở/sân; dùng chung form thêm/sửa, validate ở frontend/backend, cập nhật màn admin và thông báo refetch sau khi lưu.
- Thêm xác nhận xóa; cơ sở/sân từng có booking history không được xóa, thay vào đó đề xuất tạm khóa. Preview dùng dữ liệu draft, không ghi thay đổi.
- Thêm gallery tối đa 6 ảnh JPG/PNG/WEBP, 5 MB/ảnh, kiểm tra nội dung file, đặt ảnh bìa/sắp xếp/xóa; geocode Nominatim, marker kéo/thả và tọa độ dùng cho Google Maps.
- Migration `014-create-facility-images.sql` tạo bảng gallery rỗng, không xóa/sửa dữ liệu cũ. Local lưu ảnh dưới `infra/uploads`; production cần Cloudinary (`UPLOAD_STORAGE=cloudinary`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`). Chưa tạo tài khoản/keys và chưa chạy migration trên Render.
- Lịch sử giá lọc theo cơ sở/sân/khoảng ngày, phân trang mới nhất trước. Giá cấu hình, slot AVAILABLE tương lai, history và audit được ghi trong cùng transaction; rollback nếu có lỗi. Không ghi history nếu giá không đổi. Đơn cũ giữ snapshot giá.
- Migration `015-create-price-history.sql` tạo bảng history rỗng, không sửa schema booking và không backfill lịch sử cũ (không có nguồn giá cũ đáng tin cậy); 014 và 015 chỉ được áp dụng/xác minh trên `sportbooking_test`.
- Test theo giai đoạn: mục 4 frontend 383/383, backend 207/207; mục 5 frontend 385/385, backend 216/216; mục 6 frontend 386/386, backend 216/216. Lượt backend đầu mục 6 phát hiện fixture test dùng `updated_at` cũ sau request no-op (409 thay vì 500); fixture đã refetch timestamp và chạy lại đạt.
- Chưa xác nhận giao diện thủ công trên local/Render. Không chạy migration Render, không commit/push.

# 2026-12-14 — Cải tiến giao diện quản trị
- Dashboard: đặt nút xuất Excel cùng hàng với các tab kỳ thống kê; toolbar wrap ở màn hình hẹp, không đổi handler/kỳ export.
- Danh sách đặt sân: căn select kỳ thống kê, tải lại và xuất Excel theo đáy, cùng chiều cao 44px.
- Quản lý người dùng: bỏ nút disabled “Thêm người dùng mới”; giữ export và chức năng khóa/mở khóa. Roadmap ghi hướng phát triển admin tạo tài khoản chủ sân/nhân viên.
- Frontend tests: 383/383 đạt; test bố cục dashboard và booking xác nhận lỗi trước sửa, đạt sau sửa. Không đổi backend/schema.
- Không commit/push.

# 2026-12-14 — Xác nhận hoàn thành Module 12 trên local
- Người dùng xác nhận kiểm tra thủ công realtime Module 12 bằng hai trình duyệt và hai tài khoản trên local, các kiểm tra đều đạt; roadmap đánh dấu **Hoàn thành (local)**.
- Các trang tĩnh/chỉ đếm ngược được thiết kế không polling: trang chủ, tìm sân, danh sách thông báo (chuông vẫn polling qua header), vé điện tử, hoàn tất, hồ sơ và thanh toán.
- Chỉ xác nhận local; chưa xác nhận triển khai Render/TiDB. Không sửa code, không commit/push.

# 2026-12-14 — Đồng bộ số đếm các tab lịch sử
- Tab `Tất cả` đếm đơn đặt sân cộng các trận ghép không thuộc đơn của người xem; tab `Trận ghép` vẫn đếm mọi trận ghép.
- Dùng chung phép tính badge giữa các tab, kể cả tải trang, tự làm mới và trạng thái đang lọc/tìm kiếm; bộ lọc và nội dung danh sách giữ nguyên.
- Test hồi quy chuyển qua lại giữa tab đã FAIL trước sửa, PASS sau sửa. `npm test -- --frontend`: 381/381.
- Không đổi backend/schema, không commit/push.

# 2026-12-14 — Liên kết Live Radar và tên địa điểm kết quả ghép
- Live Radar trên chi tiết đơn hiện nút “Xem thông tin đối thủ” chỉ khi trận `MATCHED`, dẫn tới trang kết quả bằng request ID; trạng thái khác ẩn và xóa URL cũ.
- Trang kết quả ghép chỉ hiện tên địa điểm một lần khi tên sân trùng tên cơ sở.
- Thêm frontend tests; `npm test -- --frontend`: 381/381 đạt. Giao diện: **CHƯA XEM**.
- Không sửa backend/schema, không commit/push.

# 2026-12-14 — Điều hướng thẻ trận ghép trong lịch sử đặt sân
- Thẻ trận ghép điều hướng chủ đơn tới chi tiết booking và người xin ghép tới trang kết quả; không cấp liên kết booking cho người xin ghép.
- Tab `Tất cả` gộp trận của chủ đơn vào booking, có link `Xem trận ghép`; số đếm theo số thẻ hiển thị. Tab `Trận ghép` giữ nguyên.
- Ngày trận hiển thị `dd/mm/yyyy`; tên cơ sở/sân trùng nhau chỉ hiển thị một lần.
- Frontend tests: 379/379; backend `npm test`: 205/205. Giao diện: **CHƯA XEM** (local chuyển hướng đăng nhập; cổng 4173 không kết nối được).
- Không đổi schema, không commit/push.

# 2026-12-14 — Xác nhận hoàn thành Module 3 và vai trò ghép đối trên local
- Người dùng xác nhận kiểm thử thủ công Module 3 và thay đổi vai trò xin ghép theo thể thức trên local đều đạt.
- Roadmap đánh dấu Module 3, các mục 3.2 và 3.4 là **Hoàn thành (local)**; 3.1 và 3.3 đã hoàn tất trước đó.
- Chưa kiểm riêng gallery nhiều ảnh và số lượng/nội dung đánh giá do API không cung cấp dữ liệu; không đánh dấu các phần này hoàn tất riêng và không tạo dữ liệu giả.
- Không sửa code, không commit/push; không xác nhận triển khai Render/TiDB.

# 2026-12-14 — Vai trò xin ghép theo thể thức (Module 11)
- Bỏ lựa chọn vai trò thủ công; frontend tự gửi `INDIVIDUAL` cho Đơn, `TEAM_REP` cho Đôi và bóng đá, kèm dòng mô tả tương ứng.
- Backend từ chối vai trò không khớp thể thức; yêu cầu cũ không có `format` tiếp tục xin ghép được, không cập nhật dữ liệu cũ.
- Không đổi schema hoặc giá. Tiền đóng góp vẫn là `CEILING(50% tổng giá booking)` cho phía B/cả cặp; nếu là cặp thì các thành viên tự chia.
- Test mới xác nhận FAIL trước sửa, PASS sau sửa. `npm test -- --frontend`: 376/376; `npm test`: 205/205.
- Người dùng xác nhận kiểm tra thủ công thay đổi vai trò trên local đạt.

# 2026-12-14 — Xác nhận hoàn thành Module 1 trên local
- Người dùng xác nhận kiểm tra thủ công đăng ký, đăng nhập, hồ sơ, phân quyền, Điều khoản và Chính sách trên local đều đạt; roadmap chuyển Module 1 sang **Hoàn thành (local)**.
- Migration `users.favorite_sport VARCHAR(32) NULL` đã được áp dụng và xác minh trên `sportbooking_dev` local; đã có trên `sportbooking_test`. Migration **chưa chạy trên Render/TiDB**.
- Frontend tests: `npm test -- --frontend` đạt 372/372; backend tests gần nhất được ghi nhận 202/202.
- Không sửa code; không commit/push.

# 2026-12-14 — Hoàn thiện N1–N4 đăng ký và hồ sơ
- Thay nội dung hai trang pháp lý theo mockup, chỉ thêm disclosure SĐT/email A/B sau `MATCHED`; form dùng dialog iframe đọc trực tiếp các trang và giữ gate tới khi cuộn hết cả hai.
- Đăng ký lưu giới tính, môn và trình độ; `ADVANCED` được ánh xạ thành `GOOD`. Hồ sơ API/trang trả và cập nhật các trường; tài khoản cũ chưa có dữ liệu tiếp tục để trống.
- Chuẩn hóa email ở frontend/backend; xác thực tên miền bằng DNS Node, từ chối NXDOMAIN và cho qua lỗi mạng/time-out. Không gửi email xác nhận.
- Migration duy nhất `users.favorite_sport VARCHAR(32) NULL` đã chạy và kiểm tra lặp trên `sportbooking_test`; hướng dẫn Render/TiDB và lệnh `sportbooking_dev` chỉ được ghi, không chạy.
- `npm test` backend: 202/202; `npm test -- --frontend`: 365/365. Giao diện chưa xem trong trình duyệt.

# 2026-12-14 — Trang Điều khoản và Chính sách bảo mật (Module 1)
- Tạo hai trang pháp lý tiếng Việt, công khai không cần đăng nhập; thay placeholder footer bằng liên kết và thêm liên kết đầy đủ ở cả hai form đăng ký.
- Rút gọn nội dung nhúng trong form nhưng giữ nguyên cấu trúc `.sb-legal-document` và consent gate; mô tả đúng việc SĐT/email chỉ hiển thị cho A/B khi trạng thái ghép là `MATCHED`, tránh cam kết chưa xác minh.
- Frontend tests: `npm test -- --frontend` đạt 360/360; backend tests: `npm test` đạt 194/194.
- Module 1 còn chờ smoke test thủ công bước 11 và xác nhận hồ sơ với API thật. Quên mật khẩu vẫn là tùy chọn ở Module 14.

# 2026-12-14 — Xác nhận local các tiêu chí Module 4 còn lại
- Người dùng xác nhận kiểm tra trên local các tiêu chí 4.1 (chọn khung liền kề), 4.2 (khóa giờ đã qua/gần giờ bắt đầu), 4.3 (màn hình xác nhận), 4.7 (gồm tài khoản khác thấy khung giờ đang giữ) và 4.8 đều đạt.
- Roadmap cập nhật các mục 4.1, 4.2, 4.3 và 4.7 sang **Hoàn thành (local)**; Module 4 và mục 4.8 giữ trạng thái **Hoàn thành (local)**.
- Không sửa code; không chạy test theo yêu cầu chỉ cập nhật tài liệu.

# 2026-12-14 — Trang thanh toán xử lý hết hạn giữ chỗ (Module 4)
- Khi countdown về `00:00`, frontend đọc lại trạng thái booking từ server; đơn `CONFIRMED`/payment `PAID` tiếp tục tới vé, chỉ đơn chưa thanh toán và đã hết hạn mới hiện trạng thái hết hạn.
- Trạng thái hết hạn khóa nút xác nhận và phương thức thanh toán, ẩn QR, đổi nhãn thành “Đã hết hạn giữ chỗ”; thông báo trong trang đếm ngược 5 giây, có nút về trang chủ ngay, và tự chuyển bằng `location.replace('/trangchu-user.html')`.
- Mở lại đơn `EXPIRED` chưa thanh toán cũng hiện cùng trạng thái; nếu không xác minh được server thì không giả định hết hạn.
- Frontend tests: `npm test -- --frontend` đạt 352/352.
- Theo xác nhận của người dùng, roadmap đánh dấu Module 4 **Hoàn thành (local)** và tiêu chí 4.8 hoàn tất local.

# 2026-12-14 — Xác nhận local Module 4–6
- Người dùng xác nhận kiểm tra trình duyệt local: đặt sân, thanh toán, vé QR, chặn đặt trùng, hết hạn giữ chỗ và hủy đơn đều đạt.
- Roadmap đánh dấu Module 5 **Hoàn thành (local)** và ghi nhận xác nhận local cho luồng đặt sân/chống trùng/hết hạn ở Module 4, cùng thao tác hủy ở Module 6.
- Quy tắc hoàn tiền/preview của Module 6 chưa được nêu là đã kiểm.

# 2026-12-14 — Nghiệm thu local Module 9 và Module 11
- Roadmap chuyển Module 9 và Module 11 sang trạng thái **Hoàn thành (local)**.
- Người dùng xác nhận đã kiểm tra thủ công giao diện hai module trên local và đạt; người dùng cũng xác nhận lịch ngày 27/12 đã có khung giờ.
- Chạy lại trên `sportbooking_test`: backend `npm test` 194/194 đạt; frontend `npm test -- --frontend` 345/345 đạt.
- Chưa triển khai lên Render/TiDB. Trước khi deploy Module 11, cần áp dụng và xác minh migration 011 và 012 trên đúng database của môi trường triển khai.

# 2026-12-13 — Hoàn thiện Q1–Q7 giao diện và ghép đối
- Lịch sử đặt sân gộp thẻ trận ghép vào tab Tất cả, phân biệt tab Trận ghép và áp dụng tìm kiếm/bộ lọc môn; lỗi tải trận ghép không làm hỏng danh sách đơn.
- API kết quả ghép trả SĐT/email đối phương chỉ cho A/B khi `MATCHED`; trang kết quả dùng `tel:`/`mailto:`, không lộ contact trong API danh sách.
- Tách trạng thái Hết hạn và hai nguồn hủy; RANDOM không chuyển `WAITING_RELAX`, không ghi nhãn nới lỏng sai.
- Ẩn dòng Mã giao dịch khi không có mã thật; cập nhật ghi chú chia sẻ liên hệ và tài liệu nghiệp vụ/thiết kế.

## 2026-12-13 — Khắc phục F1–F5 runtime tìm đối
- Đọc-only `sportbooking_dev` xác nhận `match_requests.auto_relax` thiếu; `match_request_events` đủ cột. Không ghi hoặc chạy migration trên dev.
- Gom đọc request qua repository chung cho booking detail/history/result; đọc fallback khi thiếu cột tùy chọn, lỗi schema trả 503 `MATCH_SCHEMA_NOT_READY`, lỗi bất ngờ có log/request ID; startup cảnh báo cột thiếu và lệnh migration.
- Đúng lead theo giờ Việt Nam của slot đầu tiên và `MATCH_MIN_LEAD_MINUTES`: 8 giờ/180 phút được phép, 179 phút bị từ chối; lỗi schema không còn bị gán thành lỗi thiếu thời gian.
- Chi tiết booking dùng chung một lần tải/view-model cho Live Radar và khối tìm đối; mở yêu cầu cập nhật tại chỗ, retry và thông báo lỗi có mã riêng.
- Trang kết quả dùng `request_id`, hỗ trợ chủ trận/người xin ghép, ẩn contact, có state SEARCHING/EXPIRED/CANCELLED/MATCHED và retry; link thông báo truyền đúng ID.
- HTTP tests trên `sportbooking_test`: schema đủ/thiếu `auto_relax`, thiếu bảng, lead-time, role A/B/third-party và nhất quán kết quả đạt. Browser thật xác nhận mở request, SEARCHING, MATCHED, trang kết quả A/B.
- `node --check` 19/19; frontend 318/318 hai lượt. Backend 183/187 hai lượt; ba test ngoài phạm vi lỗi lặp lại ở admin (2) và facilities (1). `sportbooking_dev` cần migration trước khi thao tác ghi; Module 11 giữ trạng thái Đang làm.

## 2026-12-13 — Khắc phục L1–L4 Module 11
- GĐ1: gom URL tìm đối vào `matchmaking-api.js`, chuẩn hóa route miss thành `ROUTE_NOT_FOUND` và lỗi UI thân thiện; lịch sử người xin ghép dựa trên event `JOIN_REQUESTED`, nên yêu cầu đã hết hạn vẫn còn trong lịch sử. L1 URL cụ thể trong ảnh không có network trace để xác định; contract test trên `createApp` xác nhận các URL frontend hiện khai báo không rơi vào route miss.
- GĐ2: migration runner chấp nhận cột `auto_relax` của migration 012 khi xác minh migration 011; HTTP test xác nhận bật/tắt, chuyển chu kỳ tự động, thông báo MATCH và `EXPIRED` khi không đủ thời gian. Cập nhật quy tắc, đặc tả và yêu cầu deploy TiDB.
- GĐ3: ẩn hoàn toàn cảnh báo khi số quá hạn bằng 0; khi lớn hơn 0 hiển thị dải hổ phách có số lượng và hướng dẫn kiểm tra tác vụ nền.
- Kiểm chứng trên `sportbooking_test`: migration 012 xác minh thành công; backend 179/179 hai lượt, frontend 313/313 hai lượt; `node --check` 187 JavaScript đạt.
- Browser localhost chuyển hướng tới đăng nhập; chưa có phiên test để xem trạng thái UI: CHƯA XEM BẰNG TRÌNH DUYỆT.

# 2026-12-13 — Cập nhật P1–P5 tìm đối
- P1: trang chủ A hiển thị tối đa 5 yêu cầu của chủ; lỗi ẩn là lớp `.hidden` vẫn đặt `display:none` sau khi JS chỉ thay thuộc tính `hidden`.
- P2–P3: dùng renderer thẻ chung, trạng thái/CTA và bố cục thống nhất; thêm điều hướng Phòng chờ dùng chung cùng tab lịch sử qua URL.
- P4: chuyển trạng thái quá hạn ngay khi API đọc/ghi chạm request, giới hạn quét nền 15 giây; thêm ngưỡng quyết định, `auto_relax`, kiểm tra thể thức khi đã nới lỏng và migration 012.
- P5: cập nhật nhãn và màu trung tính/đỏ theo số liệu của khối sức khỏe matchmaking.
- Kiểm chứng trên `sportbooking_test`: migration 012 đã áp dụng/xác minh; backend 178/178 và frontend 304/304, mỗi suite chạy hai lượt; `node --check` 83 JS và `git diff --check` đạt.
- Browser mở trang tĩnh nhưng API trả 403/tính năng không bật; không xác minh được các trạng thái UI yêu cầu và không chụp ảnh. Ghi đúng: CHƯA XEM BẰNG TRÌNH DUYỆT.

# 2026-12-12 — Hoàn thiện GĐ1–GĐ5 Module 11 theo ảnh thật
- Thêm `matchmaking-format.js` dùng chung cho enum, ngày, giờ, thời gian còn lại, đồng hồ và tên rút gọn; loại enum thô và "Trung binh" khỏi các trang Module 11.
- Thêm `matchmaking-card.js` dùng chung cho trang chủ/phòng chờ, hai nút grid bằng nhau, trạng thái disabled/lý do và tên sân/cơ sở không lặp.
- Thêm `GET /api/v1/match-requests/owned` trước route `:id`, chỉ trả yêu cầu của chính người xem; frontend trang chủ/phòng chờ hiện khu "Trận của bạn" và loại trận chủ khỏi danh sách xin ghép.
- Sửa header/filter/footer phòng chờ: container/footer dùng chung, không overflow-x, filter wrap, tiêu đề không che bởi header sticky.
- Chuẩn hóa khối tìm đối chi tiết booking và nhãn lịch sử; giữ polling và không dựng lại toàn trang.
- GĐ1: route cố định `/match-config`, `/match-requests`, `/match-requests/mine`, `/match-requests/owned` được quét bằng createApp thật; id sai trả `INVALID_MATCH_REQUEST_ID` và message thân thiện. GĐ2–GĐ3: trang chủ/phòng chờ dùng Promise.allSettled cho hai khu, card owned/other dùng chung, modal chi tiết/xác nhận cùng thành phần, error map tiếng Việt, filter grid và polling 5 giây. GĐ4: quét M1/M2/M5/M7 đạt. GĐ5: dashboard chia hiện tại/kỳ, API/Excel/Top sân dùng dữ liệu thật.
- Kiểm chứng cuối: backend 166/166 hai lượt, frontend 294/294 hai lượt, `node --check` 174/174 JS. Browser DOM thật CHƯA XEM BẰNG TRÌNH DUYỆT vì CDP timeout; không ghi PASS cho bố cục.

# 2026-12-12 — Khắc phục cấu hình tìm đối sau điều hướng thật
- Sửa race giữa `booking-page.js`/`booking-complete-page.js` và header dùng chung: hai trang chờ `SportBookingHeaderReady` trước khi render khả năng tìm đối, tránh cache trạng thái “Không thể tải cấu hình” khi config chưa sẵn sàng.
- `GET /api/v1/match-config` được retry một lần khi lần đầu lỗi mạng hoặc HTTP không thành công; lần hai thành công thì `SportBookingConfig` được phục hồi trong cùng trang, không cần F5.
- Ngưỡng 180 phút được hiển thị thống nhất bằng “3 giờ”; khung dưới ngưỡng hiện lý do và nút `Mời bạn bè` ngay lần đầu, khung đủ điều kiện cho phép mở tìm đối ngay.
- Test hồi quy mô phỏng lần đầu thất bại/lần hai thành công đạt; test giao diện đủ/dưới ngưỡng đạt. Frontend suite 276/276, `git diff --check` đạt.
- Chưa ghi request/response thực tế của browser điều hướng thật vì browser/CDP và server frontend 3100 không sẵn sàng trong lượt này; không tự suy đoán status hoặc response.

# 2026-12-11 — Khắc phục lỗi Module 11 và chuyển hướng phòng chờ
- Thêm Live Radar theo dữ liệu thật vào trang xác nhận đặt sân: trạng thái SEARCHING/WAITING_RELAX/MATCHED/CANCELLED/EXPIRED, countdown theo deadline backend, tiêu chí ghép, đối thủ/mã ghép, lịch thi đấu và nút dừng tìm đối; polling 5 giây chỉ làm refresh dữ liệu, không tự kết luận kết quả.
- Bỏ nhãn “Sắp có” khỏi trang xác nhận/thông báo/chi tiết booking liên quan tới Module 11 và giữ tab/thao tác MATCH hoạt động theo feature flag backend.
- Log/backend và metadata DB xác định nguyên nhân các API booking detail, pending hold, matchmaking list và expiry job lỗi là `ER_NO_SUCH_TABLE` (errno 1146, SQLSTATE 42S02): `sportbooking_dev` thiếu `match_requests` và `match_request_events`. Migration 011 đã được áp dụng theo phê duyệt; không tạo payment/booking giả và không dùng booking 67 để thanh toán/test.
- Tiến trình backend đã chạy tự động hết hạn booking 67 khi lock quá hạn. SELECT-only xác nhận booking `EXPIRED`, payment `PENDING`, slot 76254 `AVAILABLE`, không có matchmaking request; không thực hiện ghi để khôi phục.
- Bỏ mục “Tìm kiếm” khỏi header người chơi; trang danh sách dùng `/phong-cho.html`, URL cũ chỉ chuyển hướng tương thích. Trang chủ lấy dữ liệu phòng chờ từ API thật, có empty state yêu cầu, carousel; phòng chờ có lọc giờ bắt đầu, phân trang và chỉ công khai dữ liệu cần thiết.
- Integration test trên `sportbooking_test` xác nhận GET booking và pending hold, thanh toán thành công tạo đúng một request, và list API trả pagination; fixture được cleanup. Matchmaking service 12/12, frontend suite 260/260, integration 1/1; syntax và `git diff --check` đạt.
- Hoàn thiện list: API trả `SEARCHING` và `WAITING_RELAX` còn hiệu lực, chỉ booking `CONFIRMED`/payment `PAID` có slot tương lai; không loại request của chủ. Trang chủ/phòng chờ render trạng thái và tiêu chí thật, có loading/error/retry/empty state; trang chi tiết tải API theo `request_id`, dùng endpoint join có sẵn và không cho chủ tự xin ghép.
- Notification `MATCH_REQUEST` điều hướng tới `/phong-cho.html?request_id=...`; SELECT-only trên `sportbooking_dev` xác nhận thông báo tạo request đang mang đúng `resource_id` (request 4 → notification 102; request 3 → notification 99). Không ghi dữ liệu DB.
- Radar có vùng quét CSS xoay 360° liên tục, dùng `effective_status`/lý do từ backend, retry khi tải trạng thái lỗi và dừng polling khi backend trả trạng thái cuối; reload vẫn lấy trạng thái từ booking API. Test lượt này: backend matchmaking 16/16, frontend 268/268 (không chạy HTTP integration test cần DB), `node --check` và `git diff --check` đạt.
- Browser localhost trả trang đăng nhập cho route được bảo vệ; chưa đăng nhập hoặc thanh toán trong browser. E2E bằng tài khoản test sẵn có và ghép thực tế vẫn **BLOCKED**, Module 11 chưa được nghiệm thu hoàn tất.

# 2026-12-11 - Hoàn thiện điều hướng và giao diện tìm đối/ghep đối
- Bản triển khai ban đầu đổi nhãn điều hướng tìm đối trên header thành “Tìm kiếm”; hạng mục này đã được thay thế bằng trang phòng chờ và không còn mục menu riêng.
- Hoàn thiện trang phòng chờ với bộ lọc môn thể thao, khu vực, hình thức ghép, trình độ và ngày; có loading, empty, error và nút thử lại/xóa bộ lọc.
- Trang chủ tải tối đa 6 yêu cầu đang hiệu lực từ API matchmaking, render card thật, carousel ngang trên desktop/mobile và empty state hướng dẫn đặt sân.
- Backend lọc kết hợp thêm môn/khu vực/hình thức/trình độ nhưng không tạo API hoặc bảng dữ liệu trùng; quyền, booking/payment/criteria và trạng thái tiếp tục được backend kiểm tra.
- Backend local port 3000 đã restart để nạp thay đổi. Test: matchmaking service 11/11; frontend 259/259; JavaScript syntax và `git diff --check` đạt. Chưa chạy integration DB hoặc browser E2E với tài khoản thật.

# 2026-12-11 — Triển khai Module 11 tìm đối, ghép và nới lỏng
- Tạo migration 011 cho `match_requests` và `match_request_events`, có FK/unique/index và constraint chu kỳ; migration đã được áp dụng và xác minh trước đó trên `sportbooking_test`. Không chạy lại migration trong lượt này do MySQL local không lắng nghe.
- Tích hợp backend API/logic ghép, kiểm tra chủ booking/PAID/thời gian, criteria/profile và booking xung đột; khóa trạng thái trong transaction để chỉ có một người thắng, tạo một mã match, ghi `JOIN_REQUESTED`/`MATCHED` và thông báo MATCH. Có chu kỳ đầu, cửa sổ nới lỏng một lần, chu kỳ hai, worker hết hạn, đóng khi booking bị hủy và không sửa thanh toán ngoài luồng booking.
- Thêm trang danh sách yêu cầu, xin ghép, kết quả/mã ghép/đóng góp; nối trạng thái detail/history và hành động nới lỏng/hủy; polling trang tìm đối 5 giây; thêm KPI tìm đối trong dashboard Admin. `MATCHMAKING_ENABLED` vẫn false.
- Backend unit tests không dùng DB: 73/73; frontend tests: 254/254 (loại `booking-cancellation-http.test.js` vì cần MySQL); Module 11 service/detail/page tests tập trung: 21/21; JavaScript syntax và `git diff --check` đạt.
- Chưa xác minh integration DB hoặc browser end-to-end: kết nối `127.0.0.1:3306` bị từ chối trong lượt này. Không chạy seed/reset/xóa dữ liệu, không dùng `sportbooking_dev`/DB từ xa, không bật flag, commit hoặc deploy.
- Nghiệm thu bổ sung sau đó tái hiện lỗi payment thành công không tự tạo yêu cầu: `lockBooking()` thiếu `match_preference`. Đã bổ sung cột vào SELECT; test repository + matchmaking tập trung 11/11 và integration payment trên `sportbooking_test` 1/1 đạt. Fixture kiểm thử được dọn sạch và đối chiếu không còn user, facility, court, booking, request hoặc notification test.
- Nghiệm thu Module 11 vẫn chưa hoàn tất: KPI Admin còn BLOCKED và các tiêu chí E2E khác chưa được tái xác minh. Roadmap vẫn giữ trạng thái hiện tại.

# 2026-12-10 — Quản lý đánh giá trong Admin
- Thêm mục con “Quản lý đánh giá” dưới “Cơ sở & Sân”; chuyển nội dung bằng query/history trên cùng trang, giữ nguyên màn hình và trạng thái quản lý cơ sở/sân.
- Màn hình review dùng một dropdown phẳng “Cơ sở / Sân”: một lựa chọn “Tất cả cơ sở” và danh sách từng sân theo tên lấy động từ API. Giá trị lọc là ID sân, loại trùng bằng ID và làm mới danh sách khi mở view hoặc dữ liệu sân thay đổi; giữ lọc số sao/trạng thái, thống kê và phân trang đồng bộ, reset trang 1 khi đổi lựa chọn. Hiển thị ngày, tên hiển thị và nhãn “Người chơi ẩn danh”. API Admin không trả email/SĐT; chỉ giữ thao tác ẩn, không cho Admin sửa review.
- API `GET /admin/reviews` bổ sung lọc `facility_id`; tiếp tục yêu cầu xác thực và quyền ADMIN.
- Kiểm thử tập trung: backend review/repository/quyền Admin 10/10; frontend review/Admin 46/46; syntax và `git diff --check` đạt. Browser với API mock local (3 cơ sở, 6 sân, 25 đánh giá) xác nhận lọc cơ sở/sân, sao/trạng thái, phân trang và quay lại màn hình Cơ sở & Sân; request 200, không lỗi Console. Integration DB không chạy; không kết nối database, chạy migration hoặc seed.

# 2026-12-09 — Lịch 14 ngày và lựa chọn đánh giá ẩn danh
- Generator slot chạy theo cửa sổ trượt 14 ngày tính theo giờ Việt Nam, lấy giờ mở/đóng và giá từng sân/cơ sở từ dữ liệu nghiệp vụ; không tạo slot đã qua, không vượt closing_time, giữ unique slot và bảo toàn slot LOCKED/BOOKED.
- Server chạy generator một lần lúc khởi động và định kỳ mỗi giờ; một chạy trùng có 0 slot thêm. Trong `sportbooking_dev`, backup trước ghi đã tạo tại session; 29 sân đã được sinh 5.941 slot cho 09/12/2026–22/12/2026, lần hai `slots_added=0`.
- Database chưa có bảng/cột ngày nghỉ, nên theo xác nhận kế hoạch chỉ dùng opening_time/closing_time hiện có; không tự thêm cấu hình ngày nghỉ chưa được cung cấp.
- Thêm migration 010 `reviews.is_anonymous BOOLEAN NOT NULL DEFAULT FALSE`; review cũ mặc định hiển thị tên. Public API dùng tên công khai hoặc “Người chơi ẩn danh” và không trả email/SĐT.
- Form lịch sử có radio hiển thị tên tài khoản/ẩn danh, create/update truyền boolean và form sửa giữ lựa chọn từ API.
- Kiểm thử tập trung backend: 7/7 đạt; frontend review module: 3/3 đạt. Chrome port 3187 mở trang đăng nhập/API public thành công, nhưng không có tài khoản thật để tạo/sửa review và xác minh lưu database qua browser trong lượt này.

# 2026-12-09 — Sửa lỗi lưu đánh giá khi nhận xét để trống
- Nguyên nhân gốc: tiến trình backend local trên port 3000 đã được khởi động trước khi source hỗ trợ `is_anonymous`, nên validator trong process cũ từ chối payload mới bằng `INVALID_REVIEW`. Đã khởi động lại backend local để nạp code hiện hành, không sửa `.env`.
- Request create/update gửi `{ rating: number, comment: string, is_anonymous: boolean }`; comment rỗng được chuẩn hóa thành `NULL`, đồng thời validation chấp nhận `comment: null`.
- Trường không hỗ trợ nay trả lỗi nêu rõ field bị từ chối; frontend tiếp tục hiển thị nội dung lỗi cụ thể từ API.
- Kiểm thử: service 7/7, API payload 2/2, review module 3/3, booking history 32/32. Không ghi review vào database.

# 2026-12-09 — Triển khai và khắc phục Module 9 đánh giá sân
- Thêm migration 009 cho bảng `reviews`: `booking_id` unique, FK booking/user/court, rating 1–5, trạng thái `VISIBLE/HIDDEN`, timestamp DATETIME(3), index court/status/time và user/time.
- Thêm domain backend review với API tạo/sửa review của booking hoàn thành, đọc summary/list công khai, đọc review của chính chủ đơn, và admin xem/lọc/ẩn review bằng transaction + audit.
- Loại bỏ `courts.initial_rating` khỏi điểm/điểm trung bình review; public facility/court chỉ trả điểm aggregate từ review công khai. Khi chưa có review hiển thị `Chưa có đánh giá`, khi API lỗi hiển thị trạng thái lỗi riêng.
- Nối form đánh giá/chỉnh sửa vào lịch sử, phân trang và trạng thái tải/lỗi/rỗng vào chi tiết sân, cùng khu vực quản lý/ẩn review trong trang quản trị hiện có.
- Tách nút xem vé khỏi hành động đánh giá; booking phải có trạng thái DB và trạng thái hiển thị `COMPLETED` mới được đánh giá. Giữ nguyên kiểm tra chủ booking và trạng thái review.
- API đọc review công khai không còn bị middleware xác thực của router facilities chặn khi request rơi qua router; các route facilities vẫn xác thực riêng, còn tạo/sửa/ẩn review giữ nguyên xác thực và phân quyền.
- Tải summary và danh sách độc lập, phân biệt API lỗi với danh sách rỗng, giữ lỗi HTTP và cho retry; không thay dữ liệu lỗi bằng dữ liệu giả.
- Kiểm thử: frontend 246/246; Module 9 service + integration 13/13; auth/booking/status regression 19/19; JavaScript syntax và diff check đạt. Chrome với API mock: xác nhận click mở form, tạo/sửa và refresh trạng thái, empty/error/retry, gold styling và mobile không tràn ngang. Đây không phải kiểm thử UI với backend đăng nhập thật; focus-visible/disabled chưa được đo kết luận. API review ẩn danh trên `sportbooking_dev` loopback trả summary/list 200 với body rỗng hợp lệ; test integration trên `sportbooking_test` xác nhận create/update/admin không xác thực bị từ chối. Không chạy migration/seed và không ghi dữ liệu vào `sportbooking_dev`.
- Audit chỉ đọc khung giờ `sportbooking_dev`: không có `time_slots` cho bất kỳ sân nào trong 2026-12-09–2026-12-22; dữ liệu hiện có kết thúc 2026-11-29. Vì vậy không thể xác minh hiển thị khung tương lai có dữ liệu; không chạy slot generator và không thay đổi database. UI hiện tại đọc đúng court ID/ngày được chọn; cần bổ sung dữ liệu theo quy trình được duyệt trước khi kiểm tra end-to-end.

# 2026-12-09 — Hardening production và hoàn thiện quản trị cơ sở/sân
- Production chỉ nhận DB `sportbooking`, từ chối user root (kể cả tên TiDB kết thúc `.root`) và mật khẩu DB rỗng, yêu cầu `DB_SSL=true` và `COOKIE_SECURE=true`; development/test không áp guard production và localhost hỗ trợ `DB_SSL=false`.
- Slot generator mặc định tắt trong production; bật tường minh mới chạy. `.env.example` tắt rõ slot generation để kiểm thử. Lỗi DB được ghi có cấu trúc với timestamp, code, errno, sqlState, module/operation và request ID, không ghi message/stack/SQL/parameters; phản hồi lỗi nội bộ vẫn chung.
- Nối nút sửa/xóa cơ sở với API hiện có; thêm API/UI xóa sân trong transaction, optimistic timestamp và audit; từ chối xóa sân có booking history.
- Backend unit tests: 53/53 (baseline 43/43); frontend: 239/239 (baseline 238/238); `node --check` và `git diff --check` đạt. Không chạy integration suite, server, migration, seed hoặc slot generator.
- Cấu hình `.env` cục bộ đang trỏ tới TiDB nhưng khai báo `APP_ENV=development`; không chỉnh sửa hoặc dùng cấu hình đó để chạy. Kiểm tra đọc-only MySQL loopback với `DB_SSL=false` không xác thực được do thiếu thông tin đăng nhập local; cần xác nhận cấu hình local trước khi kiểm tra kết nối thực tế. Chưa deploy.

## 2026-11-16 — Loại dữ liệu trước deploy khỏi số liệu Admin
- Dùng chung điều kiện booking hợp lệ: user còn tồn tại và `created_at` từ `2026-11-15T17:00:00.000Z`; áp dụng cho danh sách, thống kê, biểu đồ, top sân, xuất Excel và slot.
- Đồng bộ `today`/`7d`/`30d` theo ngày tạo đơn UTC+7, status sáu nhóm, page size backend 10 và kỳ thống kê giữa Tổng quan/Đơn đặt sân; ghi rõ Ngày chơi là bộ lọc riêng.
- Lịch Khung giờ & Giá chỉ giữ trạng thái đã đặt/đang giữ của booking hợp lệ; không thay đổi dữ liệu slot. Sửa render dashboard thiếu phần tử và thêm nút thử lại khi API lỗi.
- Đối chiếu SELECT-only trên `sportbooking`: 66 booking → 2 hợp lệ; cả ba kỳ có dashboard/danh sách/tổng status = 2; 2 slot đặt của tuần 16–22/11 khớp 2 booking hợp lệ.
- Frontend tests: 231/231; backend service tests: 4/4; `node --check` đạt. Không migration, không ghi DB.

## 2026-11-15 — Làm mới giao diện hồ sơ cá nhân
- Áp bố cục hai cột, thẻ hồ sơ, điều hướng và trường nhập theo mockup; giữ nguyên form/API/validation và header dùng chung.
- Ẩn thống kê, CLB, hạng, sở thích và các trường không có API; phần tóm tắt dùng dữ liệu tài khoản thật qua `textContent`.
- Fidelity baseline trước khi đổi markup FAIL vì thiếu lớp và khối sidebar; sau thay đổi PASS. Frontend: 34/34 file test; `node --check` đạt.
- Browser với API giả ở desktop/mobile: không tràn ngang; focus bàn phím và trạng thái tải được xác nhận. API thật: **Chờ người dùng xác nhận**.

## 2026-11-15 — Lọc ngày và khung giờ tìm sân
- Bật lọc ngày chơi và các khung giờ ở cả thanh tìm kiếm/bộ lọc chi tiết; đồng bộ lựa chọn, URL/back, phân trang, reset và ngày truyền sang trang chi tiết sân.
- API xác thực phạm vi 14 ngày theo UTC+7, lọc qua `EXISTS` với cùng điều kiện slot chọn được của lưới giờ; test frontend 3/3, facilities integration 1/1, `node --check` đạt.
- Bộ lọc tiện ích tiếp tục hoãn: dữ liệu hiện là văn bản tự do không có mã chuẩn; kiểm tra trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-15 — Đồng bộ hotline hỗ trợ và trạng thái vé điện tử
- Đồng bộ hotline nền tảng SportBooking về đầu vào chung `frontend/shared/support-constants.js` và footer dùng chung `frontend/shared/footer.js`; tất cả trang giao diện đọc số từ cùng một nguồn, không hardcode ở từng file, trong khi hotline sân của từng cơ sở vẫn giữ theo dữ liệu sân.
- Sửa logic trạng thái vé điện tử ở chi tiết/lịch sử theo dữ liệu thật: khi có vé nhưng booking đã hủy/hoàn tiền hoặc hết hạn, hiển thị `VÉ ĐÃ VÔ HIỆU`; khi có vé hợp lệ và thanh toán thành công thì `ĐÃ PHÁT HÀNH`; khi không có vé thì `CHƯA PHÁT HÀNH`.
- Cập nhật API/renderer dùng chung để đồng bộ logic giữa lịch sử đặt sân và trang chi tiết đơn; kiểm tra dữ liệu booking #59 cho thấy ticket tồn tại nhưng đơn `CANCELLED` + `payment_status = REFUNDED` nên phải vô hiệu.
- Kiểm tra nguồn dữ liệu và giao diện: hotline/ticket đều kiểm tra lại theo dữ liệu thực tế; no hardcode lặp lại vì sử dụng source-of-truth. Kiểm tra trình duyệt: **Chờ người dùng xác nhận**.
- Sửa footer để gán hotline sau khi gắn footer vào DOM; kiểm tra trình duyệt thấy `support-constants.js` và `footer.js` đều trả HTTP 200, không phát sinh lỗi JS (ngoài cảnh báo Tailwind CDN có sẵn).
- Vé có thiếu `qr_code` nay được trình bày vô hiệu thay vì ném lỗi; lỗi dựng một đơn được cô lập, ghi Console và không làm mất các thẻ khác. `frontend/tests/booking-history.test.js`: 25/25 đạt; `node --check` và `git diff --check` đạt.

## 2026-11-15 — Admin: xuất Excel các báo cáo còn lại
- Thêm xuất Excel cho Tổng quan, Người dùng, Cơ sở & Sân, Khung giờ & Giá; chuyển trang Đơn đặt sân sang dùng chung module tải và dựng workbook, giữ tên file/hành vi hiện có.
- Tệp báo cáo dùng tiếng Việt, cố định/in đậm hàng tiêu đề, định dạng ngày/giờ/tiền, thoát công thức và giới hạn 5.000 dòng; audit theo action mà không ghi dữ liệu cá nhân.
- Bỏ dòng chân thẻ “Doanh thu trong kỳ … / Theo dữ liệu API” ở biểu đồ Tổng quan; giữ nguyên số liệu, biểu đồ và trạng thái rỗng.
- HTTP integration cho quyền, bộ lọc, workbook, khớp số liệu dashboard, giới hạn, audit và dữ liệu nhạy cảm đạt; frontend 31/31 file test, `node --check` đạt, `npm test` 93/93 hai lượt liên tiếp trên `sportbooking_test`.
- Đã kiểm tra metadata schema `sportbooking_dev` bằng truy vấn chỉ đọc; các bảng/cột báo cáo tồn tại. Kiểm tra trình duyệt: **Chờ người dùng xác nhận**. Cần khởi động lại server.

## 2026-11-14 — Đồng bộ cơ sở admin–khách, KPI và xóa cơ sở
- Nguyên nhân cơ sở id 30 “sân bóng” không hiện cho khách: truy vấn public dùng `INNER JOIN courts` nên cơ sở 0 sân con bị loại; dữ liệu đọc-only trên `sportbooking_dev` cũng cho thấy cơ sở này đang `is_active=0` và có 0 sân. Không thấy cache backend/ETag; response đã `no-store`, còn fetch frontend nay đặt `cache: 'no-store'`. Bộ lọc môn/khu vực chỉ áp dụng khi người dùng chọn; không lọc theo khung giờ trống.
- GET danh sách, tìm sân/trang chủ và chi tiết chỉ công khai cơ sở đang mở có ít nhất một sân con hoạt động; cơ sở mới tạo bằng form có sân đầu tiên hiển thị ngay. Cơ sở không có sân vẫn hiện trong admin với nhãn “Chưa có sân”.
- KPI tổng/mở/khóa nay đếm cơ sở trên toàn bộ dữ liệu, tổng bằng mở + khóa; giữ trường summary cũ tương thích. Tỷ lệ lấp đầy 7 ngày không đổi; cập nhật theo polling 5 giây và sau thao tác.
- Thêm DELETE cơ sở có expected_updated_at; chặn nếu có booking ở mọi trạng thái, xóa phụ thuộc và ghi `DELETE_FACILITY` trong cùng transaction. Bảng theo thứ tự: `booking_slots` → `time_slots` → `courts` → `facilities`; không xóa dữ liệu `sportbooking_dev`.
- Sửa phạm vi hàm popup/xóa để handler hàng cơ sở gọi được; test frontend 198/198, backend `npm test` 90/90 ở hai lượt liên tiếp trên `sportbooking_test`; `node --check` 12 file JS và `git diff --check` đạt.
- Kiểm tra giao diện bằng trình duyệt: **Chờ người dùng xác nhận**. Cần khởi động lại server để nhận thay đổi.

## 2026-11-14 — Admin: hoàn thiện luồng cơ sở và sân
- Bổ sung form tạo cơ sở với sân đầu tiên, môn thể thao, giá thường và giá giờ vàng; backend yêu cầu có ít nhất một sân, validate giờ tròn và hỗ trợ giờ đóng 24:00.
- Tạo sân, 14 ngày khung giờ một giờ, giá theo khung giờ vàng và admin audit cùng transaction; sửa giờ chỉ cắt khung tương lai AVAILABLE, giữ khung đã đặt và từ chối nếu còn đơn hiệu lực ngoài giờ mới.
- Sau lưu, cập nhật hàng/số liệu ngay; khách nhìn thấy cơ sở, giờ và khung mới, có thể đặt. Lỗi giờ hiện tiếng Việt cạnh trường.
- HTTP integration: 19/19; frontend tests: 197/197; `node --check` đạt; `npm test` hai lượt liên tiếp: 82/82 mỗi lượt trên `sportbooking_test`. Không đổi schema/dependency; `sportbooking_dev` chỉ kiểm tra schema đọc-only.
- Kiểm tra giao diện bằng trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-14 — Admin: sửa ghi và đồng bộ dữ liệu khách
- Hoàn tất ba giai đoạn yêu cầu: xử lý tiếng Việt cho lỗi admin và log stack chỉ trong development; khóa/mở khóa tài khoản cùng thu hồi phiên; hủy sự cố tạo đúng hai thông báo trong cùng transaction.
- Đồng bộ giờ hoạt động giữa API admin/khách và khung giờ sân: giữ slot đã giữ/đặt, bỏ khung AVAILABLE ngoài giờ, sinh khung thiếu; booking ngoài giờ trả 409. Null giờ ở dữ liệu cũ không làm slot biến mất.
- Giá mới đồng bộ qua tìm sân, chi tiết, lưới giờ và đơn mới; slot đã giữ/đặt không đổi. Không migration, đổi schema hoặc thêm dependency.
- Kiểm tra HTTP tập trung trên `sportbooking_test` đạt cho hủy/thông báo, khóa/mở khóa, giờ hoạt động, trạng thái sân, giá và booking; `node --check` đạt 127 file JS.
- `npm test` chạy hai lượt: mỗi lượt 77/79 (cùng một assertion export đòi filename có dấu ngoặc kép; response trả `filename=...`, cộng test cha báo lỗi). Frontend: 189/192; còn ba assertion về class mockup, `data-slot-view="week"` và icon `edit`.
- Không tái hiện được các lỗi 500 ban đầu trên DB dev nên chưa xác nhận được nguyên nhân SQL gốc; giao diện: **Chờ người dùng xác nhận**.

## 2026-11-14 — Admin GĐ4–5: Khung giờ, giá và xuất đơn
- GĐ4: API hỗ trợ lịch khung giờ tối đa 31 ngày, tổng hợp từng ngày trong tháng, xem trước giá và cập nhật một/hai mức giá chỉ cho khung `AVAILABLE`; giao diện ngày/tuần/tháng hiển thị trạng thái và số liệu theo phạm vi.
- GĐ5: bộ lọc áp dụng được dùng nhất quán cho danh sách và `GET /admin/bookings/export`; Excel tối đa 5.000 dòng, trạng thái tiếng Việt, thoát công thức, audit không chứa dữ liệu cá nhân.
- Dùng chung dialog hủy sự cố trên trang Đơn đặt sân; sửa lỗi khởi tạo do trang không có form tĩnh và nút xác nhận không liên kết với form xử lý submit.
- ExcelJS đã có trong backend, không thêm dependency; không migration/đổi schema. Đã thêm HTTP/frontend tests nhưng chưa chạy được do VS Code không có test controller và Windows shell sandbox không khả dụng; `npm audit` chưa chạy.
- Kiểm tra giao diện bằng trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-14 — Admin GĐ3: Cơ sở và sân
- API admin trả summary tổng số cơ sở, sân đang hoạt động/tạm khóa và tỷ lệ lấp đầy 7 ngày; trạng thái cơ sở/sân tiếp tục kiểm tra đơn hiệu lực, `expected_updated_at` và audit trong transaction.
- API khách hiển thị cả cơ sở/sân tạm khóa; slot bị khóa không chọn được, đơn mới trả `409 COURT_INACTIVE`. Danh sách, trang chủ và chi tiết sân phản ánh trạng thái.
- Trang quản trị sắp lại bảng/KPI, bỏ cột môn/đơn giá và nút xóa, giữ một nút Sửa; icon của trang dùng SVG nội tuyến.
- Đã thêm HTTP integration và frontend tests. Không chạy được test/`node --check`: PowerShell sandbox Windows không có backend; VS Code test discovery không có controller. Chẩn đoán editor không có lỗi; trình duyệt: **Chờ người dùng xác nhận**.
- Không migration hoặc đổi schema.

## 2026-11-14 — Admin GĐ2: Người dùng
- `GET /admin/users` trả summary tổng tài khoản, ACTIVE, ADMIN_LOCKED và người dùng mới trong tháng UTC+7; khóa tài khoản thu hồi phiên cùng transaction.
- `requireAuth` kiểm tra trạng thái mỗi request; tài khoản bị khóa nhận `401 ACCOUNT_LOCKED`, đăng nhập nhận `403` và thông báo thống nhất. Mở khóa cho phép đăng nhập phiên mới.
- Trang người dùng có bốn số liệu thật, khóa không thời hạn với lý do tùy chọn, đếm ký tự, xác nhận mở khóa; thay icon ligature/font bằng SVG dùng chung.
- Kiểm tra frontend tập trung 33/33 và backend HTTP tập trung 23/23 đạt; trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-14 — Admin GĐ1: Tổng quan sau demo
- Dashboard thêm series theo giờ/ngày, KPI doanh thu kỳ trước và số liệu sân; bảng đơn hiển thị SĐT, nhãn tiếng Việt, lọc và popup chi tiết.
- Thêm API `GET /admin/bookings/{id}`; hủy sự cố dùng dialog chung, cập nhật 2 thông báo khách trong transaction và banner số tiền hoàn.
- Bỏ mục “Cài đặt hệ thống” khỏi menu admin; giữ polling 5 giây. Không migration hoặc đổi schema.
- Backend `npm test` đạt 76/76 hai lượt; frontend tests đạt 181/181 và `node --check` đạt trên 125 file; trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-13 — Module 10, GĐ5–6: polling đơn và tổng kiểm
- Trang đơn đặt sân cập nhật bảng, số đếm tab và KPI tại chỗ mỗi 5 giây; giữ bộ lọc/trang/scroll, làm nổi đơn mới 5 giây và làm mới ngay sau thao tác admin.
- Trang tổng quan dùng lại phiên xác thực từ header chung, chỉ gọi `/auth/me` dự phòng khi header không có user.
- Thêm test polling và xác thực dashboard; toàn bộ 28 file frontend test đạt, backend `npm test` đạt 75/75 hai lượt với `APP_ENV=test`, `DB_NAME=sportbooking_test`.
- Quét 5 trang Admin: không dùng `innerHTML`, `localStorage`, icon font hay nội dung ngoài nghiệp vụ; các trang dùng admin shell và nằm trong allowlist. Migration 008 chỉ có một file.
- Kiểm tra giao diện bằng trình duyệt: **Chờ người dùng xác nhận**. Mockup nguồn người dùng/khung giờ rỗng; dashboard/cơ sở chưa chép nguyên nội dung mockup.
- Lệnh chạy migration trên dev từ thư mục gốc khi được phép: `node infra\database\migrate-bookings.js --database sportbooking_dev`.

## 2026-11-12 — Module 10B: Giao diện Quản trị
- Chép khung trang từ `docs/02-design/mockups/danh-sach-dat-san-admin.html`; giữ bố cục số liệu, tab, bộ lọc, bảng, hàng mẫu và phân trang. Thay header bằng header dùng chung, font nạp qua stylesheet dùng chung và biểu tượng bằng SVG đã đăng ký.
- Xóa dữ liệu mẫu cố định, nối lại dữ liệu hiện có qua API và template hàng; giữ 7 tab nghiệp vụ, phân trang và các trạng thái tải/lỗi/rỗng. Header ADMIN chỉ còn logo, thông tin quản trị viên và đăng xuất.
- Bổ sung thanh điều hướng trái theo ảnh đã duyệt với sáu mục; Tổng quan và Danh sách đặt sân liên kết tới các khối hiện có, bốn mục chưa triển khai hiển thị “Sắp có” và không có đích giả. Ở màn hình hẹp, thanh bên chuyển thành dải ngang có thể cuộn.
- Thêm bộ lọc nháp/đã áp dụng, tìm theo mã đặt sân, ngày chơi và cơ sở lấy từ API (phân trang, gom theo quận và sắp xếp tiếng Việt); thêm Tìm kiếm/Đặt lại, phục hồi và đồng bộ applied lên URL. Tab và số đếm dùng bộ lọc applied. Dashboard API không hỗ trợ các bộ lọc này nên các thẻ số liệu giữ phạm vi toàn hệ thống và trang ghi rõ điều đó.
- GET `/api/v1/admin/bookings` bổ sung hai tham số chỉ đọc `facility_id` và `date`, có validate 400, kết hợp được với status, tìm mã và phân trang; integration test HTTP kiểm tra lọc và quyền truy cập.
- Mockup không có popup; giữ nguyên popup hủy do sự cố hiện tại, gồm focus trap, Esc, xác thực lý do, hoàn 100% số đã trả và xử lý lỗi API.
- API admin chỉ trả trạng thái gốc, không có `display_status_code`; frontend dùng thời gian slot theo quy tắc UTC+7 half-open của backend để phân loại “Sắp tới”, “Đang trong trận” và booking CONFIRMED đã tới giờ kết thúc trong tab “Hoàn thành”. API danh sách cũng không trả cờ hết hạn lock của PENDING; nút có thể hiện với PENDING hết hạn, còn backend từ chối yêu cầu bằng `409 BOOKING_EXPIRED`.
- Giữ nguyên điều hướng trang chủ USER, ẩn chuông và thanh giữ chỗ trên trang admin.
- Test từng file frontend trước đó: 157/157 đạt; test Quản trị sau khi thêm thanh bên: 19/19 đạt; `node --check frontend/admin/admin-page.js`: đạt. `npm test` với `APP_ENV=test`, `DB_NAME=sportbooking_test`: 72/72 đạt hai lượt liên tiếp trước thay đổi thanh bên. Kiểm tra trình duyệt: **Chờ người dùng xác nhận** (trang yêu cầu phiên ADMIN).

## 2026-11-12 — Module 10A: API Admin và hủy sự cố
- Thêm API Admin liệt kê booking có lọc/truy vấn/phân trang, dashboard 4 chỉ số theo today/7d/30d và hủy sự cố.
- Bảo vệ mọi route Admin bằng `requireAuth` rồi `requireAdmin`; user thường nhận `403`.
- Hủy `CONFIRMED` kể cả đang diễn ra hoàn tiền 100%, nhả slot và gửi thông báo hủy/hoàn trong cùng transaction; hủy `PENDING` hoàn 0 và chỉ tạo thông báo hủy. Lệnh hủy user và test hiện có giữ nguyên.
- Thêm integration tests có tự dọn dữ liệu trên `sportbooking_test`. `npm test` với `APP_ENV=test`, `DB_NAME=sportbooking_test`: 71/71 đạt hai lượt liên tiếp; fail 0.
- Cụm 10B (giao diện) chưa triển khai.

## 2026-11-12 — Chỉnh giao diện thông báo và popup chuông
- Dùng chung kiểu hiển thị theo loại thông báo cho trang và popup, gồm màu tương phản, icon SVG, nhãn chữ và trạng thái chưa đọc.
- Sắp thẻ thông báo thành ba vùng; bỏ nút đọc riêng từng thẻ, cập nhật số chưa đọc ở chuông/tiêu đề/tab tại chỗ; hỗ trợ nút xem đơn, vé và chi tiết đơn hủy.
- Khử tên cơ sở/sân bị lặp trong tiêu đề và nội dung. Kiểm tra trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-12 — Phân bổ thông báo và thanh giữ chỗ dùng chung
- Gom việc tạo notification vào event module dùng connection transaction; phân bổ thanh toán thành công/hủy đơn/hoàn tiền theo BOOKING_HOLD và PAYMENT, không ghi thông báo cho hủy PENDING hay thanh toán thất bại. Hủy sự cố có helper chưa gắn API; không thêm migration/schema.
- Bộ lọc trang thông báo theo category; thông báo mới nhất dùng `created_at DESC, id DESC`.
- Dựng thanh giữ chỗ từ hàm render header dùng chung, hiện trên mọi trang đăng nhập có header trừ `/thanh-toan.html`, `/dang-nhap.html`, `/dang-ky.html`; đồng bộ qua event, pageshow, visibilitychange và polling 5 giây khi tab hiển thị.
- Tìm sân hiển thị điểm sao tối đa một chữ số và giờ mở cửa không có giây; 24 giờ ghi “Mở cửa 24/24”.
- Kiểm tra trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-11 — Module 8: Thông báo trong app
- Thêm migration 007 và API danh sách, unread-count, đánh dấu đọc/đọc tất cả; truy vấn giới hạn theo user, trả `Cache-Control: no-store`.
- Ghi thông báo thanh toán thành công, hết hạn giữ chỗ, hủy đơn có/không hoàn và hủy giữ chỗ trong transaction nghiệp vụ; tác vụ hết hạn chạy lặp không tạo trùng.
- Nối chuông dùng SVG cục bộ, huy hiệu `9+`, popup 5 thông báo và polling 5 giây khi tab hiển thị; thêm trang thông báo theo API, bộ lọc, trạng thái và phân trang.
- Migration đã áp dụng/xác minh trên `sportbooking_test`; frontend tests 111/111; `npm test` trên `sportbooking_test`: 59/59 hai lượt; `node --check`: đạt. Kiểm tra trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-12 — Sửa cập nhật thẻ sau khi hủy
- Sau POST hủy, lấy lại chi tiết đơn từ server, dựng lại và thay riêng thẻ bằng renderer lịch sử hiện có; tải summary mới cho ba số liệu và số đếm các tab.
- Bỏ lời nhắn khỏi nội dung thẻ; thông báo hủy hiển thị trong banner `role="status"` độc lập, có nút đóng và tự ẩn sau 6 giây. Thẻ đã hủy chỉ hiển thị chi tiết và số tiền hoàn nếu có.
- Kiểm tra trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-11 — Cập nhật giao diện lịch sử và hủy đơn
- Chẩn đoán slot: transaction đã giải phóng đủ trạng thái, API lịch lấy trạng thái từ `time_slots`; GET lịch chưa bỏ qua cache và frontend chưa đặt `cache: no-store`. Đã thêm bypass cache phía frontend; test HTTP create → thanh toán SUCCESS → hủy → GET slot AVAILABLE → đặt lại thành công.
- Chuyển 7 icon ligature trên thẻ đơn sang SVG nội tuyến; bổ sung nút Hủy nhanh dùng popup chung, chỉ hiện với đơn server cho phép hủy và tự xuống dòng trên màn hẹp.
- Popup hủy dùng `seconds_until_start`/`server_time` từ preview; đồng hồ lệch giờ máy theo server, tiến trình 3 mức, cập nhật preview qua mốc, khóa xác nhận khi trận bắt đầu. Nhãn tiền hoàn, hotline và thời lượng được điều chỉnh theo dữ liệu.
- Frontend tests: 99/99; `node --check`: đạt; `npm test` với `APP_ENV=test`, `DB_NAME=sportbooking_test`: 52/52 hai lượt. Kiểm tra bằng trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-11 — Lịch sử đặt sân: sửa bố cục thẻ, khóa ảnh và giới hạn địa chỉ; frontend 93/93, backend 52/52, node --check đạt. Trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-12 — SVG và nội dung QR vé
- Thay icon ligature bằng SVG nội tuyến; trang hoàn tất hiển thị QR vé duy nhất cho đơn `CONFIRMED`, cùng payload văn bản với trang vé điện tử.
- Điều chỉnh hàng nút trang hoàn tất và bỏ nút quay lại đầu trang vé; kiểm tra trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-11 — Module 6: Hủy và hoàn tiền
- Mở rộng hủy PENDING/CONFIRMED trong một transaction, lưu người/lý do hủy, giải phóng slot, xóa `match_preference`; hoàn 100%/50%/0% số đã trả theo giờ UTC+7, làm tròn phần 50% xuống.
- Thêm API `GET /api/v1/bookings/:id/refund-preview` chỉ cho chủ đơn và `Cache-Control: no-store`; giữ tác vụ COMPLETED idempotent mỗi phút.
- Bật popup xác nhận theo preview server ở lịch sử/chi tiết; sau hủy tải lại dữ liệu và hiển thị khoản hoàn.
- Thêm migration 006; đã áp dụng và xác minh chỉ trên `sportbooking_test`. Frontend tests: từng file đạt; `npm test` trên `sportbooking_test`: 52/52 hai lượt; `node --check`: đạt. Kiểm tra giao diện bằng trình duyệt: **Chờ người dùng xác nhận**.

## 2026-11-11 — Vé điện tử
- Thêm vé QR dữ liệu thật, điều hướng `buildTicketUrl` và trang hoàn tất không vẽ QR; kiểm tra trình duyệt: **Chờ người dùng xác nhận**.
# 2026-11-09 — Module 7: Tóm tắt và lọc lịch sử đặt sân

- Thêm API chỉ đọc `/api/v1/bookings/summary` với số liệu và tổng thanh toán ròng chỉ thuộc user hiện tại; danh sách hỗ trợ tìm kiếm và lọc môn.
- Bổ sung các trường chỉ đọc cho API danh sách/chi tiết và định dạng mã mới `SPB-YYYYMMDD-xxxxxx` theo UTC+7; không đổi mã đơn hiện tại hay luồng đặt/giữ chỗ/thanh toán.
- Nối số liệu, tabs, tìm kiếm, lọc môn và thông tin đặt/chi tiết vào frontend; thêm điều hướng quay lại an toàn.
- Frontend tests: 67/67; `npm test` với `APP_ENV=test`, `DB_NAME=sportbooking_test`: 43/43; `node --check`: đạt. Kiểm tra trình duyệt: Chờ người dùng xác nhận.

# 2026-11-09 - Shared booking stepper

- Extracted the three-step booking progress UI into a shared component used by booking, payment, and ticket pages; step 1 is reachable from payment only while its hold remains active.
- Added step-state tests; frontend tests: 26/26. Visual browser confirmation: waiting for user confirmation.

# 2026-11-09 - Payment page follows booking step 2

- Rebuilt `thanh-toan.html` from the payment/hold section of the approved booking mockup; removed the normal-flow result buttons and static sample amounts.
- Payment confirmation now sends `SUCCESS`; the failure link is available only with `?demo=1`. Local transfer QR encodes `SPORTBOOKING|<booking_code>|<amount_due>` and is explicitly not VietQR.
- Creating a hold now navigates directly to payment. The shared pending banner is hidden on booking and payment pages; empty/expired holds no longer show an active-hold timer.
- `node --check` changed frontend JavaScript passed; frontend tests: 13/13; `npm test` with `APP_ENV=test`, `DB_NAME=sportbooking_test`: 34/34.
- Browser smoke test: waiting for user confirmation.

# 2026-11-09 - Shared pending-hold banner and encoding guard

- Added a shared pending-hold banner with server-based countdown, continue-payment and cancel actions; hidden on the payment page.
- Extended `GET /api/v1/bookings/pending` with `id`, facility/court, date, time ranges and remaining seconds.
- Restored the pending-booking Vietnamese message and added a UTF-8/no-BOM source scan.
- `npm test` with `APP_ENV=test`, `DB_NAME=sportbooking_test`: 34/34 passed.

# 2026-11-09 - Existing pending booking handling

- Added pending booking details to the 409 response and an authenticated `GET /api/v1/bookings/pending` endpoint.
- Expired PENDING bookings are marked EXPIRED and their locked slots released in the same transaction that attempts the next booking.
- Added continue/cancel actions and a remaining-time display on the booking page; cancellation retries the requested booking.
- `npm test` with `APP_ENV=test`, `DB_NAME=sportbooking_test`: 33/33 passed.

# 2026-11-09 ? Payment and ticket UI

- Added payment and QR ticket pages based on the existing mockups, wired to the booking/payment APIs, and enabled the booking-page CTA.
- Ticket QR is generated locally from the booking code; no external QR service is used.
- JavaScript syntax checks and local QR SVG generation passed. Browser smoke testing was not run; backend 33/33 result is user-reported.

# 2026-11-09 — Thanh toán giả lập và vé QR (FR-07)

- Thêm migration 005 cho `payment_attempts` và `booking_tickets`, cùng kiểm tra trạng thái migration trong runner.
- Thêm API tạo payment attempt giả lập và đọc payment history/ticket; SUCCESS cập nhật payment, booking, slots và tạo vé trong một transaction; FAILURE giữ booking chờ thanh toán.
- Thêm test tích hợp cho SUCCESS, FAILURE/retry, hết hạn, quyền sở hữu, thanh toán lặp cạnh tranh, expiry job và quyền Admin đọc payments.
- Chưa đánh dấu hoàn tất: migration chưa áp dụng/xác minh được vì MariaDB localhost:3306 không hoạt động; `npm test` bị sandbox chặn tiến trình con (`spawn EPERM`). Syntax check đạt và test unit slot-generator chạy trực tiếp đạt 3/3. Không kết nối hay thay đổi `sportbooking_dev` hoặc `sportbooking_system`.

# 2026-11-08

## 2026-11-08 — Tự sinh khung giờ

- Tách logic sinh slot dùng chung cho seed và job nền; seed và server đọc SLOT_DAYS_AHEAD (mặc định 14, hợp lệ 1–60). Job chạy lúc khởi động và mỗi giờ ở development, chỉ chèn slot thiếu cho sân/cơ sở đang hoạt động; test mặc định tắt.
- Kiểm thử tích hợp trên sportbooking_test: slot còn thiếu, chạy lặp, bảo toàn LOCKED/BOOKED, bỏ sân tắt, 24:00 và qua tháng.
- `node --check` các JavaScript liên quan đạt; `npm test` với APP_ENV=test, DB_NAME=sportbooking_test đạt 26/26.
- Nạp dotenv rõ ràng tại entrypoint, log cấu hình và kết quả từng lượt; startup trên sportbooking_dev đã bù 914 slot tới 2026-11-23. Thêm test log thành công/lỗi; `npm test` đạt 27/27.

## Tài liệu
- Chốt business-flow, spec, plan-auth, plan-seed-data, roadmap.
- Cập nhật số liệu khảo sát thành cầu lông 10, bóng đá mini 8, pickleball 11 (tổng 29, 6 quận).
- Thêm cột facilities.map_url, courts.initial_rating, survey_price_min/max; ánh xạ cột Excel và danh sách lỗi dữ liệu cần chuẩn hóa.
- API xem sân yêu cầu đăng nhập; công thức hạn chu kỳ tìm đối; ghi chú MariaDB 10.4 (XAMPP); quy ước tài khoản DB sportbooking_app, DB_NAME dev/test.

## Backend
- Khởi tạo backend: package.json (express, mysql2, dotenv, bcrypt), .env.example, .gitignore.
- src/config/database.js: guard từ chối root, sportbooking_system, DB test không kết thúc bằng _test.
- Migration 001 tạo users và user_sessions (infra/database/migrations).
- user.repository.js, session.repository.js: truy vấn tham số hóa, token phiên chỉ lưu hash.
- password.helper.js (bcrypt), auth.service.js: đăng ký, đăng nhập, khóa 15 phút sau 5 lần sai (khóa admin tách riêng).
- infra/database/seed-admin.js: chạy lặp không ghi đè admin, dùng ADMIN_PASSWORD_HASH.

## Kiểm thử
- backend/tests/auth-step5.test.js: 7 test đạt (bcrypt, đăng ký, trùng email/SĐT, khóa 5 lần sai, seed admin).

## Hạ tầng
- Tạo sportbooking_dev, sportbooking_test, tài khoản sportbooking_app chỉ có quyền trên hai database này; chạy migration 001 vào sportbooking_test.

# 2026-11-08 — Kiểm thử tích hợp xác thực (bước 9)

- Bổ sung test tích hợp HTTP trên `sportbooking_test`, có guard bắt buộc `APP_ENV=test` và `DB_NAME=sportbooking_test`; kiểm thử đăng ký, đăng nhập, khóa sau 5 lần sai, cookie/phiên, hồ sơ, đổi mật khẩu và giới hạn quyền.
- **Xong:** `npm test` chạy với cấu hình test, 9/9 test đạt; dữ liệu test được dọn sau khi chạy.
- Sửa binding tham số cho các trường hồ sơ không được gửi để PATCH một phần hoạt động đúng với MySQL.

# 2026-11-08 — Frontend xác thực và hồ sơ (bước 10–11)

- Bổ sung ba trang HTML đăng nhập, đăng ký và hồ sơ; dùng CSS/JS chung, Be Vietnam Pro, design tokens, trạng thái loading/lỗi, hiển thị lỗi cạnh trường, responsive và `prefers-reduced-motion`.
- Kết nối đúng các route auth/profile hiện có bằng `fetch` cùng origin và cookie phiên; không lưu mật khẩu/token trong Web Storage. Thêm `express.static` để phục vụ `frontend/` trong cùng origin.
- **Xong bước 10:** kiểm tra cú pháp JavaScript; 8/8 test auth không cần DB đạt; Express mock phục vụ đủ ba trang và hai asset; browser xác nhận xử lý 401, layout viewport 390px và điều hướng hết phiên về login kèm `returnTo`.
- **Chờ người dùng xác nhận:** smoke test thủ công bước 11 với database/cấu hình chạy thực tế (đăng ký, admin, khóa sau 5 lần sai, hồ sơ, đổi mật khẩu, đăng xuất).
- `npm test` chạy 8 test đạt; test tích hợp dừng ở guard do môi trường hiện tại không đặt `APP_ENV=test` và `DB_NAME=sportbooking_test`, trước khi kết nối database.

# 2026-11-08 — Giao diện auth theo mockup đã deploy

- Tạo `frontend/dang-nhap.html` và `frontend/dang-ky.html` từ markup mockup; giữ class và Tailwind CDN, bỏ script đăng nhập/đăng ký cũ, dùng `/shared/app.js` và API `/api/v1/auth/*`.
- Đăng nhập chỉ nhận email; đăng ký nhúng Điều khoản sử dụng và Chính sách bảo mật, chỉ bật ô đồng ý sau khi mở và cuộn đến cuối cả hai văn bản.
- Dùng ảnh login có sẵn tại `frontend/assets/images/sportbooking-login-courts.jpg` (đã đối chiếu trùng nguồn mockup); đổi `GET /` sang `/dang-nhap.html` và đồng bộ URL trong spec.
- Kiểm tra redirect và tài nguyên static bằng HTTP; browser xác nhận form gửi đúng payload (API được mock), email type/placeholder, legal-read gate, và không tràn ngang ở viewport 390px.
- `node --test tests/auth-step5.test.js tests/auth-step6-8.test.js`: 8/8 đạt. `npm test`: 8 test đạt; test tích hợp dừng ở guard do môi trường hiện tại không đặt `APP_ENV=test` và `DB_NAME=sportbooking_test`, trước khi kết nối database.

# 2026-11-08 — Trang chủ user và tìm sân

- Tạo `frontend/trangchu-user.html` và `frontend/tim-san.html` từ markup mockup; giữ Tailwind CDN và bố cục, loại bỏ script/dữ liệu sân, giá, thông báo, kèo và số liệu giả.
- Nối trang chủ và tìm sân tới `GET /api/v1/facilities` qua `frontend/shared/facilities-api.js`, dùng đúng query/response fields, `credentials: 'same-origin'`, textContent, loading/error/retry/empty states và chuyển 401 tới login.
- Tìm sân hỗ trợ môn, quận, từ khóa và phân trang; ngày/khung giờ/tiện ích để disabled do API không hỗ trợ. Đăng nhập thành công chuyển tới `/trangchu-user.html`.
- Kiểm tra JS syntax và 14 test auth/facility seed đạt. Browser với API giả xác nhận render sân, query filter/pagination, redirect 401 và redirect login thành công.
- Máy chủ đang chạy tại `http://localhost:3000` phục vụ trang nhưng `GET /api/v1/facilities` trả 404; chưa xác nhận dữ liệu thật qua runtime này. Không sửa backend/API.

# 2026-11-08 — Module 3 frontend: Chi tiết sân và lưới khung giờ

- Tạo `frontend/chi-tiet-san.html` từ mockup chi tiết sân; bỏ JavaScript cũ và dữ liệu sân/đánh giá/bản đồ/giá giả. Ảnh mặc định là hình minh họa theo môn; ảnh, chính sách, tiện ích, bản đồ và giá lấy từ response API.
- Nối trang với `GET /api/v1/facilities/:id` và `GET /api/v1/courts/:id/time-slots?date=...`; giữ `id`, `date`, sân con và URL tìm kiếm trên query string. Thẻ sân trên trang chủ/tìm sân mở chi tiết đúng facility ID.
- Lưới hiển thị toàn bộ slot API trả về, dùng `is_selectable`/trạng thái server, nhãn giờ vàng, tổng giờ/giá tạm tính; chọn liền kề và CTA không gọi API ghi.
- **Xong:** `node --check` các JavaScript thay đổi; test lựa chọn slot liền kề/không liền kề/bỏ đầu-giữa-cuối đạt 4/4; `npm test` backend với `APP_ENV=test`, `DB_NAME=sportbooking_test` đạt 16/16.
- **Chờ người dùng xác nhận:** smoke test thực tế tại `http://localhost:3000/`; API facilities của runtime hiện tại trả 404. Không chạy migration/seed; không sửa backend, API, `sportbooking_system` hoặc mockup.

# 2026-11-08 — Module 4: API giữ chỗ và frontend xác nhận

- Thêm API tạo/đọc/hủy booking với transaction, khóa dòng user/slot, snapshot giá và job giải phóng booking hết hạn; thêm integration tests cho hold, xung đột, concurrency, hủy và expiry.
- Nối lựa chọn slot liền kề sang `/dat-san.html`; trang xác nhận hiển thị thông tin server, gọi API khi xác nhận, đồng bộ booking khi tải lại, đếm ngược và hỗ trợ hủy.
- Browser smoke test với API giả xác nhận hiển thị tổng tiền, tạo hold và đồng hồ `10:00`, hủy giữ chỗ, tải lại đơn còn hạn, chuyển login với 401 và thông báo 409.
- `npm test` chạy với `APP_ENV=test`, `DB_NAME=sportbooking_test`: 14/17 đạt; 3 integration test không thể kết nối do `sportbooking_app` bị từ chối quyền vào `sportbooking_test`. Chưa chạy GRANT vì môi trường hiện không có kết nối quản trị DB được cấu hình.
- **Chờ xác nhận:** cấp quyền DB test bằng tài khoản quản trị cục bộ rồi chạy lại `npm test` để xác nhận integration thật; không sử dụng `sportbooking_system` và không sửa mockups.
## 2026-11-13 — Module 10, GĐ0–2: nền tảng, tổng quan và người dùng
- Thêm migration 008 `admin_audit_logs` và runner idempotent; áp dụng/xác minh chỉ trên `sportbooking_test`. Hủy sự cố và khóa/mở khóa user ghi audit cùng transaction.
- GET admin bookings/dashboard/users hỗ trợ weak ETag, `If-None-Match`/304, `Cache-Control: no-cache`, `server_time`; dashboard có range UTC+7, KPIs, chart data, top sân và đơn gần nhất.
- Thêm trang tổng quan và người dùng, admin shell dùng chung, polling 5 giây có xử lý tab ẩn, abort và backoff; ADMIN đăng nhập vào dashboard.
- User API loại trường nhạy cảm; khóa thu hồi mọi phiên, không hủy booking, chống tự khóa và thao tác trùng đồng thời. HTTP tests kiểm tra khóa/đăng nhập/mở khóa/audit.
- Kiểm tra: admin HTTP integration 11/11; service 1/1; frontend admin/navigation 42/42; syntax và `git diff --check` đạt. Toàn bộ suite chưa chạy; kiểm tra bằng trình duyệt: **Chờ người dùng xác nhận**.
- GĐ5–6 chưa làm; dashboard/users/facilities/slots dùng layout theo design system, chưa chép nguyên markup mockup.

## 2026-11-13 — Module 10, GĐ3: quản lý cơ sở và sân
- Thêm API Admin danh sách/chi tiết/tạo/sửa cơ sở và sân; lọc, phân trang, weak ETag/304, kiểm tra đầu vào, `expected_updated_at`, tên sân duy nhất trong cơ sở và chặn ngừng hoạt động/đổi môn khi còn đơn hiệu lực.
- Mọi thay đổi cơ sở/sân ghi audit trong transaction; cập nhật dùng khóa theo thứ tự cơ sở rồi sân, `is_seed=false`, không xóa dữ liệu vật lý.
- Thêm trang `quan-tri-san.html` theo bộ khung Admin dùng chung, bộ lọc, form cơ sở, danh sách/form sân và xác nhận ngừng hoạt động; không hỗ trợ xóa hay xuất báo cáo.
- HTTP integration Admin GĐ0–3 đạt; kiểm tra trực quan bằng trình duyệt: **Chờ người dùng xác nhận**. GĐ4–6 còn lại.

## 2026-11-13 — Module 10, GĐ4: khung giờ và giá
- Thêm API Admin xem khung theo ngày, xem trước số khung trống, sinh khung tối đa 31 ngày bằng slot generator dùng chung, và cập nhật giá cho các khung `AVAILABLE` từ ngày Việt Nam hiện tại.
- Khung `LOCKED`/`BOOKED` và `booking_slots.price_at_booking` không bị đổi; sinh khung lặp lại chỉ báo số đã có. Mọi lần sinh/cập nhật giá ghi audit cùng transaction; GET khung hỗ trợ weak ETag/304.
- Thêm trang `quan-tri-khung-gio-gia.html` với chọn cơ sở/sân/ngày, trạng thái bằng chữ, xem trước giá và tạo khoảng ngày; polling qua admin shell.
- HTTP integration GĐ0–4 đạt; kiểm tra trình duyệt: **Chờ người dùng xác nhận**. GĐ5–6 còn lại.
# 2026-12-12 — Chuẩn hóa lịch tìm đối Module 11
- Thêm module thuần `backend/src/matchmaking/match-schedule.js` đọc `MATCH_MIN_LEAD_MINUTES` (180), `MATCH_CLOSE_BEFORE_MINUTES` (120), `MATCH_CYCLE_OVERRIDE_MINUTES`; thêm `GET /api/v1/match-config`.
- Thay hằng số 30 phút ở tạo booking/mở tìm đối bằng lead 180 phút; bỏ 30 phút khỏi logic và chuỗi giao diện liên quan ghép đối.
- Chu kỳ 1 dùng 40% searchable clamp 10 phút–72 giờ, quyết định nới lỏng dùng 5% clamp 10 phút–6 giờ, chu kỳ 2 kéo đến hard stop; không cho nới lỏng nếu còn dưới 10 phút.
- Giao diện đặt sân bỏ “Quét quanh bán kính 5km”, hiển thị lý do cấu hình từ API; không hard-code ngưỡng mới trong HTML/JS.
- Cập nhật business-flow/spec/backend README; test đơn vị lịch trình và matchmaking 18/18, frontend 269/269. Chưa chạy xác nhận trình duyệt/HTTP integration MySQL trong lượt này.
# 2026-12-12 — Tiếp tục hoàn thiện Module 11
- Migration 011 thêm `relaxed`, `cycle_ends_at`, `decision_ends_at`; migrate-bookings backfill và xác minh idempotent trên `sportbooking_test`.
- API phòng chờ loại chủ yêu cầu, kiểm tra tài khoản ACTIVE/profile/hardStop, trả `server_time`, `can_join`, `join_block_reason` và profile-match; thêm `/match-requests/mine`.
- Lưới giờ BOOKED trả `match_request` cho request SEARCHING, chủ đơn nhận `is_owner`; frontend grid thêm nhãn Xin ghép và điều hướng xác nhận.
- HTTP integration MySQL xác nhận thanh toán→request, hai B đồng thời chỉ một thành công, notification A/B, lưới giờ và lịch trận ghép B.
- Trang kết quả ghép có dữ liệu thật; lịch sử có tab Trận ghép; trang thành công có Tìm đối/Mời bạn bè theo cấu hình.
- Backend matchmaking unit 20/20, frontend 269/269, integration matchmaking-payment 1/1. Browser E2E chưa chạy; backend tổng còn 6 đỏ baseline ở slot generator/admin ngoài phạm vi Module 11.
# 2026-12-18 — Gỡ Tin tức thể thao và bổ sung quên mật khẩu

- Gỡ mục “Tin tức thể thao · Sắp có” khỏi header dùng chung, menu trang lịch sử/chi tiết, CSS disabled/Sắp có và các mockup còn liên kết; mockup trang tin tức độc lập đã được xóa. Giữ nguyên các mục menu còn lại và luồng đặt sân/giữ chỗ/thanh toán/vé QR/polling/phân quyền.
- Cập nhật roadmap hướng phát triển bằng nội dung “Tin tức thể thao (RSS), email thông báo, Admin tạo tài khoản chủ sân/nhân viên”.
- Thêm trang `/quen-mat-khau.html` và `/dat-lai-mat-khau.html`, API public forgot/reset, token reset 32 byte lưu sha256 trong migration 018, token cũ bị vô hiệu, transaction đổi mật khẩu/revoke session và chống dùng lại token.
- Thêm adapter Gmail fetch-only: OAuth access token có cache, multipart text/HTML, base64url, tiêu đề UTF-8 RFC 2047, Message-ID, chế độ demo bị chặn ở production trừ biến bật rõ ràng. Không SMTP/nodemailer/googleapis và không trả/log token.
- Migration 018 chạy lại nhiều lần đạt trên `sportbooking_test`; chưa áp dụng `sportbooking_dev`, Render hoặc TiDB và chưa tạo backup dev.
- Frontend: test mục 1 PASS, test mục 2 PASS, backend full suite PASS, test reset tập trung 8/8, `git diff --check` sạch. Chưa kiểm gửi thử Gmail, hộp Spam và giao diện manual; chưa đặt biến Gmail thật.
# 2026-12-18 — Sửa route quên mật khẩu và mở rộng lookup email

- Route `forgot-password` đã được di chuyển ra khỏi callback `/me`, route đặt lại mật khẩu cũng được đăng ký đúng cấp auth router.
- Lookup tài khoản reset chuẩn hóa `TRIM/LOWER` email ở DB; không còn allowlist/whitelist, điều kiện APP_ENV hoặc hard-code email trong luồng quên mật khẩu.
- Thêm log tạm phân nhánh no-user, invalid account status, rate limit, create-token error, send-mail success/error; không ghi token, secret hoặc link.
- Kiểm thử API local với một tài khoản USER khác đã ACTIVE: phản hồi chung đạt; log đi nhánh `mail-send-success`, xác nhận không giới hạn người nhận trong code.
- Frontend suite PASS; backend suite PASS; test reset tập trung PASS; `git diff --check` cần xác nhận cuối. Chưa kiểm Gmail Inbox/Spam trực tiếp.
# 2026-12-18 — Xác minh email đăng ký

- Thêm state `PENDING_VERIFICATION` cho tài khoản mới; login chặn tài khoản chưa xác minh bằng thông báo riêng.
- Thêm xác minh email bằng token ngẫu nhiên 32 byte, lưu sha256, hết hạn 30 phút, dùng một lần; xác minh thành công chuyển tài khoản sang `ACTIVE` trong transaction.
- Thêm gửi lại xác minh với rate limit email/IP và thông báo chung; quên mật khẩu không gửi mail cho tài khoản chưa xác minh.
- Kiểm tra tên miền sai chính tả phổ biến ở backend/frontend; validator MX dùng DNS fail-open khi lỗi mạng/time-out.
- Migration 019 thêm trạng thái pending và bảng `email_verification_tokens`; đã áp dụng/xác minh lặp lại trên `sportbooking_test` và `sportbooking_dev`.
- Test tập trung xác minh email 9/9 PASS; frontend 398/398 PASS; backend 245/245 PASS; `git diff --check` sạch.
- Chưa gửi thử Gmail thật và chưa xác nhận Inbox/Spam, Render hoặc TiDB.
# 2026-12-18 — Tách trạng thái token và lỗi mật khẩu khi đặt lại mật khẩu

- Tách thông báo token sai/sai định dạng, token đã hết hạn và token đã được sử dụng khỏi thông báo lỗi mật khẩu; mật khẩu dưới 8 ký tự, nhập lại không khớp và quá 72 byte UTF-8 có thông báo riêng.
- Repository đặt lại mật khẩu trả trạng thái `INVALID/USED/EXPIRED/VALID`, kiểm tra tài khoản ACTIVE, hạn dùng 30 phút và vô hiệu token cũ khi tạo token mới trong transaction.
- `APP_BASE_URL` được kiểm tra là URL HTTP(S) hợp lệ trước khi dựng link reset; raw token chỉ nằm trong query được encode, không ghi vào text log, không đưa link hoặc secret vào log.
- Thêm test unit/integration cho token cũ/mới, token hết hạn/đã dùng, độ dài và khớp mật khẩu, hash SHA-256 và cấu hình base URL. Password reset focused: 14/14; frontend: 398/398; backend tổng: 248/248; `git diff --check` sạch.
- Chưa kiểm thử Gmail Inbox/Spam hoặc giao diện reset trên trình duyệt thật; không commit/push.

# 2026-12-18 — Cập nhật thông báo form quên mật khẩu

- Form quên mật khẩu hiển thị chữ đỏ ngay dưới ô email khi sai định dạng hoặc tên miền sai chính tả; thống nhất gợi ý dùng lại danh sách typo của đăng ký, bổ sung `gil.com -> gmail.com`.
- Backend trả `400` với mã `INVALID_EMAIL` cho email không hợp lệ và không lookup tài khoản hoặc gửi mail.
- Email hợp lệ dùng phản hồi chung `200` mới: “Nếu email này đã đăng ký trên hệ thống, ...”; email đã đăng ký nhưng chưa ACTIVE không nhận mail.
- Test bổ sung email sai định dạng, tên miền typo và email hợp lệ chưa đăng ký cùng phản hồi với tài khoản đã ACTIVE.
- Test toàn bộ: password reset focused 16/16, frontend 398/398, backend tổng 250/250; `git diff --check` sạch. Không commit/push.
# 2026-12-19 — Bỏ xác minh email khi đăng ký

- Tài khoản mới tạo trực tiếp `ACTIVE`; đăng ký không tạo token hoặc gửi mail xác minh; frontend chuyển thẳng đến trang đăng nhập.
- Xóa route resend/verify/change-pending-email, service/repository xác minh và trang frontend `xac-minh-email.html`; không xóa bảng/cột token xác minh cũ.
- Bỏ chặn đăng nhập và reset mail cho tài khoản `PENDING_VERIFICATION`; tài khoản PENDING cũ hoạt động bình thường.
- Quên mật khẩu tiếp tục dùng Gmail fetch-only và dùng `APP_BASE_URL` duy nhất cho link đặt lại. Nếu biến rỗng/không hợp lệ, log cấu hình rõ ràng và không tạo link hỏng. Lỗi gửi mail được log, phản hồi người dùng vẫn trung tính.
- Câu SQL chuyển PENDING sang ACTIVE được cung cấp cho thao tác thủ công TiDB; không tự chạy.
