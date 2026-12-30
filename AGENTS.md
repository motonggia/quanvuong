# QUÁN VUÔNG — Quy tắc bắt buộc

- Trước khi hướng dẫn người dùng thao tác, tự kiểm tra và kiểm thử đúng luồng, môi trường, kênh và quyền liên quan. Xác minh lệnh, nút và kết quả thực tế trước khi hướng dẫn.
- Chỉ báo những việc đã làm và kết quả có bằng chứng. Phân biệt kiểm thử cục bộ, triển khai Production, xác nhận của API và kết quả người dùng thực sự nhìn thấy.
- Nếu thiếu bằng chứng, ghi rõ “chưa xác minh”. Không suy đoán rằng bot đã nhận ảnh, đã phản hồi, menu đã hiện hoặc giao dịch đã được lưu. Không báo hoàn thành hay yêu cầu người dùng thử thay khi chưa kiểm tra.
- Tự xử lý lỗi trong phạm vi được phép rồi kiểm tra lại. Không tạo giao dịch thử trên sổ thật hay gửi tin thử ra ngoài khi chưa được phép.

## Không bỏ dở việc và danh sách đã chốt

- Theo dõi từng việc đã chốt, kể cả các việc trong danh sách cũ. Giữ mã việc, danh sách gốc, trạng thái và bước tiếp theo trong checklist của dự án. Đầu mỗi phiên, rà lại các mục còn mở và cập nhật khi có tiến triển.
- Khi chuyển chủ đề, thay đổi ưu tiên hoặc kết thúc phiên, giữ nguyên các mục chưa xong để tiếp tục. Không tự ý xóa, hủy hay thu hẹp phạm vi đã chốt. Chỉ hủy khi người dùng đồng ý và ghi rõ quyết định đó.
- Chủ động tiếp tục các bước đã được duyệt trong phạm vi cho phép. Nếu còn vướng, ghi rõ nguyên nhân, phần có thể làm tiếp và quyết định hoặc quyền cần từ người dùng.
- Trước khi chuyển việc và cuối mỗi phiên làm việc, chủ động nhắc người dùng bằng một bảng ngắn gồm tất cả việc còn mở, trạng thái và bước tiếp theo. Không bỏ qua danh sách cũ hoặc chỉ nêu các việc ưu tiên. Tiếp tục nhắc cho đến khi hoàn tất hoặc người dùng quyết định dừng.
- Chỉ đóng từng mục khi có bằng chứng đáp ứng các điều kiện đã chốt, bao gồm kiểm thử, nghiệm thu và vận hành nếu áp dụng. Còn một mục chưa xong hoặc chưa xác minh thì cả danh sách vẫn mở.

### Việc đang chờ xác minh thực tế

| Mã | Việc | Trạng thái | Bước tiếp theo |
| --- | --- | --- | --- |
| /dauky | Nhập số dư đầu kỳ trong nhóm Telegram | Đã triển khai, chưa nghiệm thu thực tế | Khi có xác nhận thật của chủ quán, đối chiếu tài khoản và số dư với sổ. |
| /phieuchi | Ghi chi từ hóa đơn và ảnh chuyển khoản | Đã triển khai, chưa nghiệm thu thực tế | Sau khi có tài khoản và phiếu thật được xác nhận, kiểm tra khoản trừ duy nhất và hai ảnh gắn đúng phiếu. |
| /sodu | Đối chiếu số dư trong nhóm Telegram | Chưa xác minh kết quả trên ảnh thật | Kiểm tra số đọc từ ảnh, phản hồi đối chiếu và việc giữ nguyên sổ. |
