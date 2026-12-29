# Sao lưu và khôi phục QUÁN VUÔNG

Lịch /api/monthly-archive chạy hằng ngày lúc 17 giờ UTC, tương ứng 0 giờ ngày kế tiếp tại Việt Nam. Đây là giờ đặt lịch. Xem giờ chạy thực tế trong nhật ký. Chỉ tác vụ có CRON_SECRET được gọi. Bản tham chiếu mới cần triển khai đồng bộ với Apps Script.

## Phạm vi

Bản sao Drive chứa sổ Google Sheets. Đối chiếu giá trị, công thức, tên trang và vùng có tên, bao gồm dấu chống ghi trùng. Không bao gồm Script Properties, khóa Vercel, các tệp hóa đơn rời và PostgreSQL. Không công bố liên kết Drive. QV_COPY_INDEX trong Script Properties trỏ tới bản gần nhất đã đối chiếu. Kiểm tra bản ghi backup trong QV_AUDIT và trạng thái /hethong. Cảnh báo qua Telegram riêng chỉ hoạt động khi tác vụ chạy và bot gửi được tin.

## Diễn tập tách biệt

1. Dùng tài khoản chủ kiểm tra quyền riêng tư và lấy mã bản sao từ QV_COPY_INDEX. Dùng bản sao mới trong thư mục riêng để diễn tập. Giữ nguyên bản gốc và bản lưu.
2. So workbookManifest của bản phục hồi với digest lúc sao lưu. Dừng nếu sai, nếu thiếu vùng có tên hoặc thiếu dữ liệu. Công thức biến động có thể làm thay đổi giá trị.
3. Trong môi trường cách ly không có kênh gửi, kiểm tra tổng số đơn, tồn kho, quỹ, phải thu và phải trả theo cơ sở. Đối chiếu giao dịch cuối ngày với QV_AUDIT. Không sử dụng khóa Production trong môi trường thử.
4. Trước khi phục hồi thật cần tạm ngừng ghi, lưu trạng thái hiện tại, đối soát và chuyển tiếp các giao dịch sau thời điểm sao lưu. Chỉ chuyển nguồn sau khi được phép. Giữ nguồn cũ để quay lại nếu số dư không khớp.

## Supabase

Kiểm tra riêng sự tồn tại, thời gian lưu và khả năng khôi phục bản sao PostgreSQL trước nghiệm thu. Khôi phục vào dự án cô lập và kiểm thử quyền trên qv_private, không tái sử dụng phiên đăng nhập cũ. Không sao chép mã băm mật khẩu sang Sheets.

Supabase Advisor cảnh báo quyền EXECUTE của anon và authenticated trên public.rls_auto_enable(). Hàm trả về event_trigger và đã gắn với sự kiện. Khi duyệt thay đổi Production, lưu ACL gốc rồi thu hồi EXECUTE của PUBLIC, anon, authenticated trên riêng hàm này. Kiểm tra lại quyền hiệu lực và cơ chế tự bật RLS. Không xóa hoặc vô hiệu hóa trigger.
