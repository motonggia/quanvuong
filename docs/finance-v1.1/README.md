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

## Trợ lý DeepSeek trên Telegram

Chủ quán mở /soquy, chọn cơ sở, chọn Nhập nhanh / Hỏi AI. Chỉ tin nhắn bắt đầu bằng AI và khoảng trắng mới gửi phần văn bản tiếp theo đến DeepSeek. Không đưa thông tin cá nhân vào yêu cầu. Đơn hàng và phiếu nhập/xuất là bản xem trước trong chat. Không có nút ghi sổ cho các bản này. Báo cáo chênh lệch sử dụng số liệu từ API nội bộ. Chênh lệch giữa tiền thu hôm nay và doanh thu hôm nay có thể do thu nợ khác kỳ.

Chi phí AI hiển thị theo ngày và tháng giờ Việt Nam, tổng hợp toàn hệ thống. Cấu hình QV_AI_INPUT_VND_PER_M và QV_AI_OUTPUT_VND_PER_M theo đồng trên một triệu token, QV_AI_MONTHLY_VND theo đồng mỗi tháng. Đây là dự toán theo đơn giá cấu hình, chưa tính chiết khấu cache. Khi có hạn mức, hệ thống dự phòng 6000 token đầu vào và 512 đầu ra trước mỗi yêu cầu. Thiếu số liệu phản hồi thì giữ phần dự phòng. Thiếu đơn giá khi đã đặt hạn mức thì ngừng gọi. Chưa đặt hạn mức thì chi phí không bị giới hạn. Nhật ký chỉ lưu thông tin sử dụng, không lưu câu lệnh trong sự kiện đo token. Các phép thử trực tiếp trên Preview nằm ngoài bộ đếm của bot.

## 15. Chuyển tiền nội bộ V1

Chỉ ghi nhận khoản đã chuyển thủ công ngoài ngân hàng. Chưa cấu hình cặp THU → CHI thì không thể lập phiếu. Cấu hình theo cơ sở trong Tài chính V1.1, yêu cầu hai quỹ ngân hàng khác nhau. Chủ quán có đủ quyền. Mỗi thành viên tg:ID hoặc web:tên được cấp riêng create, confirm, edit, cancel, history, reconcile. Web còn yêu cầu quyền truy cập cơ sở. Thông báo mặc định owner qua Telegram. Các đích khác gồm tg:ID có history và stock-group qua Zalo khi đã bật các cờ Zalo tài chính.

Cả website và Telegram riêng dùng finance11. /chuyen mở danh sách, nhận số tiền theo đồng, k hoặc tr, nội dung và mã ngân hàng tùy chọn. OCR cục bộ đọc số tiền khi trả lời yêu cầu ảnh hoặc gửi ảnh có chú thích /chuyen. Giữ file_id Telegram và SHA-256 trong nhật ký, không sao chép ảnh sang Drive. Mốc nhập dùng giờ tin nhắn hoặc giờ lập phiếu web khi thiếu thời điểm ngân hàng. Ảnh không xác minh được bên chuyển hoặc tính xác thực của giao dịch.

QV_AUDIT giữ các sự kiện internal. Chỉ posted mang biến động từ hai quỹ trong cùng một dòng. Sửa ghi phần chênh lệch, hủy ghi phần bù, đối soát không phát sinh dòng tiền. Bản nháp hết hiệu lực sau 10 phút hoặc khi thay đổi cấu hình, số dư hoặc ngày. Khi vượt số dư hoặc trùng số tiền trong ngày cần xác nhận lần hai bởi cùng người. Kiểm tra trùng tuyệt đối dựa trên mã ngân hàng hoặc ảnh giống từng byte. Theo dõi 02.03, 02.08 và TB.07 theo cấu hình sẵn có. Thông báo dùng claim/delivery của worker hiện tại.

Chưa kích hoạt trên sổ thật. Luồng Chuyển quỹ cũ vẫn dùng quy tắc cũ. Trước khi vận hành phải chốt cách ngăn đi vòng qua luồng cũ cho cặp đã chọn và việc bắt buộc mã ngân hàng. Hồi quy bằng npm test và QV_FINANCE11=true node scripts/test-internal-browser.mjs cùng scripts/test-finance-browser.mjs trên sổ cách ly. Trước khi có bút toán thật có thể quay về a727107. Sau khi có bút toán phải giữ bộ đọc posted và vô hiệu hóa ghi mới khi khôi phục. Không xóa nhật ký hoặc sửa trực tiếp số dư.
