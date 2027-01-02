# QUÁN VUÔNG | POS V1 — TÀI LIỆU TRIỂN KHAI CODEX

## 1. Phạm vi và nguyên tắc
- POS chỉ bán hàng; KHO và dữ liệu trung tâm làm gốc. Dùng chung danh mục món, giá, định lượng, tồn kho, đơn hàng, thanh toán và tài chính. Không tạo module hoặc dữ liệu trùng.
- Web App trên quanvuong.online, responsive trên điện thoại, tablet, PC; không bắt buộc Windows hay thiết bị POS chuyên dụng. Ưu tiên điện thoại nhân viên để vận hành ngay.
- Dữ liệu và cấu hình động, một nguồn dữ liệu thống nhất, audit log. Không hardcode món, giá, bàn, điểm bán, tài khoản nhận tiền. Giữ nguyên nghiệp vụ đã duyệt trong QUAN_VUONG_V1_CODEX.md.

## 2. Giao diện nhân viên
- Mặc định mở danh sách đơn hôm nay; nút TẠO ĐƠN BÁN HÀNG nổi bật. Hiển thị mã đơn, bàn/mang về, món, tổng tiền, trạng thái thanh toán và giao món. Hỗ trợ dạng thẻ/bảng, ghi nhớ lựa chọn.
- Mẫu bố cục tạo đơn đã trình xem (chưa duyệt cuối): header QUÁN VUÔNG / điểm bán; chọn bàn hoặc mang về; tìm món; tab XÔI | CHÁO theo danh mục động; thẻ món hai cột trên điện thoại, không ảnh, tên/giá và nút +/-; tổng số suất, tổng tiền, giỏ hàng và nút THANH TOÁN ở dưới. Màn hình rộng có thể đặt giỏ hàng bên cạnh danh mục. Không đưa quản lý kho/tài chính vào giao diện nhân viên.
- Giỏ hàng kiểm tra và chỉnh số lượng trước khi tạo đơn; ưu tiên ít thao tác, không tạo đơn trùng khi bấm nhiều lần.
- Điều hướng tối giản ĐƠN HÀNG | BÁN HÀNG. Kiểm thử cảm ứng, cuộn, bàn phím, kích thước màn hình và thanh thao tác dưới không che nội dung.

## 3. Đặt hàng
- Khách tự quét QR cố định theo bàn/điểm bán, chọn món và thanh toán trên website/Web App; không bắt buộc tài khoản/OTP khi ăn tại bàn. Đơn gọi thêm là đơn riêng; không cần mở/đóng/gộp bàn.
- Nhân viên đặt hộ trên điện thoại hoặc thiết bị bất kỳ. Hai hình thức dùng chung API tạo đơn và thanh toán.
- Phân biệt nguồn đơn (website, Web App, nhân viên) với hình thức phục vụ (tại bàn, mang về, giao hàng).
- Hướng dẫn khách tại bàn: QUÉT MÃ – GỌI MÓN / Quét QR / Chọn món / Thanh toán / Nhân viên luôn sẵn sàng hỗ trợ.
- Thông tin khách ghi nhớ trên trình duyệt nếu khách chọn, cho sửa/xóa; CTA nhóm Zalo tự nguyện sau thanh toán, dùng link cấu hình, không thêm tích hợp BOT.

## 4. Thanh toán MONA / ACB
- Mỗi đơn có mã duy nhất theo quy tắc hiện có DDMMYY-CC-NNNN; số hóa đơn theo quy tắc hiện có. Tạo QR động riêng theo số tiền, mã tham chiếu và tài khoản điểm bán. Tận dụng tích hợp MONA hiện có, không viết lại.
- Bấm THANH TOÁN ưu tiên hiện QR lớn ngay; có lựa chọn tiền mặt. Khách tự đặt trên cùng điện thoại có thể lưu QR để nhập từ thư viện trong app ngân hàng nếu hỗ trợ. Nút lưu QR là đề xuất giao diện cần kiểm tra.
- Chỉ xác nhận chuyển khoản dựa trên giao dịch được máy chủ xác thực, đối chiếu đúng tài khoản, mã tham chiếu, số tiền; chống webhook trùng và xử lý đồng thời. Không dựa vào ảnh chụp chuyển khoản hoặc trạng thái phía trình duyệt.
- Đơn online chỉ chuyển chế biến sau xác nhận đủ tiền. Đơn nhân viên vẫn hỗ trợ tiền mặt và thanh toán trước/sau chế biến như đã chốt. Hai trạng thái giao món và thanh toán độc lập; hoàn thành khi cả hai hoàn tất.
- Kiểm tra thực tế API MONA, tài khoản ACB, webhook, khả năng hỗ trợ tài khoản riêng từng điểm bán; chưa coi là đã kiểm chứng trong POS.

## 5. Màn hình thanh toán khách hàng — phương án B đã chốt
- Trang web độc lập, chạy trên điện thoại/tablet cũ hoặc thiết bị có trình duyệt; không bắt buộc HDMI, không cần máy tính thứ hai.
- Ghép đúng điểm bán/quầy/thiết bị; đồng bộ QR của chính đơn đang thanh toán. Không lộ danh sách đơn, kho, tài chính hoặc giao diện nhân viên. Quyền truy cập giới hạn; không để lẫn đơn giữa quầy/điểm bán.
- Chưa có đơn: logo QUÁN VUÔNG. Khi thanh toán: mã hóa đơn, số tiền, QR lớn. Khi máy chủ xác nhận: THANH TOÁN THÀNH CÔNG; sau 3 giây trở về logo (thời gian đề xuất, chưa duyệt riêng).
- Không có màn hình phụ vẫn bán được: hiện QR toàn màn hình điện thoại nhân viên để khách quét. Màn hình phụ là tùy chọn, không là điều kiện vận hành.
- Kiểm tra đồng bộ, mất mạng, kết nối lại, đổi đơn, nhiều nhân viên thao tác; không hiển thị QR cũ như đơn hiện tại.

## 6. Kho, tài chính, in phiếu
- Trừ tồn điểm bán đúng một lần khi chuyển chế biến; lưu snapshot định lượng/giá. Cho phép tồn âm và cảnh báo; không coi tồn âm là hàng thực có.
- Tự động in phiếu bếp khi đủ điều kiện chuyển chế biến; hóa đơn điện tử, in giấy theo yêu cầu. Cấu hình máy in linh hoạt, ban đầu có thể dùng chung một máy. Chỉ retry tự động khi chắc chắn chưa in; trạng thái không rõ phải cảnh báo và cho in lại có kiểm soát.
- Hủy đơn đã thanh toán hoặc đã in bếp: admin, lý do, audit. Hoàn kho phần chưa chế biến/còn dùng được; phần không dùng được ghi hao hụt. Hoàn tiền là nghiệp vụ riêng. Không trừ kho lần hai khi thanh toán, giao món hoặc in lại.
- Tài chính dùng chung hệ thống hiện có: tài khoản riêng từng điểm bán; 55% bếp, 45% điểm bán trên doanh thu sau giảm giá, trước phí nền tảng; đối soát cuối ngày, hạn thanh toán cấu hình mặc định hằng ngày. Không tạo hệ thống tài chính riêng trong POS.
- Food App chỉ đồng bộ tồn kho nếu API hỗ trợ, không nhận/xử lý đơn, in bếp, chuông hoặc đồng bộ tài chính trong POS V1. Chống trùng theo mã đơn ngoài; nếu không có API, xem xét nhập báo cáo chi tiết mặt hàng.

## 7. Chuông báo V1 — bốn loại đã chốt
| Sự kiện | Âm thanh | Hành vi |
|---|---|---|
| Đơn mới chưa thanh toán | Ding | Một lần; popup 5 giây |
| Thanh toán thành công | Ding – Dong | Một lần; cập nhật trạng thái, xử lý bếp theo điều kiện |
| Lỗi in phiếu | Bip – Bip | Cảnh báo tồn tại đến khi xử lý |
| Hủy đơn | Dong âm trầm | Một lần; thông báo hủy |
- Không phát trùng khi tải lại trang hoặc nhận lại sự kiện. Không phát chuông Food App trong V1.
- Đề xuất cần kiểm chứng: một thiết bị phát loa chính mỗi điểm bán; loa Bluetooth khoảng 20W hoặc loa có nguồn riêng, phát từ POS; sau Ding–Dong đọc số tiền thực nhận bằng tiếng Việt. Có thể tận dụng điện thoại cũ làm thiết bị cố định kiêm màn hình QR. Màn hình khách thông thường không phát chuông, trừ khi được cấu hình làm thiết bị loa chính (chưa duyệt riêng).
- Không phụ thuộc loa Techcombank cũ; khả năng chuyển loa sang ACB/MONA chưa xác minh. Không lập trình tích hợp loa riêng khi chưa chứng minh khả thi.
- Kiểm tra autoplay, thao tác bật âm thanh ban đầu, khóa màn hình/chuyển ứng dụng, Bluetooth mất kết nối, mất mạng, âm lượng thực tế và đọc tiền tiếng Việt. Không cam kết phát nền nếu trình duyệt không hỗ trợ. Kiểm tra các file âm thanh hiện có trước khi tạo mới.

## 8. Kiểm thử và nghiệm thu bắt buộc
1. Kiểm tra mã nguồn, API, dữ liệu, thiết bị và AGENTS.md trước khi viết code; tận dụng phần hiện có.
2. Xác định tiêu chí nghiệm thu; làm thử nghiệm nhỏ trên đúng thiết bị đối với MONA, loa, màn hình phụ và máy in trước khi lập trình hoàn chỉnh.
3. Không giả định API/phần cứng/trình duyệt hỗ trợ; không tự ý thay đổi chức năng đã duyệt để sửa lỗi.
4. Kiểm thử tự động nghiệp vụ quan trọng, tích hợp đầu-cuối, hồi quy chức năng cũ, tình huống lỗi và thao tác đồng thời. Kiểm thử môi trường tương đương thực tế.
5. Tìm nguyên nhân gốc; thêm test chống tái phát. Sao lưu và phương án khôi phục trước thay đổi rủi ro. Nhật ký lỗi không chứa bí mật.
6. CI/CD chặn production nếu test bắt buộc không đạt. Thử nghiệm trên staging và thiết bị thật trước production; kiểm tra lại sau deploy.
7. Kiểm tra đơn online, nhân viên, tiền mặt, QR thật, sai/thiếu tiền, webhook lặp, trừ kho đúng một lần, in không trùng, hủy/hoàn kho, phân quyền điểm bán, màn hình phụ và chuông.
8. POS online: mất mạng cảnh báo, dừng tạo đơn mới, kết nối lại đối chiếu trạng thái trước khi tiếp tục. Không báo hoàn thành nếu chưa kiểm thử thực tế; nêu rõ blocker và bằng chứng PASS/FAIL.

## 9. Thứ tự thực hiện
- Kiểm tra POS và API hiện có, đối chiếu tài liệu V1 và AGENTS.md; báo phần đã có, còn thiếu, mâu thuẫn.
- Ưu tiên giao diện điện thoại: danh sách đơn, tạo đơn, QR/tiền mặt, trạng thái đơn. Kiểm chứng thanh toán thật và kết nối kho/tài chính.
- Kiểm chứng màn hình khách, chuông và máy in trên thiết bị thực tế; bổ sung phần còn thiếu, không làm lại hệ thống.
- Kiểm thử hồi quy, staging, nghiệm thu, production và kiểm tra sau deploy.

## 10. Trạng thái tài liệu
Đây là đặc tả POS V1 bổ sung cho QUAN_VUONG_V1_CODEX.md, không thay thế hoặc xóa nghiệp vụ đã chốt. Bố cục tạo đơn đang ở mức mẫu trình duyệt; giải pháp loa, chi tiết hiển thị và khả năng phần cứng/API cần xác nhận như ghi trên. Chưa kiểm tra mã nguồn hoặc nghiệm thu POS trong tài liệu này. Không mở rộng chức năng ngoài V1; nếu có mâu thuẫn hoặc cần đổi nội dung đã chốt, hỏi người dùng trước.
