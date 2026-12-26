# QUANVUONG.ONLINE — bản chuẩn bị triển khai

- public/: website thương hiệu đã duyệt, có đầy đủ ảnh và logo; cấu hình Vercel xuất riêng thư mục này.
- backend-reference/: mã quản trị hiện tại (Cloudflare Worker và D1), mã kiểm thử, schema. Đây là mã tham chiếu để chuyển đổi backend; chưa phải API Vercel.
- Không chứa mật khẩu tài khoản người dùng, dữ liệu nghiệp vụ, bản sao database, hoặc khóa API. Các biến bí mật phải được cấu hình riêng trên môi trường máy chủ.
- Đã chuyển bộ xác thực quản trị sang PostgreSQL Supabase. Phần tài khoản khách hàng, đơn hàng, tồn kho, Google Sheets, Telegram và hóa đơn vẫn là tính năng chưa triển khai. Không sử dụng bản này để nhận đơn thật.
- Chỉ phát hành chính thức sau khi kiểm thử và xác nhận gói Vercel phù hợp cho kinh doanh.

## Đăng nhập nội bộ
- /dang-nhap, /quan-tri, /doi-mat-khau, /dang-xuat do Vercel Functions xử lý. Backend chỉ bật khi Supabase PostgreSQL đã áp dụng server/schema.sql và môi trường POSTGRES_URL, QV_SEED_SALT, QV_SEED_HASH, QV_PASSWORD_PEPPER. Schema riêng qv_private không cấp quyền Data API. Không lưu bí mật trong GitHub.
