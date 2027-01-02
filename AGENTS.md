# QUÁN VUÔNG — Quy tắc bắt buộc

## QUAN TRỌNG — Hướng dẫn ngắn gọn và hiệu quả

1. Chủ động làm mọi việc trong phạm vi được phép. Chỉ nhờ người dùng thao tác khi bắt buộc.
2. Tự kiểm tra trước khi hướng dẫn. Không phỏng đoán hoặc yêu cầu ảnh khi có thể tự xác minh.
3. Gửi đường dẫn trực tiếp đã kiểm tra và chỉ rõ nút cần bấm.
4. Hướng dẫn từng bước có đánh số, ngắn gọn, dễ hiểu, mỗi bước một thao tác.
5. Ưu tiên cách đơn giản, nhanh và tiết kiệm nhất trong các phương án đáp ứng yêu cầu.
6. Chỉ báo hoàn thành khi đã kiểm thử thành công và có bằng chứng.

- Trước khi hướng dẫn người dùng thao tác, tự kiểm tra và kiểm thử đúng luồng, môi trường, kênh và quyền liên quan. Xác minh lệnh, nút và kết quả thực tế trước khi hướng dẫn.
- Chỉ báo những việc đã làm và kết quả có bằng chứng. Phân biệt kiểm thử cục bộ, triển khai Production, xác nhận của API và kết quả người dùng thực sự nhìn thấy.
- Nếu thiếu bằng chứng, ghi rõ “chưa xác minh”. Không suy đoán rằng bot đã nhận ảnh, đã phản hồi, menu đã hiện hoặc giao dịch đã được lưu. Không báo hoàn thành hay yêu cầu người dùng thử thay khi chưa kiểm tra.
- Tự xử lý lỗi trong phạm vi được phép rồi kiểm tra lại. Không tạo giao dịch thử trên sổ thật hay gửi tin thử ra ngoài khi chưa được phép.

- Không tự ý sửa, bỏ, đổi tên hoặc sắp xếp lại nội dung và nghiệp vụ đã chốt. Giữ nguyên menu, thứ tự và chức năng cũ. Chỉ bổ sung theo phần đã duyệt. Mọi thay đổi nội dung cũ cần chủ quán duyệt trước.

## QUAN TRỌNG — Kiểm tra toàn bộ thao tác người dùng trong mọi lần sửa code

Áp dụng cho mọi thay đổi của QUÁN VUÔNG, kể cả sửa lỗi nhỏ và cập nhật cấu hình. Kiểm tra từng bước liên quan trước khi chuyển bước. Ghi rõ phần chưa có bằng chứng.

01. Trước khi sửa, đối chiếu yêu cầu đã duyệt với mã hiện có. Xác định ai dùng, trên kênh nào, tìm tính năng ở đâu, thao tác thế nào và kết quả nào chứng minh thành công.
02. Kiểm tra từ điểm người dùng bắt đầu. Đối chiếu menu, nút, lệnh, hướng dẫn và phân quyền với phần xử lý, API, dữ liệu và phản hồi. Kiểm thử cả người được phép và người không có quyền. Giữ nguyên các mục cũ đã duyệt.
03. Với lệnh Telegram dành cho menu, bổ sung xử lý và đăng ký lệnh trong cùng thay đổi. Kiểm tra đúng phạm vi chat riêng hoặc nhóm, cấu hình bật/tắt và ngôn ngữ nếu có. Kiểm thử lệnh xuất hiện đúng một lần, bấm được, xử lý đúng khi có hoặc thiếu dữ liệu. Sau triển khai, đọc lại getMyCommands đúng phạm vi và đối chiếu danh sách. Ghi riêng trạng thái hiển thị trên thiết bị.
04. Khi sửa lỗi, tái hiện tình huống người dùng gặp và thêm kiểm thử tự động có thể phát hiện lỗi cũ. Nếu chỉ có mẫu mô phỏng, ghi rõ giới hạn. Kiểm tra các cách nhập liên quan như văn bản, ảnh đơn, album, trả lời ảnh cũ, thao tác lặp, hủy và hết hạn. Kiểm tra chống ghi trùng và các bước xác nhận tài chính.
05. Trước khi triển khai, chạy kiểm thử chức năng mới và hồi quy phần liên quan. Nếu thất bại, sửa và chạy lại. Sau triển khai, xác minh đúng phiên bản, môi trường, cấu hình và kết quả qua kênh thực tế trong phạm vi được phép. Không dùng giao dịch thật để thử.
06. Chỉ báo hoàn thành khi có bằng chứng cho toàn bộ luồng đã yêu cầu. Phân biệt build thành công, API xác nhận, người dùng thấy tính năng và nghiệp vụ hoàn tất. Lưu kết quả, cách khôi phục và đầu việc chưa xác minh vào checklist có số thứ tự. Nếu phát hiện thiếu sót, rà các tính năng cùng loại trong phạm vi thay đổi để phòng lỗi lặp lại.

## Không bỏ dở việc và danh sách đã chốt

- Theo dõi từng việc đã chốt, kể cả các việc trong danh sách cũ. Giữ mã việc, danh sách gốc, trạng thái và bước tiếp theo trong checklist của dự án. Đầu mỗi phiên, rà lại các mục còn mở và cập nhật khi có tiến triển.
- Khi chuyển chủ đề, thay đổi ưu tiên hoặc kết thúc phiên, giữ nguyên các mục chưa xong để tiếp tục. Không tự ý xóa, hủy hay thu hẹp phạm vi đã chốt. Chỉ hủy khi người dùng đồng ý và ghi rõ quyết định đó.
- Chủ động tiếp tục các bước đã được duyệt trong phạm vi cho phép. Nếu còn vướng, ghi rõ nguyên nhân, phần có thể làm tiếp và quyết định hoặc quyền cần từ người dùng.
- Trước khi chuyển việc và cuối mỗi phiên làm việc, chủ động nhắc người dùng bằng một bảng ngắn gồm tất cả việc còn mở, trạng thái và bước tiếp theo. Không bỏ qua danh sách cũ hoặc chỉ nêu các việc ưu tiên. Tiếp tục nhắc cho đến khi hoàn tất hoặc người dùng quyết định dừng.
- Chỉ đóng từng mục khi có bằng chứng đáp ứng các điều kiện đã chốt, bao gồm kiểm thử, nghiệm thu và vận hành nếu áp dụng. Còn một mục chưa xong hoặc chưa xác minh thì cả danh sách vẫn mở.

### Việc đang chờ xác minh thực tế

- Bắt buộc đặt STT cố định ở đầu mỗi đầu việc trong mọi danh sách, bảng và lời nhắc. Giữ nguyên STT khi đổi ưu tiên, hoàn tất hoặc mở lại việc. Không dùng lại số cũ. Việc mới lấy số tiếp theo (từ 11 trong bảng này). Giữ riêng mã nghiệp vụ gốc.

| STT | Mã | Việc | Trạng thái | Bước tiếp theo |
| --- | --- | --- | --- | --- |
| 01 | Menu chủ quán | 16 nút gốc, 5 nút tài chính và cảnh báo, 3 nút bổ sung | Kiểm thử cách ly đạt | Xác minh trên tin /menu mới ở chat riêng khi có bằng chứng. |
| 02 | /dauky | Nhập số dư đầu kỳ trong nhóm Telegram | Đã triển khai, chưa nghiệm thu thực tế | Khi có xác nhận thật của chủ quán, đối chiếu tài khoản và số dư với sổ. |
| 03 | /phieuchi | Ghi chi từ hóa đơn và ảnh chuyển khoản | Đã triển khai, chưa nghiệm thu thực tế | Sau khi có tài khoản và phiếu thật được xác nhận, kiểm tra khoản trừ duy nhất và hai ảnh gắn đúng phiếu. |
| 04 | /sodu | Đối chiếu số dư trong nhóm Telegram | Chưa xác minh kết quả trên ảnh thật | Kiểm tra số đọc từ ảnh, phản hồi đối chiếu và việc giữ nguyên sổ. |
| 05 | Finance V1.1 | Quyết toán, 55/45, công nợ | Chưa có chính sách hiệu lực ở lần kiểm tra gần nhất | Xác minh cấu hình đã duyệt trước khi kích hoạt. |
| 06 | BC01–BC15 | Báo cáo và ba đích | Đã xác minh dựng mẫu, còn thiếu một số nguồn và bằng chứng hiển thị | Xem docs/finance-v1.1/reports.md và đối chiếu từng khung giờ thực tế. |
| 07 | 01.01–10.04, TB.01–TB.18 | Cảnh báo và nhắc nhở | 78 mục đạt mô phỏng, chưa đủ bằng chứng đầu cuối | Theo dõi từng dòng trong docs/finance-v1.1/matrix.csv. |
| 08 | 01.1–01.5 | Nguồn động, API, quyền, audit, reset | Kiểm tra hồi quy đạt, chưa xác minh đủ lịch sử reset | Đối chiếu biên bản reset và dữ liệu cũ. Không chạy lại reset. |
| 09 | Danh sách 23 bước | 73 → 05 → 06 → 07 → 08 → 09 → 10 → 31 → 32–46 | Chưa tìm thấy bảng gốc gắn tên và kết quả với từng mã | Giữ đủ mã, không tự suy diễn tên hoặc đánh dấu đã xong. |
| 10 | AGENTS.md | Đồng bộ quy tắc lên GitHub | Đã xác minh 60a251d | Đối chiếu lại sau mỗi lần cập nhật. |
| 11 | Quỹ tiền | Tên và 4 số cuối, tiền V1.1 | Đã triển khai và xác minh cấu hình | Giữ mã nội bộ và kiểm tra trùng khi chọn quỹ. |
| 12 | DeepSeek | Trò chuyện trong chat riêng của chủ quán | Kiểm thử mô phỏng đạt | Xác minh phản hồi thực tế. Giữ nguyên menu, quyền và quy trình duyệt giao dịch. |
| 13 | Lời chào | Theo ngày và ngày lễ | Đã triển khai a727107 | Giữ nguyên LOI_CHUC. |
| 14 | Giờ giao nhận 3C | 10h00, 09h00 và sửa giờ | Chờ triển khai riêng | Kiểm tra trên điện thoại. |
| 15 | Chuyển nội bộ | THU sang CHI | Preview dbfa98d riêng | Chốt cặp quỹ và xử lý giao thoa với Chuyển quỹ. |
| 16 | Ảnh chứng từ | HD V1.16 và 17 loại phiếu | CB, PC, NK và PT đã kiểm tra ảnh cách ly | Đối chiếu Drive, Telegram và website sau giao dịch thật, xem docs/finance-v1.1/README.md. |
| 17 | Số liệu quản trị | Phiếu và tin nhắn PT, PC, NB | Đã duyệt mẫu, kiểm thử cách ly | Xác minh số dư sổ, công nợ và quyền xem sau giao dịch thực. Không tự bật mục 15. |
| 18 | Gửi ảnh quỹ | Telegram riêng đầy đủ, hai nhóm rút gọn | Mô phỏng đã đạt | Kiểm tra trạng thái từng đích khi có giao dịch thật, không tạo giao dịch thử. |
| 19 | Nạp quỹ | /napquy và nút Nạp tiền, vốn chủ hoặc THU → CHI | Kiểm thử cách ly | Kiểm tra mã quỹ và giao dịch thật, không tự tạo số dư. |
| 20 | Nạp quỹ từ ảnh | Chat riêng, chọn nguồn, Đúng hoặc Sai, sửa, hoàn, hủy | Đạt cách ly, chưa có giao dịch thật | Xác minh phiếu, chứng từ, số dư và ba đích sau khi chủ quán xác nhận. |
| 21 | Thu và Chi | Ảnh hoặc chữ, 11 lựa chọn, lưu đối tác khi duyệt, sửa và hoàn | Kiểm thử cách ly | Đối chiếu giao dịch thật và chứng từ sau xác nhận. Khôi phục bản c0dc9e6 nếu cần, giữ lịch sử sổ. |
| 22 | Mã chuyển khoản Telegram | Tùy chọn, kiểm tra nghi trùng cùng quỹ, chiều và số tiền trong QV_BANK_REVIEW_MINUTES (mặc định 15 phút) | Kiểm thử cách ly | Xác minh trên phiếu thật. Mốc khôi phục e811a85. |
| 23 | Phiếu chờ chuyển khoản | Duyệt trước, ghép ảnh, xác nhận riêng trong chat chủ quán, /phieucho | Kiểm thử cách ly | Kiểm tra giao dịch thật. QR chỉ khi QV_PAYMENT_FUND_ID khớp quỹ nhận đã cấu hình. Giữ lịch sử khi khôi phục. |
| 24 | Danh bạ riêng và QR phiếu chi | /danhba, lưu từ QR, ảnh hoặc chữ, chọn người nhận | Kiểm thử cách ly | Xác nhận thực tế. Trước khi đổi QV_DIRECTORY_KEY hoặc khóa cầu nối dùng dự phòng cần chuyển khóa dữ liệu. Bản trước 03a7631. |
| 25 | Trò chuyện tài chính phần 01 | Nhận lệnh qua câu tự nhiên trong chat chủ quán, tra quỹ, công nợ, danh bạ, dự thảo phiếu | Kiểm thử cách ly | Nghiệm thu giao dịch được chủ quán duyệt. Khôi phục 127258b nếu cần. |
| 26 | Bổ sung quỹ | Nhập lý do, đổi nội dung phiếu chờ, QR riêng theo quỹ qua QV_RECEIVING_QR | Kiểm thử cách ly | Xác minh hiển thị Telegram. Mốc khôi phục 5fa669f. |
| 27 | Quỹ THU của Bếp | QR bán hàng và nguồn chuyển sang CHI, cấu hình theo commit, số dư đầu 0đ | Đạt kiểm thử tạo và chống trùng | Xác minh sổ và QR Production. Khôi phục mã 95024cd và cấu hình QR cũ, giữ lịch sử quỹ. |
| 28 | Đặt trước | Chọn ngày giao nhận, tách ngày đặt trên hóa đơn và lịch sử. Giữ thời điểm trừ kho và tính doanh thu. | Đã thử giao diện 375px, PDF, PNG, cầu nối giả lập | Xác minh vận hành với đơn thật. Giữ bộ đọc UUIDv8 khi khôi phục giao diện. |
| 29 | Gửi ảnh phiếu thu, chi, hóa đơn | Chủ quán và hai nhóm, thử lại riêng đích đã từ chối | Kiểm thử cách ly | Kiểm tra giao dịch thật, không phát lại phiếu cũ. |
| 30 | BC01–03 | Phiếu trong ngày, chốt cũ, vốn, nội bộ và treo qua ngày | Kiểm thử lịch giả lập | Theo dõi 06h, 14h, 22h. |
| 31 | Duyệt và hủy | Chỉ Telegram riêng chủ quán, xác nhận trước khi ghi sổ hoặc hủy | Kiểm thử cách ly | Nghiệm thu thao tác thật. Mốc khôi phục 29–31 là 151388f, giữ lịch sử. |
| 32 | Phiếu thu, chi không có số tài khoản | QR văn bản chỉ chứa nội dung CK. Kiểm tra quỹ và người nhận rồi xác nhận ghi sổ. | Đã giải mã hai ảnh thử và kiểm tra chặn ghi sớm | Nghiệm thu trên phiếu thật. Mốc trước 3a29596. |
| 33 | Chính sách tài chính V1.1 | Giữ chính sách hiện có | Chờ chốt | Chốt mô hình 3C, giá vốn, công nợ và ngày hiệu lực. |
| 34 | Chi từ câu lệnh văn bản, hỏi lại tổng hay mỗi phiếu khi đọc sai | Gộp 1 hoặc tách 2 phiếu không tài khoản, mặc định quỹ CHI Bếp và Chi khác, sửa trước duyệt | Đã kiểm thử cách ly | Nghiệm thu trên Telegram riêng. Mốc trước 04fab4e. |
| 35 | Đọc SỐ TIỀN phiếu chi và kiểm tra mã QR văn bản khi ghép ảnh | Kiểm thử cách ly | Chờ nghiệm thu Telegram | Đối chiếu trên ảnh gốc. Mốc trước 9a0c8e6. |
| 37 | Ưu tiên nội dung CK khi đối chiếu phiếu | Hai PC cùng tiền, PT thiếu đuôi tài khoản, chống trùng | Đạt cách ly | Nghiệm thu qua Telegram riêng. Mốc trước 8a64618. |
| 38 | Album chuyển khoản Telegram riêng | Mỗi ảnh có mã mở một phiếu, giữ luồng hóa đơn kèm chuyển khoản | Đạt cách ly | Nghiệm thu Telegram. Mốc trước e477305. |
| 39 | Lập phiếu chi từ tin có số tài khoản | Hỏi lưu vào danh bạ hoặc chỉ dùng cho phiếu, giữ số 0 đầu | Đạt cách ly | Nghiệm thu Telegram. Mốc trước 8ba0e9b. |
| 40 | Rút gọn lập phiếu chi trong chat riêng | Gợi ý loại chi từ lý do, giữ bước duyệt | Đạt cách ly với AI mô phỏng | Xác minh trên Telegram và DeepSeek. Mốc trước d810fe6. |
| 41 | Đọc lại vùng nội dung CK khi mã không khớp, hỗ trợ /khopphieu | Đã thử OCR ảnh mẫu và hai phiếu cùng tiền | Đạt cách ly | Xác minh ảnh gốc Telegram. Mốc trước ffd999d. |
| 42 | Menu riêng chủ quán /khopphieu | Bổ sung cuối menu, giữ lệnh cũ | Kiểm tra getMyCommands khi triển khai | Xác minh hiển thị trên thiết bị. |
| 43 | Nhận diện ý định trong chat riêng | Hỏi lại khi thiếu dữ liệu, đọc số dư và công nợ, nhập nhiều món, sửa tiền nháp | Đạt cách ly | Xác minh Telegram. Mốc trước 86ca1ae. |
| 44 | MONA Pay ACB | API chỉ đọc trên Preview | Xác thực và khớp ACB | Chưa bật webhook hoặc ghi sổ tự động. |
| 45 | Đổi quỹ THU | QR ACB trực tiếp, mở quỹ 0đ, bảo toàn quỹ cũ và CHI | Production addf467, kiểm tra QR PNG và 8 hóa đơn lịch sử | Giữ duyệt thủ công. |
| 46 | QR nhà cung cấp | Ảnh dọc, cảnh báo đọc chữ, giữ xác nhận | Production addf467, đạt kiểm thử BIDV giả lập | Chờ xác minh ảnh gốc trên Telegram. |
| 47 | Nhập kho và nợ NCC | Bắt buộc giá từng món cho đơn nhiều món. Phiếu chi chờ chưa giảm nợ. | Đạt kiểm thử cô lập và kết nối Production | Chờ đối chiếu phiếu thật và báo cáo 3 khung giờ. |
| 48 | Giá vốn theo lô gạo | Nếp → xôi chín, tẻ → cháo (kg). Ghi lượng thực dùng và sản lượng. | Production đã ghi và đọc lại cả hai liên kết. Giữ tồn cũ, thiếu lô thì giá vốn chưa xác định. | Chờ mẻ thật đầu tiên. |
| 49 | Thêm và bớt sản phẩm trong Nhập kho riêng | Nguyên liệu hoặc thành phẩm, ẩn và hiện lại. Giữ menu nhóm. | Đạt kiểm tra menu riêng Production | Giữ menu nhóm. |
| 50 | MONA thu đơn | Đầu nhận đã triển khai. Quỹ và đơn khác cơ sở | Chưa tự ghi thu | Chờ quyết định thu hộ và kết nối webhook. |
| 51 | Xuất bù cho khách | Chọn khách, đơn gốc tùy chọn, số lượng từ 1, lỗi hỏng, phiếu 0đ | Đạt kiểm thử cô lập và PNG. Đã phát hành. | Chờ xác minh giao nhận phiếu thật trên Telegram và Zalo. |

## Bảo vệ quyết định đã duyệt và mã nguồn hiện có

- Trước khi sửa, đối chiếu yêu cầu với quyết định cũ, checklist, mã nguồn và kiểm thử hiện có. Nếu việc đã được làm hoặc có dấu hiệu chủ quán nhớ nhầm hay bỏ sót, chủ động nhắc lại kèm căn cứ. Không tự suy đoán khi thiếu bằng chứng.
- Nếu yêu cầu mới mâu thuẫn với quyết định cũ hoặc có nguy cơ làm mất chức năng, nêu rõ điểm khác biệt, tác động và đề xuất giữ nguyên phần cũ. Chờ chủ quán duyệt riêng phần mâu thuẫn, tiếp tục các phần độc lập đã được phép. Không coi yêu cầu bổ sung là đồng ý thay thế.
- Tái sử dụng và bảo toàn mã đã viết, kể cả phần chưa vận hành. Giữ nguyên chức năng, giao diện, dữ liệu, phân quyền và luồng đã chốt. Phải được duyệt trước khi xóa, ẩn, vô hiệu hóa, đổi tên, đổi vị trí hoặc thay thế phần hiện có.
- Chỉ tự sửa lỗi nội bộ khi đã có kiểm thử bảo vệ hành vi đã duyệt. Nếu thiếu, bổ sung kiểm thử trước. Ghi nhận phiên bản gốc và cách khôi phục trước khi thay đổi.
- Sau khi sửa, kiểm thử cả phần cũ bị ảnh hưởng và phần mới. Lưu kết quả, phạm vi chưa xác minh và cách khôi phục cùng hồ sơ thay đổi. Nếu kiểm thử thất bại, xử lý và kiểm tra lại trước khi triển khai. Nhắc đủ việc còn mở theo bảng trước khi chuyển việc và cuối phiên.

## 01. Phân quyền Telegram đã chốt theo phương án A

- Menu đầy đủ 24 nút chỉ hiển thị trong chat riêng giữa bot và tài khoản chủ quán. Giữ nguyên tên, thứ tự và hành vi đã duyệt.
- Trong nhóm QUÁN VUÔNG, lệnh /menu của chủ quán chỉ yêu cầu bot gửi menu vào chat riêng. Không hiển thị bảng nút quản trị trong nhóm.
- Nhóm tiếp tục nhận thông báo, báo cáo và giữ các lệnh nghiệp vụ đã duyệt theo đúng phân quyền. Không mở thêm quyền cho thành viên khác.

## 12. Trợ lý cá nhân QUÁN VUÔNG

- Chỉ hỗ trợ chủ quán trong chat riêng. Giữ nguyên các nút, lệnh, ảnh và bước xác nhận nghiệp vụ.
- Mảng 01 trả lời giới thiệu, hướng dẫn, phân quyền và quy tắc ngay trong hệ thống.
- Mảng 02 lưu danh mục, giá, bước đặt, trạng thái bán, tồn kho, đơn và doanh thu trong ngày theo giờ Việt Nam. Cập nhật sau thay đổi qua ứng dụng và kiểm tra định kỳ. Ghi rõ thời điểm dữ liệu. Khi bộ nhớ đệm thiếu, cũ hoặc đồng bộ lỗi, kiểm tra nguồn. Nếu không xác minh được, báo chưa xác định.
- Mảng 03 chỉ chuyển câu hỏi đã lọc sang DeepSeek khi hai mảng trên không đáp ứng. Không đính kèm sổ, thông tin khách hàng, chứng từ hay lịch sử trò chuyện. AI không được tự ghi sổ hoặc tự tạo giao dịch.

## 13. Lời chào sau đăng nhập

- Quản trị viên và khách hàng thấy lời chào theo tên hiển thị, thiếu tên dùng “Xin chào bạn!”. Dòng tiếp theo là câu chúc ngắn theo ngày Việt Nam. Không gọi AI.
- Nguồn là tab LOI_CHUC. Cột A là loại ngày, B là ngày dạng văn bản, C là lời chúc. Ưu tiên Ngày cụ thể (DD/MM/YYYY), Âm lịch (DD/MM, bỏ tháng nhuận), Dương lịch (DD/MM), Ngày thường (để trống B). Có lời chúc dự phòng khi không đọc được bảng. Không ghi đè bảng có sẵn.

## Phát hành 47, 48, 51

Apps Script 17 và Vercel 9acab4d READY. QV_BRIDGE_47_48_51_OK, QV_LOT_SETUP_OK, QV_STOCK49_PRIVATE_MENU_OK. Không tạo giao dịch nghiệm thu trên sổ thật. Khi cần khôi phục mã, dùng 09f550d với bản 17 hoặc 7f80a18 với bản 16 sau khi kiểm tra tương thích dữ liệu. Giữ lịch sử, tồn và nhật ký. Hoàn nguyên cấu hình bằng phiên bản danh mục mới theo nhật ký mục 48 sau khi kiểm tra các lô phát sinh.

### 51. Cấp bù hàng lỗi
Nút 🎁 Cấp bù mở danh sách khách đang hoạt động kể cả chưa mua, tìm theo tên hoặc điện thoại. Giữ Cấp bù nhanh cuối danh sách. Chọn nhiều món, −/+, nhập số nguyên từ 1, tùy chọn đơn gốc khi xem lại. Chỉ trừ kho sau xác nhận. Hóa đơn dùng mẫu bán hàng với đơn giá và thành tiền 0đ, không QR. Kiểm thử cô lập đã đạt chọn món, sửa, chống trùng, PNG và mô phỏng gửi ba đích. Chờ nghiệm thu giao nhận thật. Khôi phục mã 9acab4d nếu cần, không hoàn tác sổ.

51. Xác nhận xuất bù ngay khi chỉnh số lượng, giữ Xem lại tùy chọn. Kiểm thử cô lập đạt nhập số, thiếu tồn, thay đổi tồn, bấm lặp và xác nhận trực tiếp. Khôi phục mã c00e956 nếu cần, giữ sổ kho.

52. Cho phép xuất âm khi bếp chưa kịp cập nhật. Áp dụng đơn bán, cấp bù và xuất theo định lượng. Giữ tồn chưa biết riêng, kiểm kê thực tế không âm và không dùng vượt lô đã chọn. Đã thử 0 → −2 → −7 → 3 kg, xác nhận lặp, cấp bù nhanh và nhập sản lượng khi âm. Khôi phục mã 719e6bf và Apps Script 17 khi cần, giữ sổ và kiểm tra tồn âm trước khi khôi phục.

### 53. Mẫu báo cáo kho sau khi trừ đơn

Dùng ngày giao nhận của đơn theo giờ Việt Nam, danh mục, đơn vị và số liệu thực tế. Mẫu 31/12 dưới đây chỉ minh họa bố cục. Không ghi các số này vào sổ.

- “Có” là tồn trước khi trừ các đơn trong báo cáo. “Xuất” là lượng xuất của các đơn đó. Mỗi lượt xuất chỉ tính một lần.
- Giữ tồn âm trong sổ theo mục 52. Riêng trên mẫu này, khi tồn sau xuất âm, hiển thị còn 0 và thêm cảnh báo đỏ ❗ THIẾU [số lượng thiếu] ❗ bằng trị tuyệt đối của tồn âm. Khi vừa đủ hoặc dư, bỏ cảnh báo. Thiếu dữ liệu thì ghi ⚪ Chưa xác định.
- Tách thành phẩm và nguyên liệu, giữ thứ tự dòng và ký hiệu như mẫu.

```text
KHO SAU KHI TRỪ ĐƠN 31/12

📦📦📦 KHO THÀNH PHẨM 📦📦📦

🔵 XÔI: còn 0 kg
Có 0 | Xuất 25 | ❗ THIẾU 25 ❗

🔵 THỊT KHO: còn 65 miếng
Có 105 | Xuất 40

🔵 TRỨNG ỐP: còn 0 quả
Có 30 | Xuất 35 | ❗ THIẾU 5 ❗

🔵 TRỨNG KHO: còn 6 quả
Có 26 | Xuất 20

🔵 NƯỚC THỊT: còn 22 kg
Có 28 | Xuất 6

🔵 CHẢ: còn 0 kg
Có 1 | Xuất 1

📦📦📦 KHO NGUYÊN LIỆU 📦📦📦

🔵 Trứng sống: 421 quả
🔵 Hành khô: 8 kg
🔵 Ruốc: 3 kg
```

## QUÁN VUÔNG | QUY TẮC LẬP TRÌNH VÀ KIỂM SOÁT CHẤT LƯỢNG

### I. MỤC TIÊU

Đảm bảo hệ thống hoạt động ổn định trong điều kiện sử dụng thực tế. Hạn chế tối đa tình trạng lập trình xong, triển khai xong nhưng khi sử dụng mới phát hiện lỗi, phải sửa đi sửa lại.

Áp dụng bắt buộc cho toàn bộ dự án QUÁN VUÔNG, bao gồm website, POS, Web App, kho, tài chính, Telegram BOT, Zalo BOT, API, cơ sở dữ liệu, Vercel, VPS và các thiết bị ngoại vi.

### II. 15 QUY TẮC BẮT BUỘC

#### 01. Kiểm chứng trước khi lập trình

Kiểm chứng trước khi lập trình. Kiểm thử trước khi triển khai. Nghiệm thu thực tế trước khi báo hoàn thành.

#### 02. Không giả định khả năng kỹ thuật

Không giả định API, phần cứng, hệ điều hành hoặc trình duyệt hỗ trợ một chức năng khi chưa kiểm chứng. Phải thực hiện thử nghiệm kỹ thuật nhỏ trước khi xây dựng chức năng hoàn chỉnh nếu có yếu tố chưa xác định.

#### 03. Kiểm thử tự động

Phải có kiểm thử tự động cho các nghiệp vụ quan trọng. Lưu lại bộ kiểm thử để sử dụng cho những lần cập nhật sau.

#### 04. Kiểm thử hồi quy

Sau mỗi lần sửa code, phải kiểm thử lại các chức năng cũ có liên quan. Không được sửa lỗi mới nhưng làm hỏng chức năng cũ.

#### 05. Bảo vệ nội dung đã chốt

Không tự ý thay đổi, loại bỏ hoặc đơn giản hóa chức năng đã được duyệt để xử lý lỗi.

Nếu phát hiện yêu cầu mâu thuẫn với nội dung đã chốt, phải báo lại để người dùng quyết định.

#### 06. Trung thực về kết quả kiểm thử

Nếu không có quyền truy cập thiết bị, tài khoản, API hoặc môi trường thực tế, phải báo rõ nội dung chưa kiểm thử. Không được báo hoàn thành khi chưa đủ điều kiện nghiệm thu.

#### 07. Tận dụng mã nguồn hiện có

Kiểm tra toàn bộ mã nguồn và các chức năng liên quan trước khi lập trình.

Ưu tiên tái sử dụng code, API, dữ liệu, cấu hình và quy trình hiện có. Không xây dựng chức năng trùng lặp. Không tự ý xóa code đã xây dựng.

#### 08. Kiểm thử đúng môi trường

Kiểm thử trên môi trường tương đương môi trường sử dụng thực tế, bao gồm hệ điều hành, trình duyệt, phiên bản thư viện, cấu hình, cơ sở dữ liệu, thiết bị và kết nối mạng.

Không lấy kết quả chạy thành công trên local để khẳng định sẽ chạy thành công trên Vercel hoặc VPS.

#### 09. Kiểm thử tình huống bất thường

Kiểm tra các tình huống có thể phát sinh trong thực tế:

- Mất mạng, mất điện, mất kết nối.
- API không phản hồi hoặc phản hồi chậm.
- Dữ liệu thiếu, sai hoặc trùng lặp.
- Người dùng bấm nhiều lần.
- Nhiều người thao tác đồng thời.
- Tải lại trang hoặc đóng mở ứng dụng.
- Máy in, loa hoặc thiết bị ngoại vi mất kết nối.
- Hệ thống khởi động lại giữa quá trình xử lý nghiệp vụ.

Phải đảm bảo không mất dữ liệu, không xử lý trùng và có khả năng phục hồi phù hợp.

#### 10. Kiểm thử toàn bộ luồng nghiệp vụ

Không chỉ kiểm thử từng chức năng riêng lẻ.

Phải kiểm thử xuyên suốt từ đầu vào đến kết quả cuối cùng, bao gồm dữ liệu, giao diện, API, cơ sở dữ liệu và các hệ thống liên quan.

#### 11. Xử lý nguyên nhân gốc

Khi phát hiện lỗi, phải xác định nguyên nhân gốc trước khi sửa.

Không vá lỗi tùy tiện, không che giấu lỗi, không bỏ qua lỗi và không sử dụng dữ liệu giả để báo thành công.

Sau khi sửa lỗi, bổ sung trường hợp kiểm thử tương ứng để hạn chế lỗi tái xuất hiện.

#### 12. Sao lưu và khôi phục

Trước khi thực hiện thay đổi có nguy cơ ảnh hưởng đến hệ thống hoặc dữ liệu, phải có phương án sao lưu và khôi phục.

Không tự ý xóa dữ liệu hoặc thực hiện thay đổi không thể đảo ngược khi chưa được phê duyệt.

#### 13. Nhật ký và giám sát lỗi

Tự động ghi nhận lỗi, thời gian phát sinh, chức năng liên quan và thông tin cần thiết để truy tìm nguyên nhân.

Tận dụng hệ thống Audit Log và cảnh báo hiện có. Không xây dựng thêm hệ thống trùng lặp.

Không ghi mật khẩu, API Key, token hoặc thông tin bí mật vào nhật ký.

#### 14. Kiểm thử sau khi triển khai

Sau khi deploy, phải kiểm tra trực tiếp phiên bản đang hoạt động trên Vercel, VPS hoặc môi trường triển khai tương ứng.

Kiểm tra giao diện, API, cơ sở dữ liệu, kết nối và các luồng nghiệp vụ quan trọng.

Nếu phát hiện lỗi nghiêm trọng, phải dừng phát hành hoặc thực hiện phương án khôi phục an toàn.

#### 15. Tự động chặn triển khai khi kiểm thử không đạt

Tích hợp kiểm thử tự động vào CI/CD.

Không cho phép triển khai production khi các kiểm thử bắt buộc chưa đạt.

Không tự ý vô hiệu hóa, bỏ qua hoặc sửa điều kiện kiểm thử chỉ để hệ thống báo PASS.

### III. CÁC LỖI NGHIỆP VỤ ĐẶC BIỆT NGHIÊM TRỌNG

Phải ưu tiên kiểm thử và ngăn chặn:

- Trừ kho trùng.
- Nhập kho trùng.
- Ghi nhận doanh thu trùng.
- Ghi nhận thanh toán trùng.
- Tạo đơn hàng trùng.
- In phiếu chế biến trùng.
- Sai giá bán hoặc sai định lượng.
- Khách đã thanh toán nhưng hệ thống không ghi nhận.
- Khách chưa thanh toán nhưng hệ thống báo đã thanh toán.
- Sai công nợ, doanh thu, chi phí hoặc lợi nhuận.
- Thay đổi dữ liệu hiện tại làm sai lệch dữ liệu lịch sử.
- Mất dữ liệu khi cập nhật hệ thống.
- Sai phân quyền hoặc truy cập dữ liệu giữa các điểm bán.
- Sửa chức năng mới làm hỏng chức năng cũ.

Các nghiệp vụ quan trọng phải có cơ chế chống xử lý trùng, đảm bảo tính nhất quán dữ liệu và lưu lịch sử thay đổi.

### IV. QUY TRÌNH TRIỂN KHAI

BƯỚC 01: Kiểm tra mã nguồn và hệ thống hiện có.

BƯỚC 02: Xác định yêu cầu và tiêu chí nghiệm thu.

BƯỚC 03: Kiểm chứng tính khả thi kỹ thuật.

BƯỚC 04: Lập trình phần còn thiếu.

BƯỚC 05: Kiểm thử tự động.

BƯỚC 06: Kiểm thử tích hợp.

BƯỚC 07: Kiểm thử hồi quy.

BƯỚC 08: Kiểm thử tình huống bất thường.

BƯỚC 09: Triển khai môi trường thử nghiệm.

BƯỚC 10: Kiểm thử trên thiết bị và điều kiện thực tế.

BƯỚC 11: Triển khai production khi đủ điều kiện.

BƯỚC 12: Kiểm tra lại sau khi triển khai.

BƯỚC 13: Báo cáo kết quả và nghiệm thu.

Ưu tiên tự động hóa tối đa các bước có thể thực hiện tự động. Chỉ yêu cầu người dùng tham gia khi thực sự cần thao tác vật lý, cấp quyền hoặc xác nhận nghiệp vụ.

### V. QUY ĐỊNH TRẠNG THÁI HOÀN THÀNH

- CODE DONE: Đã hoàn thành lập trình.
- BUILD PASS: Biên dịch thành công.
- TEST PASS: Kiểm thử tự động thành công.
- INTEGRATION PASS: Kiểm thử tích hợp thành công.
- REGRESSION PASS: Kiểm thử hồi quy thành công.
- REAL TEST PASS: Kiểm thử thực tế thành công.
- DEPLOY PASS: Triển khai và kiểm tra sau triển khai thành công.
- COMPLETED: Đạt toàn bộ tiêu chí nghiệm thu áp dụng cho chức năng.

Không được sử dụng trạng thái COMPLETED khi chỉ mới CODE DONE hoặc BUILD PASS.

### VI. BÁO CÁO SAU MỖI LẦN CẬP NHẬT

Báo cáo ngắn gọn:

1. Nội dung đã thực hiện.
2. Chức năng cũ được giữ nguyên.
3. Các kiểm thử đã thực hiện và kết quả.
4. Kết quả kiểm thử thực tế.
5. Kết quả kiểm tra sau triển khai.
6. Nội dung chưa kiểm thử hoặc lỗi còn tồn tại.
7. Trạng thái hoàn thành.

Không báo cáo dài dòng. Không báo thành công khi chưa có bằng chứng kiểm thử.

### VII. NGUYÊN TẮC KIẾN TRÚC GIỮ NGUYÊN

1. Dynamic Data – Dữ liệu động.
2. Dynamic Configuration – Cấu hình động.
3. Dynamic Workflow – Quy trình động.
4. Single Source of Truth – Nguồn dữ liệu thống nhất.
5. Audit Log – Nhật ký thay đổi.

Không hardcode dữ liệu kinh doanh.

Không tự ý mở rộng phạm vi V1.

Không xây dựng chức năng chưa cần sử dụng.

Không vì mục tiêu kiểm thử mà xây dựng thêm hệ thống phức tạp, gây lãng phí thời gian và tài nguyên.

### VIII. YÊU CẦU CODEX THỰC HIỆN NGAY

1. Kiểm tra file AGENTS.md hiện có.
2. Bổ sung toàn bộ quy tắc trên vào AGENTS.md, giữ nguyên những quy tắc cũ không mâu thuẫn.
3. Nếu phát hiện quy tắc mâu thuẫn, báo lại để người dùng quyết định, không tự ý loại bỏ.
4. Kiểm tra bộ kiểm thử và CI/CD hiện có.
5. Tận dụng tối đa những gì đã xây dựng.
6. Xác định những phần kiểm thử còn thiếu đối với nghiệp vụ đang sử dụng.
7. Bổ sung theo từng chức năng thực tế, không mở rộng lan man.
8. Thiết lập cơ chế tự động chặn triển khai khi kiểm thử bắt buộc không đạt.
9. Áp dụng bộ quy tắc này cho mọi lần lập trình, sửa lỗi và triển khai tiếp theo.

### NGUYÊN TẮC CUỐI CÙNG

Không chạy theo số lượng chức năng.

Không chạy theo tốc độ viết code mà bỏ qua chất lượng.

Không để người dùng trở thành người phát hiện lỗi đầu tiên trong quá trình vận hành.

Ưu tiên hệ thống đơn giản, ổn định, tự động, dễ bảo trì và sử dụng được trong thực tế.

KIỂM CHỨNG TRƯỚC – LẬP TRÌNH SAU – KIỂM THỬ ĐẦY ĐỦ – NGHIỆM THU THỰC TẾ.

### 54. POS V1

- 54.01 Đã đối chiếu tài liệu và hệ thống tại docs/pos-v1/01-audit.md. Chờ chốt phạm vi chuyển chế biến, mã CC, điểm bán và tài khoản nhận tiền.
- 54.02 Mẫu điện thoại tách biệt server/pos/preview.html, tạo HTML mẫu bằng node scripts/test-pos-preview.mjs /tmp/pos.html. Chưa nối sổ. Dữ liệu thử chỉ dùng trong bài kiểm thử. Chưa duyệt bố cục cuối.
- 54.03 Chờ phân quyền điểm bán, API đơn và thanh toán, đối chiếu ACB và MONA thực tế, kho và tài chính. Không dùng quyền admin thay cho nhân viên.
- 54.04 Chờ thử thiết bị thật cho màn hình khách, loa và máy in, hồi quy, staging và nghiệm thu. Không phát hành Production trước nghiệm thu. Có thể bỏ bản mẫu bằng cách quay về 848fc6b, không có thay đổi dữ liệu.

54.03 Giữ luồng đặt trước website. POS và QR tại bàn trừ kho khi chuyển chế biến. Giữ cách đánh số hóa đơn. Chỉ thay tiền tố hiển thị theo điểm bán trên hóa đơn và danh sách đơn mới. Cơ sở chưa cấu hình dùng QV. Lưu giờ tạo hóa đơn theo giờ Việt Nam cùng tiền tố lúc phát hành, hiển thị HH:mm sau ngày đặt. Giữ nguyên số tra cứu, nội dung chuyển khoản, QR, đối soát MONA và hóa đơn cũ. Chưa có ánh xạ tiền tố cụ thể. Đã thử mô phỏng Apps Script và A5. Chưa phát hành. Khôi phục mã mẫu 32339ef nếu cần.

54.03 POS · Đã duyệt dùng chung quỹ thu ACB, QR do website tạo, MONA xác thực báo có. Giữ doanh thu và xuất kho tại nơi bán. Giao dịch thu hộ có saleBranch, hạch toán tiền về quỹ đúng một lần. Chưa bật Production.
- Mã thử nghiệm /pos dùng phiên website, QV_POS_CONFIG gồm branch, operators (username, role cấp rõ ràng), phone, address của điểm bán và tables (id, label). Chỉ bán ở kho hiện hành cùng branch. QV_MONA_SHARED_ACB=true để cho phép thu hộ sau nghiệm thu. Chưa cho phép tự nhận tiền từ ảnh hoặc client.
- Đã kiểm thử cô lập scripts/test-pos-live.mjs, test-pos-preview, test-mona-income và test-google-bridge. Còn kiểm thử staging, thiết bị thật, quyền nhân viên, đồng bộ hóa đơn, báo có thật, xử lý hủy và hoàn kho. Chưa dùng dữ liệu mẫu để tạo giao dịch thật.
- Triển khai cần sao lưu Apps Script, cấu hình và sổ trước. Khi cần dừng, tắt truy cập POS bằng cách gỡ QV_POS_CONFIG, giữ xử lý báo có cho đơn đang chờ và đối chiếu trước khi khôi phục. Không xóa lịch sử.

54.03 Cấu hình đã lưu trên Vercel Production, chờ triển khai. QV_POS_CONFIG đặt ownerOnly=true và branchSource=stock. Chỉ tài khoản admin khớp QV_FINANCE11_OWNER được bán tại kho hiện hành. Địa chỉ và điện thoại lấy từ cấu hình. Chưa cấp nhân viên, chưa cấu hình bàn. QV_MONA_SHARED_ACB đã lưu. Cần thử trên sổ riêng và kiểm tra cơ sở trước phát hành. Muốn dừng POS thì gỡ cấu hình POS và triển khai lại, không ngắt đối soát đơn đang chờ.
