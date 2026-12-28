# QUÁN VUÔNG — thông báo Zalo (GitHub + Vercel)

## Phạm vi
Vercel Functions thực hiện gửi thông báo trực tiếp tới Zalo Bot API. Không yêu cầu VPS, GitHub Actions polling, webhook hoặc tài khoản Zalo cá nhân. Không thay đổi cấu hình BOT cũ hoặc dừng VPS. Mọi thao tác nghiệp vụ và xác nhận nhập kho vẫn thuộc Telegram đã cấp quyền chủ quán. Chỉ sau khi đơn hàng/phiếu nhập đã ghi thành công mới gửi thông báo.

- Đơn mới: ảnh hóa đơn V1.16 A5 kèm tiêu đề và số tiền; không cần link công khai.
- Báo cáo tồn kho: cùng dữ liệu đã duyệt, khung 06:00, 14:00, 22:00 theo giờ Việt Nam; Zalo chỉ đọc, nút nhập kho ở Telegram.
- Sau xác nhận nhập kho trên Telegram: mã phiếu, lượng nhập và số tồn sau nhập chuyển tới nhóm báo cáo.
- Mọi tin Zalo chỉ gửi đến ID nhóm cấu hình; không gửi trực tiếp cho khách. Cơ chế đặt chỗ riêng theo đích gửi, tránh gửi lặp khi hệ thống thử lại. Lỗi giới hạn tốc độ có thể thử lại; lỗi không rõ kết quả không tự gửi lại. Phiếu nhập được phép thử lại tối đa 7 ngày, không nhập lại hàng. Một lỗi Zalo không được làm thay đổi đơn hay phiếu nhập đã ghi.

## Cấu hình bảo mật — Vercel Production
Lưu riêng ở Project Settings > Environment Variables. Không ghi giá trị vào mã nguồn.
- ZALO_BOT_TOKEN: Secret, token Zalo Bot Platform.
- ZALO_REPORT_CHAT_ID: ID nhóm báo cáo đã được bot tham gia, dạng zgr-...; không phải đường dẫn mời nhóm. Xác minh ID đúng nhóm trước khi bật.
- QV_ZALO_ENABLED: true, chỉ bật sau khi có token, ID đúng nhóm và cầu nối Apps Script được cập nhật.
- QV_ZALO_TEST_COMMIT: SHA bản triển khai kiểm thử; chỉ bản production khớp SHA mới gửi tin và ảnh mẫu được đánh dấu KIỂM THỬ, không tạo đơn, không nhập kho hoặc yêu cầu thanh toán. Gỡ giá trị test sau khi xác nhận; các phiên bản khác không tự gửi mẫu.

## Kiểm thử
`npm test` kiểm thử môi trường giả lập: quyền chủ quán, dữ liệu chính xác, MIME/multipart ảnh, hạn 2000 ký tự, lỗi mạng, trạng thái retry, chống lặp nhận kho và báo cáo, giữ nguyên kiểm thử QR/hóa đơn. Production kiểm tra thêm kết nối API bot và phiên bản cầu nối. Gửi thử thực tế bằng SHA riêng; chỉ xác nhận thành công khi API Zalo trả mã tin nhắn cho cả văn bản và ảnh.

## Tài liệu chính thức
- https://docs.zaloplatforms.com/docs/BOT/apis/sendPhoto
- https://docs.zaloplatforms.com/docs/BOT/apis/sendMessage
