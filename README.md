# QUANVUONG.ONLINE — bản chuẩn bị triển khai

- public/: website thương hiệu đã duyệt, có đầy đủ ảnh và logo; cấu hình Vercel xuất riêng thư mục này.
- backend-reference/: mã quản trị hiện tại (Cloudflare Worker và D1), mã kiểm thử, schema. Đây là mã tham chiếu để chuyển đổi backend; chưa phải API Vercel.
- Không chứa mật khẩu tài khoản người dùng, dữ liệu nghiệp vụ, bản sao database, hoặc khóa API. Các biến bí mật phải được cấu hình riêng trên môi trường máy chủ.
- Chưa chuyển backend sang cơ sở dữ liệu bền vững tương thích Vercel; chưa chuyển tài khoản sang môi trường mới, chưa kết nối Google Sheets, Telegram hoặc phát hành hóa đơn. Không sử dụng bản này để nhận đơn thật.
- Chỉ phát hành chính thức sau khi kiểm thử và xác nhận gói Vercel phù hợp cho kinh doanh.

## Đăng nhập nội bộ
- /dang-nhap, /quan-tri, /doi-mat-khau, /dang-xuat do Vercel Functions xử lý. Backend chỉ bật khi có Neon PostgreSQL đã áp dụng server/schema.sql và môi trường DATABASE_URL, QV_SEED_SALT, QV_SEED_HASH, QV_PASSWORD_PEPPER. Chưa kết nối DB thật; giao diện chủ động khóa form. Không lưu bí mật trong GitHub.
