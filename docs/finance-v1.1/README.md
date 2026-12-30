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

## 16. Ảnh chứng từ

Bản phát hành tách từ a727107 để giữ nguyên quyết định đang chờ ở mục 15. Hóa đơn HD giữ V1.16. Chỉ xuất ảnh từ giao dịch mới đã xác nhận. Không nhập lại dữ liệu cũ. PT, PC và thanh toán dùng lịch Việt Nam đã duyệt khi cơ sở chưa có chính sách quyết toán. Không tự đặt tỷ lệ hay tạo quỹ.

Sự kiện tài chính ghi slipVersion cùng bút toán. Kho truy xuất đúng mã thao tác đã cam kết qua audit_list rồi ghi slipSource. Số thứ tự lấy theo ngày Việt Nam, loại và thứ tự trong nhật ký chung. Nếu ảnh không lưu được, lịch tài chính lấy lại tối đa bốn phiếu chờ mỗi lượt. Khi đã có slipClaim mà chưa thấy slipResult, kiểm tra thủ công trước khi gửi lại. Không tự gửi lại phản hồi không rõ. Chỉ gửi lại từ ảnh đã lưu qua Chứng từ dành cho chủ quán.

Drive dùng khóa phân loại hiện có. PT, PC theo income, expense. NK, SX, KK, XK, HH, CK theo inbound. Các ảnh còn lại dùng thư mục chung order. Nhận biết loại phiếu thật theo nhãn QV · tên · mã. Giữ nguyên ảnh gốc. Không lưu ảnh nháp. Không dùng mã QR cho phiếu đã thu, chi.

Telegram riêng chủ quán là mặc định. QV_SLIP_GROUP_TYPES và QV_SLIP_ZALO_TYPES là danh sách mã phiếu được duyệt phân tách bằng dấu phẩy. Zalo yêu cầu cả QV_FINANCE11_ZALO và QV_ZALO_ENABLED. Không thay đổi đích cũ. DC, HDH, XK, HH và CK chỉ có bố cục dự phòng khi chưa có sự kiện độc lập. Không suy ra nghiệp vụ từ biến động tồn. NB ở bản này chỉ áp dụng Chuyển quỹ đã có.

Khôi phục ứng dụng về a727107 nếu cần. Giữ nguyên QV_AUDIT và Drive, đối chiếu phiếu chờ trước khi kích hoạt lại. Không phát lại bút toán. Kiểm tra bằng npm test và QV_FINANCE11=true node scripts/test-finance-browser.mjs.

## 17. Số liệu quản trị trên chứng từ

Phần summary17 đi cùng sự kiện gốc, dùng đúng phiên bản sổ tại thời điểm phê duyệt. Chỉ tính quỹ của cơ sở đang ghi sổ. Thu chi ngày dùng cùng tiêu chí dòng tiền với report, bỏ chuyển quỹ và đảo chuyển quỹ. Số dư này là số sổ, không truy vấn ngân hàng. Không tính lại khi gửi lại. Ảnh ghi đồng, chú thích dùng tiền V1.1. Phiếu cũ giữ nguyên.

Khoản thanh toán có liên kết công nợ lấy số tiền và dư nợ từ nghĩa vụ đã ghi. Nhóm theo mã khách hoặc mã nhà cung cấp trong cùng cơ sở, không suy đoán theo tên. Khi còn khoản chưa định danh có thể thuộc cùng đối tác, tổng ghi chưa xác định. Phiếu thu chi trực tiếp không tự sinh công nợ. Mã và tên nhà cung cấp là hai trường tùy chọn cuối của lệnh tạo khoản phải trả.

Chỉ gửi ảnh quản trị vào Telegram riêng chủ quán. Website giữ quyền xem chứng từ hiện có. Nhóm có cấu hình PT hoặc PC chỉ nhận bản thanh toán rút gọn. Không chuyển số dư và tổng công nợ ra ngoài. Mẫu NB dùng cho giao dịch chuyển quỹ hiện có. Việc mở luồng THU sang CHI mới vẫn tách riêng.

Kiểm thử bằng node scripts/test-summary17.mjs và node scripts/test-slip-jobs.mjs cùng npm test. Khôi phục ứng dụng về 7fde1e4 nếu cần, giữ nguyên dữ liệu lịch sử và đối chiếu các phiếu chờ trước khi gửi lại.

## 18. Tự động gửi ảnh sau khi ghi sổ

Áp dụng cho sự kiện mới có dispatchVersion 18. Không gửi bù phiếu lịch sử. PT và PC gửi bản quản trị riêng cho chủ quán. Nhóm Telegram và nhóm Zalo đã ghép chỉ nhận bản thanh toán rút gọn, không nhận số dư, tổng thu chi hay tổng công nợ. Đầu kỳ, chuyển quỹ và điều chỉnh chỉ hiện loại, mã, cơ sở, thời điểm, trạng thái trong nhóm. Không thay đổi quyền nghiệp vụ, đích đã ghép, lịch báo cáo hay luồng chuyển nội bộ mục 15.

Một slipClaim cho mỗi phiếu. Gửi đồng thời theo từng đích, thử lại một lần riêng đích bị từ chối rõ ràng. Mất kết nối, hết thời gian hay phản hồi không rõ thì báo riêng chủ quán, không tự gửi lại. slipResult lưu states, attempts và kết quả báo chủ. Khi lịch tài chính gặp claim quá 5 phút thiếu kết quả, ghi slipUncertain và cảnh báo một lần. Không tự gửi lại ảnh đã nhận hay ghi lại bút toán.

Kiểm thử bằng node scripts/test-slip18.mjs và npm test. Nếu cần khôi phục mã về f0ca036, giữ nguyên nhật ký, đối chiếu từng đích còn chờ và không phát lại giao dịch.

## 19. Nạp tiền vào quỹ chi

Chỉ chủ quán trong chat riêng. Vào /napquy hoặc /quytien, chọn cơ sở và Nạp tiền. Chọn Chủ quán bổ sung quỹ hoặc Chuyển THU → CHI. Bot nhận số tiền | mã chuyển khoản | nội dung tùy chọn bằng trả lời trực tiếp. Nhập đồng, k hoặc tr với dấu phẩy thập phân. Chỉ ghi khoản đã chuyển thủ công. Không tự tạo tài khoản hoặc tự gửi tiền ngân hàng.

Quỹ ngân hàng xác định theo role THU, CHI hoặc từ độc lập THU, CHI trong tên. Loại bỏ cụm Chi nhánh. Tên thiếu hoặc mơ hồ không dùng được. Cần hai quỹ ngân hàng khác nhau cùng cơ sở khi chuyển. Chưa có THU thì không dùng vốn cá nhân thay thế. Chỉ mở quỹ mới với số dư đúng mốc trước giao dịch.

Nháp, cảnh báo và hủy nháp không mang trường from/to. Khi xác nhận, kiểm tra lại người lập, số dư, hạn 10 phút, ngày, mã ngân hàng và phiên bản sổ. Vượt quỹ THU cần xác nhận lần hai. Một dòng transfer cập nhật cả hai bên. Vốn chủ dùng capital, tăng dòng tiền vào, không tính thu nhập hoặc lợi nhuận. Phiếu PT và NB theo quy tắc 17–18. Mục 15 về đối soát riêng, phân quyền mở rộng và OCR chuyển khoản vẫn theo dõi độc lập.

Kiểm tra node scripts/test-topup.mjs và npm test. Nếu cần tạm dừng, không xóa nhật ký, kiểm tra lại các phiếu đã ghi trước khi khôi phục ứng dụng về b0f890f. Bản cũ vẫn cộng from/to nhưng không tạo phiếu cho capital nên phải rà soát phiếu chờ.
