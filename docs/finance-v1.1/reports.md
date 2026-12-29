# Báo cáo QUÁN VUÔNG V1.1

Bản kiểm thử cục bộ. Chưa triển khai Production. Mọi lịch báo cáo mới mặc định tắt. Lịch gửi tồn kho cũ được giữ nguyên.

## Xem trước

Chủ quán mở Trung tâm tài chính → Báo cáo V1.1 → Xem trước. Trên Telegram riêng, mở Ghi sổ → Báo cáo V1.1. Báo cáo lấy toàn hệ thống trong ngày Việt Nam hiện tại, độc lập với kỳ xem sổ cơ sở. Zalo chỉ nhận tin.

| Báo cáo | Phạm vi kiểm thử và giới hạn |
|---|---|
| BC01–03 | Tổng hợp theo nguồn đơn, tồn, chốt sổ và quỹ. Còn thiếu trạng thái sẵn sàng và tiến độ xử lý. |
| BC04–05 | Đơn và dòng sản phẩm, doanh thu, so sánh ngày trước khi tính được chính xác. Chưa đủ dữ liệu kênh bán, đơn hủy và các trạng thái trung gian. |
| BC06–08 | Tồn thành phẩm, nguyên liệu, nhập xuất và sản lượng từ biến động kho. Thiếu kế hoạch, chi phí sản xuất chi tiết và nguồn phiếu chờ. |
| BC09 | Khung hao hụt chờ nguồn ghi nhận riêng. Không suy ra hao hụt từ điều chỉnh tồn. |
| BC10–12 | Dòng tiền bên ngoài, biến động quỹ, kiểm đếm và công nợ. Phân tuổi nợ cần hạn thanh toán. |
| BC13–14 | Cùng bộ tính. Kiểm tra doanh thu, thu theo đơn trong kỳ, phân bổ, chuyển tiền, giá vốn và lợi nhuận. BC14 duy nhất được phép cấu hình gửi. |
| BC15 | Tổng hợp một phần cảnh báo. Thiếu nguồn ưu tiên, trạng thái đơn và phiếu chờ. |

## Quyết toán

Điểm bếp đầu tư chuyển toàn bộ doanh thu, đối tác chuyển phần bếp. Phân bổ lợi nhuận theo tỷ lệ của chính sách hiệu lực. Giá vốn do bếp cung cấp chỉ ghi một lần ở bếp khi chốt. Không tự chuyển đổi chính sách cũ. Thiếu loại điểm, giá vốn, dữ liệu kiểm đếm hoặc cấu hình thì trường liên quan có thể hiện Chưa xác định. Phép chia ra phần lẻ đồng vẫn bị chặn.

Ca thử hai điểm bán có doanh thu 180.000đ, thu trong các đơn của ngày 178.000đ, còn 2.000đ. Thu thêm 6.000đ của đơn cũ chỉ vào dòng tiền. Phân bổ 99.000đ và 81.000đ. Bếp phải nhận 144.000đ, đã nhận 60.000đ, thiếu 84.000đ. Lợi nhuận hệ thống 150.000đ sau giá vốn 30.000đ. Các giá trị này chỉ tồn tại trong kiểm thử.

## Cấu hình và nhật ký

Chủ quán lưu cấu hình toàn hệ thống qua màn hình xem trước. Các phiên bản lưu bằng reportConfig trong QV_AUDIT. Cần phiên bản sổ hiện hành. Mặc định như sau.

```json
{"thresholds":{},"reports":{"BC14":{"enabled":false,"ai":false,"slots":[],"weekdays":[],"targets":[]}}}
```

- slots theo HH:mm, bội 30 phút theo lịch gọi nền. weekdays từ 1 đến 7, bắt đầu thứ Hai.
- targets nhận owner cho Telegram riêng và stock-group cho nhóm Zalo đã ghép. Zalo cần quyền gửi tài chính của hệ thống.
- thresholds cho loss, short, pending, cashGap, bankGap dùng warning và critical theo đồng nguyên dương. Chưa có ngưỡng thì giá trị dương hiện ⚪.
- ai chỉ dùng khi gửi lịch BC14 và được bật riêng. DeepSeek nhận khóa cảnh báo và màu. Hệ thống kiểm tra danh sách trả về và tự ghép lời đề xuất. Giữ hạn mức AI hiện tại.
- reportClaim khóa một lần theo ngày và giờ. reportResult ghi kết quả từng kênh. Khi mất phản hồi cần đối chiếu trước khi gửi lại. Nếu tiến trình dừng sau khi khóa, kiểm tra bản ghi thiếu kết quả.
- Nội dung và danh mục đang khóa theo mẫu trong mã nguồn. Chưa có trình sửa mẫu động hay quy tắc nhắc lại tùy biến cho từng báo cáo. Chưa nghiệm thu lịch thật, API AI thật và giao diện nhận tin trên điện thoại.

## Tệp thay đổi

- api/stock-report.js
- docs/finance-v1.1/reports.md
- scripts/run-tests.mjs
- scripts/test-finance-browser.mjs
- scripts/test-reports.mjs
- server/f11/assistant.js
- server/f11/deepseek.js
- server/f11/ledger.js
- server/f11/rules.js
- server/f11/service.js
- server/f11/telegram.js
- server/f11/ui.js
- server/f11/worker.js
- server/reports/advice.js
- server/reports/catalog.js
- server/reports/config.js
- server/reports/delivery.js
- server/reports/format.js
- server/reports/metrics.js
- server/reports/service.js
- server/reports/templates.js
