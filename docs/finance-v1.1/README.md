# QUÁN VUÔNG Finance V1.1 — bản thử cục bộ

Nền ed4493f. Chưa triển khai lên máy chủ. Chưa nghiệm thu đầu cuối. Không tác động dữ liệu thật.

1. Đã đối chiếu API, kho, sổ cũ, Apps Script và kênh gửi. Giữ nguồn Google Sheets.
2. PASS cục bộ cho sổ theo cơ sở, quyền, quỹ và ghi lịch sử. approved.json chứa cấu hình khởi tạo đã duyệt, ngày Việt Nam từ 00 giờ đến trước 00 giờ hôm sau và sáu danh mục. Chưa ghi vào cơ sở thật.
3. PASS mô phỏng thu chi, công nợ, đối soát và quyết toán. Với doanh thu 10 triệu, bếp 5,5 triệu, điểm bán 4,5 triệu, sau chi 2 triệu còn 2,5 triệu. Bếp xác nhận 3 triệu thì còn phải chuyển 2,5 triệu.
4. PASS kiểm tra điều kiện 60 cảnh báo và 18 nhắc trong matrix.csv. Đã thử chạy đồng thời và chống gửi trùng. Kết quả gửi không rõ cần đối soát trước khi gửi lại.
5. PASS giao diện Chromium, Telegram và cầu nối Apps Script mô phỏng. BLOCKED kiểm chứng Google, Telegram, hóa đơn, Zalo thật. Ngân hàng và nhận dạng ảnh, giọng nói còn cần nhà cung cấp. Một số quy tắc chỉ có dữ liệu mẫu, cần nối nguồn sự kiện như hoàn tiền, xuất kho, đồng bộ. Cần kiểm tra quyền và người nhận từng kênh, kể cả tăng cấp.
6. npm test và QV_FINANCE11=true node scripts/test-finance-browser.mjs cùng trả mã 0. Nhật ký có 131 dòng PASS gồm các kiểm tra hồi quy. Bốn lượt xác minh trực tiếp bị bỏ qua.

## Chuyển đổi và kiểm thử tiếp

Bản Code.gs tham chiếu bổ sung f11_read và f11_append, ghi sự kiện finance11 vào QV_AUDIT với khóa và kiểm tra phiên bản. Có thêm cơ sở và ngày tài chính trên đơn. Không xóa bảng. Khi có chính sách, đường ghi tài chính cũ bị chặn. Cần đo thời gian đọc toàn nhật ký và hạn mức Apps Script.

Trên bản sao riêng, sao lưu trước khi đồng bộ Code.gs và API, đối chiếu đơn cũ thiếu cơ sở, số dư và nghĩa vụ. Thiết lập QV_FINANCE11_OWNER, QV_FINANCE11, quyền quỹ, cơ sở, ngày hiệu lực tỷ lệ 55/45. Kiểm tra lịch gọi kỹ thuật 5 phút và điều kiện gửi riêng QV_FINANCE11_ZALO trong môi trường thử. Cần chốt ngưỡng, lịch nhắc, người phụ trách, người duyệt, phân cấp, cách làm tròn khi lẻ đồng và xử lý vượt hạn mức khi chốt ngày. Kiểm thử lại từng nguồn đến nơi nhận trước khi xin phép đưa lên hệ thống thật.

## Quay lui

Dừng job và ghi mới, lưu bản sao sổ và giao dịch phát sinh. Tắt cờ, đưa API và Apps Script về cùng phiên bản trước. Đối chiếu bản sao, chuyển tiếp mọi phát sinh đã xác nhận và kiểm tra số dư trước khi mở ghi. Không ghi đè sổ thật. Chưa diễn tập quay lui trên hệ thống thật.

## Tệp thay đổi
- api/orders.js
- api/stock-report.js
- backend-reference/apps-script/Code.gs
- docs/finance-v1.1/README.md
- docs/finance-v1.1/approved.json
- docs/finance-v1.1/matrix.csv
- scripts/run-tests.mjs
- scripts/test-f11-integration.mjs
- scripts/test-f11-jobs.mjs
- scripts/test-f11-rules.mjs
- scripts/test-f11.mjs
- scripts/test-finance-browser.mjs
- scripts/test-google-bridge.mjs
- server/f11/alerts.js
- server/f11/bank.js
- server/f11/catalog.js
- server/f11/intake.js
- server/f11/ledger.js
- server/f11/rules.js
- server/f11/service.js
- server/f11/telegram.js
- server/f11/ui.js
- server/f11/worker.js
- server/finance-ui.js
- server/maintenance.js
- server/telegram-owner.js
- vercel.json
