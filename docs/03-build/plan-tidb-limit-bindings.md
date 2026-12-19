# Kế hoạch sửa lỗi LIMIT/OFFSET trên TiDB

## Mục tiêu
- Ngăn lỗi `ER_WRONG_ARGUMENTS` khi TiDB nhận `LIMIT`/`OFFSET` dưới dạng bind parameter.
- Giữ nguyên nghiệp vụ matchmaking và kết quả phân trang hợp lệ.
- Xác minh đường gọi của API lấy khung giờ và rà các mẫu tương tự trong `backend/src`.

## Phạm vi dự kiến
1. Trong `backend/src/matchmaking/matchmaking.repository.js`, thêm `toSafeInt` theo hợp đồng đã yêu cầu; chuẩn hóa limit với giá trị tối thiểu 1, mặc định rõ ràng và giới hạn tối đa hợp lý, offset tối thiểu 0.
2. Sửa đủ 7 truy vấn dùng bind `LIMIT`/`OFFSET`: history của trận ghép, history request đã tạo, danh sách request tìm đối, ba truy vấn ID hết hạn và danh sách sự kiện admin. Chỉ nhúng số nguyên đã chuẩn hóa vào SQL; giữ nguyên các bind parameter còn lại và đối chiếu số dấu `?` với số giá trị.
3. Truy vết và kiểm thử `GET /courts/:id/time-slots`: route → `facilitiesService.getCourtTimeSlots` → `withDueTransitionsForCourtDate` → `advanceDueRequestsInTransaction` → `getDueRequestIdsForCourtDate`. Ba truy vấn ID hết hạn được xử lý trong bước 2; nếu xác minh còn đường LIMIT gây lỗi thì sửa đúng điểm đó.
4. Rà `backend/src` cho LIMIT/OFFSET dùng bind/named variable và các giá trị `undefined`, boolean hoặc Date trong tham số `execute`; chỉ sửa lỗi xác định chắc chắn, ghi lại phát hiện và không refactor ngoài phạm vi.
5. Thêm/cập nhật test đơn vị trong `backend/tests/matchmaking.repository.test.js` để kiểm tra chuẩn hóa đầu vào chuỗi, số thực, âm, `NaN`, `undefined`; xác nhận SQL chứa số nguyên an toàn, không bind limit/offset, và các bind còn lại khớp placeholder.
6. Sau khi kiểm thử, cập nhật `docs/04-product/roadmap.md` và `docs/04-product/changelog.md` trong phạm vi sửa lỗi.

## Kiểm chứng dự kiến
- Chạy test backend đầy đủ bằng `npm test` trong `backend`.
- Chạy test frontend đầy đủ bằng `npm run test:frontend` trong `backend`.
- Không chạy migration, không in biến môi trường/bí mật; không commit hoặc push.

## Bất biến
- Không đổi cửa sổ tìm đối, hạn request, quy tắc ghép hay trạng thái booking.
- Không sửa repository khác đã dùng literal số nguyên an toàn, trừ khi rà soát chứng minh có lỗi chắc chắn liên quan.

## Kết quả triển khai
- Đã sửa đủ 7 truy vấn; các giá trị phân trang và batch được chuẩn hóa trước khi ghép vào SQL.
- Đã thêm test mock cho chuỗi, số thực, số âm, `NaN`, `undefined`, giới hạn trên và số lượng bind placeholder.
- Truy nguyên API time-slots đến `getDueRequestIdsForCourtDate`; không phát hiện thêm lỗi chắc chắn về kiểu tham số trong `backend/src`.
- Backend `npm test`: 255/255 đạt; frontend `npm run test:frontend`: 400/400 đạt.
- Chưa xác minh trực tiếp trên Render/TiDB; không chạy migration, commit hoặc push.
