# POS V1 · Bước 01

Đối chiếu nhánh phát hành 848fc6b với đặc tả POS V1 và AGENTS.md. Chưa tìm thấy QUAN_VUONG_V1_CODEX.md trong kho hoặc đính kèm. Giữ nguyên luồng cũ cho tới khi chốt các điểm giao nhau.

| STT | Hiện có | Cần kiểm chứng hoặc bổ sung |
|---|---|---|
| 01 | api/orders.js có menu công khai, catalog và history theo phiên | Menu thiếu SKU, bước bán, đơn vị. History quản trị bao gồm mọi cơ sở. Không dùng quyền quản trị làm quyền nhân viên. |
| 02 | server/schema.sql có admin và customer. server/db.js quản lý phiên | Quyền nhân viên gắn điểm bán và quầy, QR bàn giới hạn phạm vi, bảo vệ đơn khách vãng lai. |
| 03 | placeGoogle và Apps Script place chống trùng, ghi giá và xuất kho khi tạo đơn | Tách tạo đơn và chuyển chế biến POS. Đơn tự đặt phải đủ tiền. Lưu snapshot giá, định lượng. Kiểm tra tranh chấp, hủy, hao hụt và hoàn kho. |
| 04 | server/invoice-number.js và google-data.js dùng QV DDMMYY NNN | Chốt mã CC và mã đơn POS DDMMYY-CC-NNNN riêng. Giữ khóa UUID, mã hóa đơn, nội dung thanh toán cũ. |
| 05 | server/mona-income.js đối chiếu giao dịch, mã hóa đơn, quỹ, cơ sở, số tiền và ghi tài chính. server/f11/ledger.js phân bổ theo cấu hình | Chưa chứng minh webhook ACB thật, tài khoản từng điểm, tiền thiếu hoặc dư, lặp và thanh toán hai kênh đồng thời. Kiểm tra chia 55/45 sau giảm giá trước phí. |
| 06 | Có ảnh và PDF hóa đơn, thông báo có nhật ký | Chưa thấy hàng đợi in bếp, ghép màn hình, âm thanh. Cần thử trên thiết bị thật trước khi lập trình hoàn chỉnh. Không tự in lại khi chưa biết kết quả. |
| 07 | Vercel chạy npm test, có Chromium và kiểm thử giả lập sổ | Thử giao diện trước. Kiểm tra mất mạng và truy vấn lại trạng thái. Không dùng dữ liệu minh họa trên sổ thật. Chưa nghiệm thu thiết bị, POS hoặc API Food App. |

Bước 02 chỉ thử bố cục trong môi trường tách biệt. Không công khai trang, không gọi API tạo đơn cũ. Đối chiếu hai trạng thái thanh toán và giao món độc lập. Chỉ cho giao dịch thật sau khi có API phân quyền và nghiệm thu.
