# Kế hoạch vận hành website bán đồ uống TwoChickens

**Phiên bản 1.0** · 21/11/2026  
Bản kế hoạch triển khai giai đoạn website. Tham chiếu menu và giao diện trong [Kế hoạch website AutoSell AI](./AutoSell_AI_Ke_Hoach_Web_Ban_Do_Uong.md).

## 1. Mục tiêu và phạm vi

Đưa TwoChickens lên web để khách tự chọn đồ uống trên điện thoại, gửi đơn cho quán xác nhận và nhận tại quầy. Người bán dùng một màn hình để duyệt đơn, theo dõi pha chế, xem tồn và ghi nhận tiền đã thu. AI được triển khai ở giai đoạn riêng sau khi luồng web này vận hành ổn định.

**Mô hình MVP đề xuất:** Một quán, một điểm nhận, khách đặt không cần tài khoản và thanh toán bằng tiền mặt tại quầy. Nhân viên chỉ ghi nhận đã thu tiền sau khi nhận tiền thực tế và giao đồ.

| Người dùng | Việc cần làm trong MVP |
|---|---|
| Khách | Xem menu, chọn size/đường/đá, chỉnh giỏ, gửi đơn, theo dõi trạng thái và xuất trình mã khi nhận. |
| Nhân viên | Đăng nhập, xác nhận hoặc từ chối đơn, cập nhật pha chế, ghi nhận đã thu tiền và giao đồ. |
| Chủ quán | Làm được các thao tác của nhân viên, quản lý menu và tồn kho, bật/tạm dừng nhận đơn và xem tổng tiền đã thu trong ngày. |

Sau khi MVP được nghiệm thu, có thể ưu tiên khuyến mãi, thông báo ngoài trang web, thanh toán trực tuyến và giao hàng theo nhu cầu của quán.

## 2. Các màn hình cần xây

| Trang | Nội dung cần có |
|---|---|
| `/shop/quan-ha` | Tên và địa chỉ quán, giờ tham khảo, trạng thái nhận đơn, tìm món, nhóm đồ uống, ảnh, giá và trạng thái còn/hết. Bấm món để chọn tùy chọn và số lượng. |
| `/cart` | Giỏ hàng, tăng giảm số ly, sửa tùy chọn, nhập tên nhận đồ và ghi chú ngắn nếu cần. Hiển thị tổng mới nhất và nút **Gửi đơn cho quán**. |
| `/track/[orderId]` | Mã nhận đồ, danh sách món, tổng tiền, điểm nhận và tiến trình đơn. Tự cập nhật khi mở trang. Hiện lý do nếu quán từ chối hoặc hủy. |
| `/login` | Đăng nhập khu vực người bán rồi chuyển vào hộp đơn. |
| `/inbox` | Hàng đợi đơn mới, đang pha và chờ giao. Mỗi đơn có số ly, tùy chọn, ghi chú, tổng tiền, mã nhận và nút tương ứng với trạng thái. |
| `/orders` | Lịch sử đơn có bộ lọc theo ngày, trạng thái và mã nhận. Chủ quán xem số đơn đã giao và tổng tiền đã thu theo ngày. |
| `/products` | Chủ quán thêm, sửa hoặc ẩn món, chỉnh giá và tùy chọn, cập nhật số ly khả dụng. Nhân viên xem danh mục và tồn. |
| `/settings/store` | Chủ quán chỉnh tên, địa chỉ, giờ tham khảo và bật hoặc tạm dừng nhận đơn mới. |

Trang khách ưu tiên thao tác một tay trên điện thoại. Nút **Xem giỏ** cố định ở đáy khi có món. Inbox dùng hai cột trên desktop và mở chi tiết đơn khi chạm trên điện thoại. Giữ bảng màu TwoChickens với nền kem `#FFFCF6`, thẻ trắng, bạc hà `#DDF6EC`, vàng chanh nhạt `#FFF2C9`, cam đào nhạt `#FFE8D8` và nút chính xanh teal `#086B5D` chữ trắng. Nhãn trạng thái luôn có chữ, kể cả trên màn hình nhỏ.

## 3. Luồng đặt và giao đồ

1. Khách chọn món và tùy chọn, xem tổng, nhập tên nhận đồ rồi bấm **Gửi đơn cho quán**. Backend kiểm tra quán đang nhận đơn, món đang bán, tùy chọn, giá và số lượng khả dụng.
2. Khi gửi thành công, khách thấy mã nhận và trạng thái **Chờ quán xác nhận**. Inbox hiện đơn mới. Khách có thể tải lại trang để theo dõi từ cùng trình duyệt.
3. Nhân viên xem đơn và bấm **Xác nhận** nếu có thể phục vụ. Nếu từ chối, nhân viên chọn hoặc nhập lý do. Khi xác nhận, hệ thống kiểm tra lại tồn và dành số ly cho đơn.
4. Nhân viên bấm **Bắt đầu pha** trước khi pha và **Sẵn sàng nhận** khi hoàn thành. Trang khách hiển thị **Có thể đến lấy** kèm địa chỉ và mã nhận.
5. Tại quầy, nhân viên đối chiếu mã nhận, thu đủ tiền, giao đồ rồi bấm **Đã thu tiền và giao đồ**. Hệ thống lưu người thực hiện, số tiền và thời điểm trong cùng giao dịch.

| Trạng thái | Nhãn khách thấy | Hành động tiếp theo |
|---|---|---|
| `PENDING_CONFIRMATION` | Chờ quán xác nhận | Xác nhận hoặc từ chối. |
| `CONFIRMED` | Quán đã xác nhận | Bắt đầu pha hoặc hủy có lý do. |
| `PREPARING` | Đang pha chế | Đánh dấu sẵn sàng hoặc hủy có lý do. |
| `READY` | Có thể đến lấy | Ghi nhận đã thu tiền và giao đồ hoặc hủy có lý do. |
| `COMPLETED` | Đã giao · Đã thanh toán | Kết thúc và lưu vào lịch sử thu tiền. |
| `CANCELLED` | Đơn đã hủy | Kết thúc và hiển thị lý do cho khách. |

Trạng thái **Tạm dừng nhận đơn** áp dụng cho đơn mới. Quán vẫn tiếp tục xử lý các đơn đã gửi. Khi khách đang xem giỏ mà quán tạm dừng, giữ giỏ và giải thích trên màn hình vì sao chưa thể gửi.

## 4. Quy tắc menu, giá và tồn kho

- Dùng 8 món mẫu của TwoChickens. Size M là mặc định, size L cộng 5.000 ₫ mỗi ly. Mức đường và đá chỉ hiện ở món có hỗ trợ. Mỗi tổ hợp tùy chọn là một dòng giỏ riêng.
- Backend tính tổng theo giá và tùy chọn từ dữ liệu cửa hàng. Trang giỏ lấy báo giá trước khi gửi. Nếu giá đổi trong lúc khách đặt, trả báo giá mới và yêu cầu xác nhận lại. Dùng số nguyên VND.
- Lưu tên món, tùy chọn và giá từng dòng khi tạo đơn. Chủ quán đổi giá sau đó thì giá mới áp dụng cho đơn mới. Nếu quán cần đổi món trên đơn đã gửi, báo lý do, hủy đơn và hướng dẫn khách đặt lại.
- Tồn kho tính theo số ly của một SKU. Khi xác nhận, khóa đơn và các dòng tồn liên quan trong một giao dịch, cộng số ly theo SKU rồi trừ tồn khả dụng. Nếu hai đơn tranh ly cuối, chỉ đơn đủ tồn được xác nhận. Đơn còn lại vẫn chờ xử lý với cảnh báo.
- Hủy khi chờ xác nhận chưa ảnh hưởng tồn. Hủy sau xác nhận và trước khi bắt đầu pha sẽ hoàn số ly đã dành đúng một lần. Khi đã bắt đầu pha, hủy đơn giữ nguyên lượng đã trừ. Chủ quán có thể điều chỉnh lại theo số ly thực tế với lý do lưu trong lịch sử.
- Món hết hàng vẫn hiện trong menu với nhãn **Hết hàng**. Món đã ẩn không còn xuất hiện để đặt. Nếu món hết hoặc bị ẩn sau khi thêm vào giỏ, backend đánh dấu dòng cần sửa khi báo giá hoặc gửi đơn.
- Tổng thu trong ngày lấy từ các lần giao đã ghi nhận thu tiền, theo múi giờ `Asia/Ho_Chi_Minh`. Mỗi đơn chỉ có một lần thu tiền. Các lần bấm lại hoặc thử lại do lỗi mạng trả kết quả đã lưu.

**Đơn kiểm thử:** 2 trà sữa trân châu size M ít ngọt và 1 trà đào size M. Tổng **102.000 ₫**, cần trừ 2 ly trà sữa trân châu và 1 ly trà đào khi duyệt. Trà vải trong dữ liệu mẫu có tồn bằng 0.

## 5. Kiến trúc và dữ liệu

Dùng **Next.js + TypeScript + Tailwind CSS + PostgreSQL**, quản lý schema bằng Drizzle và chạy bản triển khai qua Docker Compose. Giao diện gọi API, còn service nghiệp vụ quyết định báo giá, quyền, tồn kho và chuyển trạng thái. Inbox và trang theo dõi dùng tải trạng thái định kỳ khi đang mở và tải ngay sau thao tác.

| Dữ liệu | Trường và quy tắc chính |
|---|---|
| `stores`, `users` | Cấu hình quán, trạng thái nhận đơn và tài khoản Owner/Staff theo cửa hàng. |
| `products`, `product_option_groups`, `product_options`, `inventory` | SKU, nhóm món, giá, tùy chọn, trạng thái bán và số ly khả dụng. Tồn có ràng buộc số nguyên không âm. |
| `guest_sessions` | Phiên khách định danh bằng cookie có hạn. Server lưu hash của mã phiên và dùng phiên để giới hạn quyền truy cập đơn. |
| `orders`, `order_items` | Tên nhận đồ, mã nhận duy nhất trong cửa hàng, phiên khách, trạng thái, tiền, phiên bản, thời điểm và dữ liệu món tại lúc đặt. |
| `order_events`, `inventory_movements` | Lịch sử chuyển trạng thái, lý do hủy, trừ/hoàn/điều chỉnh tồn và người thao tác. |
| `payments` | Số tiền thực thu tại quầy, cách thu, `paid_at` và nhân viên thu. Duy nhất theo đơn. |

### Nhóm API

| Nhóm | Endpoint dự kiến |
|---|---|
| Khách | `GET /api/shop/{slug}/menu`, `POST /api/shop/{slug}/quote`, `POST /api/shop/{slug}/orders`, `GET /api/shop/{slug}/orders/{id}` |
| Đăng nhập | `POST /api/auth/login`, `POST /api/auth/logout` |
| Xử lý đơn | `GET /api/inbox`, `GET /api/orders`, `GET /api/orders/{id}`, `POST /api/orders/{id}/transition` |
| Quản trị | `GET /api/products`, `POST /api/products`, `PATCH /api/products/{id}`, `POST /api/products/{id}/stock-adjustments`, `PATCH /api/store/settings` |
| Đối soát | `GET /api/reports/daily` |

- Tạo đơn dùng khóa chống trùng để khách bấm gửi lại sau lỗi mạng mà không tạo đơn thứ hai. Cập nhật đơn từ inbox kiểm tra phiên bản và trạng thái hiện tại. Nếu hai người xử lý cùng lúc, giao diện nạp đơn mới nhất khi gặp xung đột.
- Backend xác thực vai trò cho từng thao tác quản trị. API khách chỉ trả đơn thuộc phiên đang mở. Mã nhận đồ dùng để đối chiếu tại quầy. Quyền xem chi tiết đơn được kiểm tra qua phiên.
- Dùng cookie bảo mật qua HTTPS và kiểm tra nguồn yêu cầu cho thao tác ghi. Giới hạn tần suất tạo đơn và đăng nhập. Tách dữ liệu mẫu khỏi dữ liệu vận hành. Thiết lập sao lưu PostgreSQL, hướng dẫn khôi phục và ghi log lỗi với mã yêu cầu.

## 6. Kế hoạch thực hiện

Ước tính **5 giai đoạn trong 10 ngày làm việc** cho nhóm 2–3 người. Ưu tiên hoàn thành luồng từ menu tới giao đồ trước khi mở rộng màn hình quản trị.

| Giai đoạn | Thời gian | Đầu việc và đầu ra |
|---|---|---|
| **1. Nền tảng và menu** | Ngày 1–2 | Khởi tạo repo, cơ sở dữ liệu, seed 8 món, bố cục mobile và bảng màu. Khách xem được menu từ dữ liệu thật. |
| **2. Giỏ và gửi đơn** | Ngày 3–4 | Chọn tùy chọn, báo giá, nhập tên nhận, gửi đơn, tạo mã nhận và trang theo dõi. Đơn mẫu 102.000 ₫ tạo được và giữ đúng sau khi tải lại. |
| **3. Hộp đơn và giao tại quầy** | Ngày 5–6 | Đăng nhập, inbox, xác nhận và xử lý tồn, pha chế, sẵn sàng, thu tiền và giao đồ. Chạy hoàn chỉnh một đơn trên hai thiết bị. |
| **4. Vận hành cửa hàng** | Ngày 7–8 | Quản lý món và tồn, tạm dừng nhận đơn, lịch sử, đối soát trong ngày và triển khai HTTPS. Chủ quán cập nhật tồn và menu từ giao diện. |
| **5. Kiểm thử và bàn giao** | Ngày 9–10 | Kiểm thử theo phiên, ca hết hàng, tranh tồn, ghi nhận thu tiền lặp và sao lưu. Chạy thử tại quầy và bàn giao tài khoản cùng hướng dẫn. |

Phân công đề xuất: một người làm dữ liệu, API và triển khai, một người làm cửa hàng và quy trình giỏ, người thứ ba nếu có phụ trách inbox, kiểm thử và chạy thử với quán. **Mốc quan trọng là cuối ngày 6**, khi đã đi được từ khách gửi đơn đến nhân viên ghi nhận thu tiền và giao đồ.

## 7. Nghiệm thu và bàn giao

- [ ] Khách đặt đơn trên điện thoại, sửa giỏ trước khi gửi, thấy tổng 102.000 ₫ ở giỏ, trang theo dõi, inbox và lịch sử.
- [ ] Nhân viên nhìn thấy đơn mới, xác nhận, pha chế, cập nhật sẵn sàng và ghi nhận giao đồ. Khách thấy các thay đổi khi mở trang theo dõi.
- [ ] Bấm gửi hai lần chỉ tạo một đơn. Hai nhân viên duyệt đơn tranh ly cuối chỉ có một lần xác nhận hợp lệ. Hủy trước khi pha hoàn tồn một lần. Hủy sau khi pha giữ đúng số ly đã trừ.
- [ ] Thay đổi giá trước khi khách gửi tạo báo giá mới. Đơn đã gửi giữ đúng giá đã chốt. Quán tạm dừng nhận đơn thì khách vẫn giữ được giỏ.
- [ ] Người xem ở phiên khác không đọc được đơn. Staff không thay giá hoặc tồn. Trang khách hiển thị nhãn trạng thái và nút rõ trên màn hình nhỏ.
- [ ] Ghi nhận thu tiền hai lần vẫn chỉ tạo một giao dịch. Số đơn và tổng thu theo ngày khớp với lịch sử đã giao.
- [ ] Có địa chỉ web HTTPS, tài khoản Owner/Staff, hướng dẫn chạy và triển khai, dữ liệu mẫu, quy trình sao lưu/khôi phục và checklist mở ca, nhận đơn, đóng ca.

**Bàn giao chạy thử:** Chủ quán dùng một điện thoại để đặt đơn và một thiết bị khác để xử lý đơn trong inbox. Chạy đủ ba tình huống gồm một đơn thành công, một đơn có món hết và một đơn hủy trước khi pha. Dùng kết quả chạy thử để xác nhận menu, giá, trạng thái và số tồn có thể dùng trong ca bán.
