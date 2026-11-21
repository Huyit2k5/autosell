# Kế hoạch xây dựng website bán đồ uống AutoSell AI

**TwoChickens** · Phiên bản 1.0 · 21/11/2026

Dành cho nhóm phát triển, thiết kế và kiểm thử. Dựa trên [Kế hoạch dự án AutoSell AI v2](./AutoSell_AI_Ke_Hoach_Du_An_v2.md).

## 1. Mục tiêu sản phẩm

Xây dựng một website đặt đồ uống mang đi cho một cửa hàng. Khách mở link trên điện thoại, chọn món từ menu hoặc nhắn tin bằng tiếng Việt. AutoSell AI hiểu yêu cầu, kiểm tra tùy chọn, tồn kho và khuyến mãi, rồi chuẩn bị đơn nháp. Chủ quán xem đơn, xác nhận và theo dõi từ lúc chờ thanh toán đến khi khách nhận đồ.

**Khách chọn món hoặc nhắn tin → quán duyệt đơn → khách thanh toán mô phỏng → quán chuẩn bị và giao tại quầy.**

### Người dùng

| Người dùng | Việc cần làm | Màn hình chính |
|---|---|---|
| Khách mua mang đi | Xem menu, chỉnh size/đường/đá, nhắn đặt món, theo dõi đơn và lấy mã nhận đồ | Cửa hàng, chat, thanh toán |
| Chủ quán | Kiểm tra đơn, xác nhận, kiểm soát món hết hàng và theo dõi doanh thu | Đơn chờ duyệt, đơn hàng, sản phẩm |
| Nhân viên được cấp quyền | Duyệt đơn hoặc đánh dấu sẵn sàng và đã giao | Đơn chờ duyệt, đơn hàng |

Owner có toàn quyền vận hành trong cửa hàng. Staff được cấp quyền duyệt và xử lý giao đồ theo tài khoản. Dữ liệu demo có sẵn một tài khoản Owner và một tài khoản Staff để kiểm thử.

### Phạm vi phát hành

| Mức | Phạm vi |
|---|---|
| **P0 — MVP** | Một cửa hàng và một điểm nhận. Khách xem menu, chọn tùy chọn, đặt qua chat hoặc giỏ, thanh toán bằng QR/link mô phỏng và theo dõi đến khi nhận đồ. Người bán duyệt đơn, tra đơn và kho, dùng trợ lý tạo nháp và xem nhật ký. Bản demo HTTPS có dữ liệu mẫu. |
| **P1 — Sau khi P0 chạy ổn** | Sửa giá và tồn kho từ giao diện quản trị, cấu hình khuyến mãi, báo cáo doanh thu trong ngày và hỏi doanh thu bằng chat, gợi ý theo ngân sách. |
| **P2 — Sau bản thi** | Nhiều cửa hàng, giao hàng, tài khoản khách, tích điểm, kết nối Zalo/Messenger và thanh toán thật khi có quyền tích hợp. |

Danh mục bản này tập trung vào đồ uống. Thông tin địa chỉ, giờ mở cửa và tên cửa hàng là dữ liệu cấu hình. Bản demo dùng cửa hàng mẫu và QR dẫn đến trang thanh toán thử.

## 2. Menu, tùy chọn và giá mẫu

| SKU | Nhóm | Món | Giá size M | Tồn đầu kỳ | Tùy chọn |
|---|---|---|---:|---:|---|
| TS01 | Trà sữa | Trà sữa trân châu | 35.000 ₫ | 30 | Size, đường, đá |
| TS02 | Trà sữa | Trà sữa ô long | 38.000 ₫ | 20 | Size, đường, đá |
| TC01 | Trà trái cây | Trà đào | 32.000 ₫ | 25 | Size, đường, đá |
| TC02 | Trà trái cây | Trà vải | 34.000 ₫ | 0 | Size, đường, đá |
| CF01 | Cà phê | Cà phê sữa | 28.000 ₫ | 20 | Size, đá |
| CF02 | Cà phê | Bạc xỉu | 32.000 ₫ | 15 | Size, đá |
| MT01 | Matcha | Matcha latte | 42.000 ₫ | 12 | Size, đường, đá |
| NC01 | Nước ép | Nước cam | 35.000 ₫ | 15 | Size, đá |

- **Size M** là mặc định. **Size L** cộng 5.000 ₫ cho mỗi ly.
- Mức **đường** mặc định là bình thường. Món hỗ trợ có thêm lựa chọn ít ngọt và không đường. Mức **đá** mặc định là bình thường, có thêm ít đá và không đá.
- Giao diện chỉ hiện tùy chọn hợp lệ của từng món. Chat xác nhận lại nếu khách yêu cầu tùy chọn mà món chưa hỗ trợ. Các ly cùng món nhưng khác size, đường hoặc đá là các dòng riêng.
- **Tồn kho** đếm theo ly của SKU. Các tùy chọn cùng dùng số tồn của món. Nếu một đơn có nhiều dòng cùng SKU, backend cộng số ly trước khi kiểm tra tồn.
- Mã **`DEMO10`** giảm cố định 10.000 ₫ cho đơn từ 100.000 ₫ trước giảm, tính cả phụ thu, áp dụng một lần mỗi đơn và trong thời gian hiệu lực. Seed tạo khoảng hiệu lực phù hợp với buổi demo.
- Tiền dòng = (giá món + phụ thu tùy chọn) × số lượng. Tiền hàng = tổng các dòng. Tổng phải trả = tiền hàng trừ giảm giá hợp lệ. Backend dùng số nguyên VND và tính lại khi tạo, sửa hoặc xác nhận đơn.

Đơn mẫu gồm 2 trà sữa trân châu size M ít ngọt và 1 trà đào size M, tổng 102.000 ₫. Áp `DEMO10` còn **92.000 ₫**. Trà vải hết hàng để thử ca gợi ý thay thế.

## 3. Cấu trúc website và giao diện

| URL | Người dùng | Nội dung và thao tác chính |
|---|---|---|
| `/` | Khách | Chuyển đến `/shop/quan-ha` để mở menu ngay. |
| `/shop/[storeSlug]` | Khách | Tên quán, điểm nhận, menu theo nhóm, tìm món, thêm món, giỏ, chat, thẻ trạng thái và mã nhận đồ. |
| `/pay/[paymentId]` | Khách | Mã đơn, số tiền, thời hạn, QR/link demo và nút **Mô phỏng thanh toán**. Có trang kết quả cho thành công, thất bại và hết hạn. |
| `/login` | Người bán | Đăng nhập bằng tài khoản demo rồi chuyển vào hộp đơn. |
| `/inbox` | Người bán | Trang mặc định. Danh sách đơn chờ, tin nhắn gốc nếu có, chi tiết món và tiền, cảnh báo, nút **Xác nhận và gửi QR**, **Sửa**, **Hủy**. |
| `/orders` và `/orders/[id]` | Người bán | Lọc theo trạng thái, xem lịch sử, thử lại yêu cầu thanh toán, đánh dấu sẵn sàng và đã giao. |
| `/products` | Người bán | Danh sách sản phẩm, giá, số ly còn, tùy chọn và trạng thái. P1 bổ sung biểu mẫu chỉnh sửa. |
| `/assistant` | Người bán | Chat để tạo nháp từ đơn gọi điện hoặc tra trạng thái. Xem nhật ký nghiệp vụ của agent và mở chi tiết đơn để xác nhận. |

### Giao diện khách hàng

- Ưu tiên điện thoại. Phần đầu hiển thị tên quán và điểm nhận đồ. Menu chia nhóm, mỗi thẻ có ảnh món, tên, giá và nút thêm. Món hết hàng có nhãn **Hết hàng** và nút thêm bị vô hiệu.
- Khi thêm món, mở bảng tùy chọn size, đường, đá và số lượng. Giá dự kiến đổi theo tùy chọn. Nút **Xem giỏ** cố định ở đáy khi giỏ có món.
- **Đặt qua chat** mở hội thoại toàn màn hình trên điện thoại. Hiển thị thẻ món, câu hỏi làm rõ và tóm tắt đơn từ dữ liệu backend. Trạng thái đang xử lý, lỗi mạng và nút thử lại xuất hiện ngay trong hội thoại.
- Sau khi gửi đơn, dùng một thẻ trạng thái xuyên suốt với mã đơn, tiền và thao tác phù hợp. Khi quán đánh dấu sẵn sàng, thẻ hiển thị **Có thể đến lấy** cùng địa điểm và mã nhận đồ.

### Giao diện người bán

- Desktop dùng hai cột ở inbox. Danh sách bên trái có mã đơn, nguồn, giờ tạo, tổng tiền và cảnh báo. Bên phải hiển thị chi tiết, tin nhắn liên quan, các bước AI đã thực hiện và nút xử lý. Trên điện thoại, chạm vào đơn để mở trang chi tiết.
- Nút xác nhận hiển thị tổng tiền đang duyệt và có trạng thái đang xử lý. Nếu đơn vừa đổi món hoặc giá, nạp phiên bản mới, chỉ rõ phần thay đổi và yêu cầu duyệt lại.
- Đơn mới, hết hàng, thanh toán lỗi và có thể nhận đồ đều có nhãn chữ. Trạng thái dùng màu kèm văn bản. Hỗ trợ thao tác bàn phím, nhãn trường nhập rõ và thông báo lỗi ngay cạnh trường cần sửa.
- Định dạng tiền theo `vi-VN`.

### Bảng màu TwoChickens

Dùng nền **kem sáng**, thẻ **trắng** và các mảng **bạc hà**, **vàng chanh nhạt**, **cam đào nhạt** để tạo cảm giác tươi mát. Dùng xanh teal đậm cho nút chính và chữ xanh than cho nội dung. Hai giao diện dùng chung bảng màu để khách và người bán nhận ra cùng một trạng thái đơn.

| Thành phần | Mã màu | Cách dùng |
|---|---|---|
| Nền trang `--color-page` | `#FFFCF6` | Nền kem cho menu, giỏ và khu vực người bán. |
| Nền thẻ `--color-surface` | `#FFFFFF` | Thẻ món, ô nhập, hộp thoại, chi tiết đơn và nền QR. |
| Chữ chính `--color-text` | `#18332D` | Tiêu đề, tên món, giá và tổng tiền. |
| Chữ phụ `--color-text-muted` | `#47615A` | Mô tả món, thời gian, thông tin hỗ trợ và chữ trong ô nhập. |
| Nút chính `--color-primary` | `#086B5D` | Nút **Xem giỏ**, **Gửi quán xác nhận** và **Xác nhận và gửi QR** có chữ trắng. Khi rê chuột dùng `#055347`. |
| Bạc hà `--color-mint` | `#DDF6EC` | Nền cho tab đang chọn, lựa chọn size/đường/đá và tin nhắn khách. Dùng chữ `#086B5D` hoặc `#18332D`. |
| Vàng chanh `--color-lemon` | `#FFF2C9` | Nền khu vực giới thiệu quán hoặc ưu đãi `DEMO10`, dùng chữ `#18332D`. |
| Cam đào `--color-peach` | `#FFE8D8` | Nền cụm giới thiệu trà trái cây hoặc điểm nhấn quanh ảnh món. Dùng chữ `#18332D` nếu có nội dung trên nền màu. |
| Đường phân cách `--color-divider` | `#D7E7E0` | Đường kẻ giữa các dòng đơn và viền thẻ trang trí. |
| Viền ô nhập `--color-input-border` | `#6C8A80` | Viền ô tìm món, mã ưu đãi và vùng nhập chat. Khi có focus, dùng viền teal rõ, dày 2 px. |

**Áp dụng theo màn hình**

- **Cửa hàng:** Nền kem, ảnh đồ uống trên thẻ trắng, đầu trang vàng chanh nhạt. Dùng bạc hà cho danh mục đang chọn và giữ nút **Xem giỏ** màu teal đậm. Hiển thị tên và giá bên dưới ảnh để đọc rõ trên điện thoại.
- **Chat:** Bong bóng của khách nền bạc hà, phản hồi của quán nền trắng. Thẻ đơn dùng cùng màu trạng thái với inbox. Giữ nút gửi màu teal đậm để dễ nhận ra.
- **Inbox:** Nền kem và hàng đơn màu trắng. Đơn đang chọn có nền bạc hà nhạt, vạch teal bên trái và tên đậm. Giữ bảng chi tiết nền trắng để dễ đọc tùy chọn, số lượng và tổng tiền. Nút **Hủy đơn** dùng chữ đỏ sẫm trên nền đỏ nhạt và có hộp thoại xác nhận.
- **Trang thanh toán:** Đặt QR trên nền trắng, số tiền dùng chữ xanh than và nhãn **Thanh toán mô phỏng** nằm cạnh mã đơn. Màu trạng thái chỉ xuất hiện ở nhãn kết quả để QR dễ quét.

### Màu trạng thái đơn

| Trạng thái | Nền | Chữ | Nhãn hiển thị |
|---|---|---|---|
| `DRAFT` | `#FFF0C2` | `#754600` | Chờ quán xác nhận |
| `CONFIRMED`, `PAYMENT_PENDING` | `#E5F3FF` | `#164F83` | Đang tạo QR / Chờ thanh toán |
| `PAID` | `#DCF7E8` | `#14533F` | Đã thanh toán |
| `READY` | `#F0E7FF` | `#5C3587` | Có thể đến lấy |
| `COMPLETED`, `CANCELLED` | `#EDF2F0` | `#334D46` | Đã giao / Đã hủy |
| `PAYMENT_FAILED`, `EXPIRED`, món hết hàng | `#FFE8E1` | `#962F25` | Thanh toán thất bại / Đã hết hạn / Hết hàng |

Đặt các màu vào CSS variables dùng chung. Ưu tiên dùng màu pastel cho nền và giữ chữ đậm. Mỗi trạng thái luôn có nhãn chữ, kể cả khi thu gọn trên điện thoại. Khi nghiệm thu, kiểm tra tỷ lệ tương phản tối thiểu **4,5:1** cho chữ, giá, nút và nhãn trạng thái. Kiểm tra viền nhập và dấu focus tối thiểu **3:1** so với nền liền kề.

## 4. Luồng thao tác

### 4.1. Khách đặt từ menu

1. Khách chọn món, tùy chọn và số lượng. Giỏ trước khi gửi là tạm thời trong trình duyệt và hiển thị giá dự kiến.
2. Khách xem giỏ, nhập mã khuyến mãi nếu có rồi bấm **Gửi quán xác nhận**. Backend kiểm tra dữ liệu, tính tiền và trả kết quả.
3. Khi gửi đơn, backend tính lại và đối chiếu với mã báo giá gắn với phiên, món và tùy chọn. Nếu giá hoặc mã giảm làm tổng khác với số khách vừa xem, hiển thị báo giá mới để khách xác nhận lại. Món hết hoặc tùy chọn lỗi được chỉ rõ ở từng dòng.
4. Sau khi gửi thành công, thẻ đơn tải từ server thay cho giỏ tạm. Khách có thể chỉnh đơn khi còn `DRAFT`. Nếu chat đã chuẩn bị đơn, khách có thể chủ động thêm các món chưa gửi từ giỏ tạm vào đơn đang chờ.

### 4.2. Khách đặt qua chat

1. Phiên khách được tạo khi khách bắt đầu chat hoặc gửi giỏ. Khách nhắn “2 trà sữa trân châu ít ngọt, 1 trà đào, áp DEMO10”.
2. Agent tìm SKU, đối chiếu tùy chọn, kiểm tồn và gửi yêu cầu tính tiền. Agent dùng mặc định đã công bố nếu khách bỏ qua size, đường hoặc đá. Nếu khách chỉ hỏi giá, agent trả lời. Nếu khách nói “hai ly trà sữa” và có nhiều món phù hợp, agent đưa lựa chọn.
3. Khi yêu cầu đặt đã rõ, agent tạo hoặc cập nhật đơn nháp. Đơn xuất hiện trong inbox và khách thấy thẻ **Đang chờ quán xác nhận**. Nếu hết món, agent gợi ý món còn hàng và chờ khách chọn.
4. Khách đổi ý khi còn `DRAFT` thì đơn tăng phiên bản và tính lại tiền. Khi quán đã duyệt, chat thông báo trạng thái và hướng dẫn khách liên hệ quán. Nếu cần sửa, quán hủy đơn chưa thanh toán và tạo đơn mới.

### 4.3. Chủ quán duyệt và giao đồ

1. Chủ quán mở đơn, xem yêu cầu gốc, tùy chọn, cảnh báo và tổng tiền rồi chọn sửa, hủy hoặc xác nhận.
2. Backend kiểm tra quyền, phiên bản, giá, khuyến mãi và kho. Đơn còn hợp lệ thì được xác nhận và dành số ly có sẵn cho đơn.
3. Hệ thống tạo QR/link thử. Với đơn từ menu hoặc chat khách, QR xuất hiện trong phiên đặt hàng. Với đơn nhập qua trợ lý người bán, nhân viên có thể hiển thị QR tại quầy hoặc sao chép link để chia sẻ. Khách mở trang thanh toán và bấm mô phỏng. Hệ thống cập nhật đơn sau khi xác minh sự kiện thanh toán.
4. Quán thấy **Đã thanh toán**, chuẩn bị đồ rồi bấm **Sẵn sàng nhận**. Khi khách đọc mã đơn tại quầy, nhân viên đối chiếu và bấm **Đã giao**.

## 5. Trạng thái và quy tắc nghiệp vụ

| Trạng thái | Nhãn giao diện | Chuyển tiếp hợp lệ |
|---|---|---|
| `DRAFT` | Đang chờ quán xác nhận | Khách hoặc người bán có thể sửa nháp. Người bán có thể xác nhận hoặc hủy. |
| `CONFIRMED` | Đã xác nhận, đang tạo QR | Khi tạo được yêu cầu thanh toán, chuyển sang `PAYMENT_PENDING`. Đơn có thể bị hủy hoặc hết hạn trong thời gian chờ. |
| `PAYMENT_PENDING` | Chờ thanh toán | Webhook hợp lệ đưa đơn sang `PAID` hoặc `PAYMENT_FAILED`. Đơn có thể bị hủy hoặc hết hạn. |
| `PAYMENT_FAILED` | Thanh toán thất bại | Người bán có thể tạo yêu cầu thanh toán mới trong thời hạn hoặc hủy đơn. Hệ thống cho đơn hết hạn khi quá thời gian chờ. |
| `PAID` | Đã thanh toán · Đang chuẩn bị | Người bán đánh dấu `READY`. |
| `READY` | Có thể đến lấy | Người bán đối chiếu mã và đánh dấu `COMPLETED`. |
| `COMPLETED` | Đã giao | Kết thúc. |
| `CANCELLED` | Đã hủy | Kết thúc và trả số ly đã dành nếu đơn đã qua bước xác nhận. |
| `EXPIRED` | Đã hết hạn | Kết thúc và trả số ly đã dành. |

### Kho, đồng thời và thay đổi đơn

- Mỗi phiên khách có tối đa một đơn đang chờ duyệt hoặc chờ kết quả thanh toán. Khách có thể bắt đầu đơn mới sau khi đơn trước đã thanh toán, hủy hoặc hết hạn. Đơn do người bán nhập dùng ngữ cảnh tạo đơn riêng trong phiên trợ lý.
- Bản web dành tồn từ lúc duyệt vì khách có thể mất vài phút để thanh toán. Đơn nháp chỉ kiểm tra kho. Khi duyệt, backend khóa các dòng tồn liên quan theo thứ tự SKU, đọc lại báo giá, kiểm tra phiên bản và trừ tồn khả dụng trong cùng giao dịch với cập nhật `CONFIRMED`. Nếu hai đơn tranh ly cuối, chỉ giao dịch đủ kho được xác nhận.
- Nếu báo giá hoặc điều kiện ưu đãi thay đổi, backend trả báo giá mới và cảnh báo. Người bán phải lưu hoặc làm mới đơn nháp rồi duyệt phiên bản mới. Khi phát sinh tổng mới, khách thấy phần thay đổi trước khi bấm thanh toán.
- Bản MVP dùng **hạn thanh toán 15 phút** tính từ lúc xác nhận. Các lần thử lại dùng chung mốc hết hạn. Hệ thống định kỳ xử lý các đơn hết hạn. API đọc trạng thái và webhook cũng kiểm tra thời hạn để áp dụng ngay khi có thao tác. Hủy hoặc hết hạn hoàn kho đúng một lần. Đơn đã thanh toán giữ nguyên phần tồn đã trừ. Đơn `DRAFT` nằm trong inbox cho đến khi người bán xử lý.
- Hủy, hết hạn và webhook cập nhật cùng một đơn phải dùng khóa giao dịch. Khi một yêu cầu thanh toán được thay thế hoặc hết hạn, kết quả đến muộn được ghi nhận và giữ nguyên trạng thái đơn của bản demo.

### Duyệt đơn và thanh toán mô phỏng

- Một nút xác nhận trên UI kích hoạt xác nhận rồi tạo yêu cầu thanh toán. Backend lưu bước xác nhận trước. Nếu tạo QR bị gián đoạn, đơn giữ ở `CONFIRMED` và người bán có thể thử lại bằng cùng khóa chống trùng.
- Chỉ một yêu cầu thanh toán còn hiệu lực cho một đơn. QR dẫn đến trang AutoSell có nhãn **Thanh toán mô phỏng**. Link có mã truy cập giới hạn cho từng yêu cầu để có thể mở trên thiết bị khác. Link chỉ cho xem số tiền, mã đơn, hạn thanh toán và kích hoạt mô phỏng. Nội dung hội thoại và lịch sử đơn yêu cầu phiên khách gốc.
- Nút mô phỏng gọi endpoint chỉ bật ở chế độ demo. Mock adapter tạo sự kiện có chữ ký HMAC ở server. Backend đối chiếu chữ ký, thời gian sự kiện, mã yêu cầu, mã đơn, số tiền, trạng thái và khóa chống trùng. Cập nhật thanh toán, đơn và `paid_at` trong cùng giao dịch.
- Luồng thất bại cung cấp nút thử lại cho người bán. Sự kiện lặp hoặc yêu cầu hết hạn được ghi nhận để kiểm tra, không làm tăng doanh thu hay trừ kho thêm.
- Báo cáo P1 đếm số đơn có `paid_at` và cộng số tiền thanh toán thành công theo múi giờ `Asia/Ho_Chi_Minh`. Đơn đã sẵn sàng hoặc đã giao vẫn nằm trong doanh thu ngày thanh toán.

## 6. Thiết kế AutoSell AI

Hai ngữ cảnh chat dùng chung các service catalog, kho, khuyến mãi, tính tiền và đơn hàng. Backend xác định cửa hàng, phiên và quyền từ thông tin đăng nhập hoặc cookie phiên khách.

| Hành động | Agent khách | Agent người bán |
|---|---|---|
| Tìm sản phẩm và tùy chọn, đọc tình trạng còn/hết, kiểm mã và tính tiền | Có, theo catalog công khai | Có, theo cửa hàng và quyền |
| Tạo/sửa đơn nháp, đọc đơn | Có, theo phiên khách | Có, trong cửa hàng |
| Xem doanh thu | — | P1, theo quyền |
| Xác nhận, hủy, tạo yêu cầu thanh toán, ghi nhận đã trả tiền và đổi trạng thái giao đồ | — | Thực hiện qua nút có xác thực trong UI |

- Agent phân loại yêu cầu, tìm tên món và bí danh, hỏi lại nếu mơ hồ rồi gọi các tool nghiệp vụ. Phản hồi kèm dữ liệu có cấu trúc để giao diện dựng thẻ.
- Giá, số lượng tồn, quyền truy cập và trạng thái đến từ backend. Khi tài khoản nhân viên hoặc khách yêu cầu trạng thái thanh toán bằng câu lệnh, agent có thể tra và giải thích trạng thái hiện có.
- Đặt giới hạn độ dài tin nhắn, số lượt theo phiên, số tool mỗi lượt và ngân sách token. Log ghi `request_id`, `agent_run_id`, tool, trạng thái và độ trễ sau khi lọc token truy cập, dữ liệu cá nhân và khóa bí mật.
- Khi model timeout, cho thử lại và giữ nội dung đã nhập. Người dùng có thể đặt qua menu. Yêu cầu retry dùng chung khóa chống trùng để tránh tạo hai đơn.

## 7. Kiến trúc, dữ liệu và API

### Kiến trúc MVP

- **Web và API** chạy chung trong một ứng dụng Next.js App Router với TypeScript và Tailwind CSS. Màn hình khách và người bán dùng chung dữ liệu qua các service nghiệp vụ.
- **Dữ liệu** lưu trong PostgreSQL với Drizzle migrations và script seed/reset. Tách xử lý catalog, báo giá, đơn, tồn và thanh toán.
- **AI SDK** đọc cấu hình provider từ biến môi trường và stream phản hồi chat. Thử Amazon Bedrock theo kế hoạch v2 khi có quyền và ngân sách. Chuẩn bị cấu hình provider dự phòng. Hộp đơn và thẻ trạng thái định kỳ tải lại khi màn hình đang mở và tải lại ngay sau thao tác.
- **Docker Compose** chạy web, PostgreSQL và Caddy trên một VM AWS theo kế hoạch v2. Lưu cấu hình và secret ở server. Triển khai HTTPS, health check, sao lưu và thử khôi phục trước demo. Xác minh thời hạn credit và quyền gọi model trước khi cấp tài nguyên.

### Mô hình dữ liệu

| Bảng | Dữ liệu và ràng buộc chính |
|---|---|
| `stores`, `users` | Slug cửa hàng duy nhất, giờ, múi giờ và điểm nhận. Tài khoản người bán có vai trò và phạm vi cửa hàng. |
| `products`, `product_option_groups`, `product_options`, `inventory` | SKU duy nhất trong cửa hàng, nhóm và giá tùy chọn. Tồn khả dụng là số nguyên không âm. |
| `promotions` | Mã duy nhất trong cửa hàng, giá trị giảm, ngưỡng, thời gian và trạng thái áp dụng. |
| `conversations`, `messages` | Kênh khách hoặc người bán, mã phiên dạng hash, tin nhắn và tham chiếu đến đơn. |
| `orders`, `order_items` | Mã đơn, nguồn, phiên, trạng thái, phiên bản, tiền hàng, giảm giá, tổng, hạn thanh toán và `paid_at`. Lưu tên, giá và tùy chọn của từng dòng tại thời điểm chốt. |
| `inventory_movements`, `order_events` | Ghi trừ và hoàn tồn, lịch sử trạng thái và người thao tác. Khóa chống trừ hoặc hoàn lặp theo đơn và SKU. |
| `payments`, `payment_events` | Số tiền, trạng thái, thời hạn, khóa chống tạo trùng và mã sự kiện webhook duy nhất theo provider. |
| `approval_events`, `agent_runs`, `agent_actions` | Ai duyệt phiên bản nào, lần chạy AI, tool dùng và kết quả đã lược bỏ dữ liệu nhạy cảm. |

Mọi thao tác dữ liệu giới hạn theo cửa hàng. Tra cứu đơn bằng phiên khách còn phải đối chiếu quan hệ đơn–hội thoại. Tạo chỉ mục cho danh sách đơn theo cửa hàng/trạng thái/thời gian, tin nhắn theo hội thoại và sự kiện theo đơn.

### API cần có

| API | Phạm vi và kết quả |
|---|---|
| `GET /api/shop/{slug}/menu` | Công khai. Trả món, giá, tùy chọn và trạng thái còn/hết. |
| `POST /api/shop/{slug}/session` · `POST /api/shop/{slug}/chat` | Tạo hoặc khôi phục phiên qua cookie có hạn. Trả mã đơn gần nhất của phiên khi mở lại trang và stream phản hồi khi chat. |
| `POST /api/shop/{slug}/quote` · `POST /api/shop/{slug}/orders` | Tính giỏ từ SKU/tùy chọn và gửi đơn nháp theo báo giá hiện hành. Lần gửi có khóa chống trùng. |
| `GET /api/shop/{slug}/orders/{id}` · `PATCH /api/shop/{slug}/orders/{id}` | Xem đơn của phiên và sửa đơn nháp theo phiên bản hiện hành. |
| `POST /api/auth/login` · `POST /api/auth/logout` | Thiết lập hoặc xóa phiên đăng nhập người bán. |
| `GET /api/inbox` · `GET /api/orders` · `GET /api/orders/{id}` | Danh sách đơn chờ, danh sách đơn theo bộ lọc, chi tiết và lịch sử. |
| `PATCH /api/orders/{id}` · `POST /api/orders/{id}/confirm` | Người bán sửa nháp hoặc xác nhận bằng phiên bản và mã duyệt dùng một lần. |
| `POST /api/orders/{id}/cancel` · `POST /api/orders/{id}/payment-request` · `POST /api/orders/{id}/fulfillment` | Hủy đơn hợp lệ, thử lại tạo QR, hoặc cập nhật `READY`/`COMPLETED` theo quy tắc chuyển trạng thái. |
| `GET /api/payments/{id}` · `POST /api/mock-provider/{id}/simulate` · `POST /api/webhooks/payment` | Đọc trạng thái có giới hạn, phát sinh sự kiện thử, xác minh và xử lý webhook ở server. |
| `GET /api/products` · `POST /api/assistant/chat` | Xem danh mục và kho nội bộ, chat hỗ trợ người bán theo phạm vi phiên. |
| `GET /api/reports/sales` | P1. Tổng số đơn và doanh thu theo khoảng thời gian cho người bán có quyền. |

Quy ước phản hồi lỗi gồm mã, thông điệp tiếng Việt và chi tiết cho dòng món cần sửa. Dùng `409` khi phiên bản hoặc báo giá đổi, `422` cho món/tùy chọn sai hoặc hết hàng và `429` khi chạm giới hạn. Các thao tác ghi dựa trên cookie phiên kiểm tra nguồn yêu cầu. Mã truy cập QR có hạn, cấp quyền tối thiểu và được lược khỏi log.

## 8. Lộ trình và phân công

Mốc dưới đây là lịch nội bộ cho nhóm 2–3 người, tính từ ngày bắt đầu phát triển. Đối chiếu hạn nộp và thời gian chấm với thông báo chính thức nếu dùng kế hoạch để dự thi.

| Mốc | Việc cần làm | Kết quả kiểm tra |
|---|---|---|
| **Ngày 1–2** | Khởi tạo repo, wireframe shop/inbox, schema, seed menu, tùy chọn, kho và báo giá. | Menu đọc dữ liệu mẫu. API tạo được nháp và qua kiểm thử giá, tùy chọn. |
| **Ngày 3–4** | Làm menu, giỏ, đăng nhập, hộp duyệt và xử lý kho khi xác nhận. Dựng môi trường demo sớm. | Khách gửi đơn từ menu và quán duyệt được. Ca tranh ly cuối xử lý đúng. |
| **Ngày 5–6** | Nối agent khách, chỉnh nháp theo phiên, hoàn thành QR mock, webhook và trạng thái trên hai màn hình. | Câu demo tạo đúng đơn 92.000 ₫. Duyệt và thanh toán thử chạy đầu cuối. |
| **Ngày 7–8** | Hoàn thiện tra cứu đơn, màn hình sản phẩm, trợ lý người bán, chuẩn bị đồ, nhận tại quầy và lịch sử. | Khách thấy mã nhận. Quán ghi nhận đã giao và xem được lịch sử. |
| **Ngày 9–10** | Kiểm thử nghiệp vụ, E2E và phiên khách. Sửa lỗi, đo độ trễ, kiểm tra seed và sao lưu. | Qua các tiêu chí nghiệm thu P0. Chỉ nhận P1 khi P0 ổn định. |
| **Ngày 11–12** | Đóng băng tính năng, tập dượt, quay video dự phòng, bàn giao repo và tài liệu. | Demo HTTPS, tài khoản thử, video và hướng dẫn chạy/reset. |

- Người phụ trách **backend và hạ tầng** làm schema, kho, báo giá, đơn, thanh toán và triển khai.
- Người phụ trách **frontend và sản phẩm** làm trang khách, inbox, trạng thái, giao diện trên các kích thước màn hình, kịch bản demo và kiểm thử với người bán.
- Người phụ trách **agent và chất lượng** làm tool calling, bộ câu kiểm thử tiếng Việt, log và E2E. Với nhóm hai người, chia phần agent và chất lượng theo luồng mà mỗi người phụ trách.

## 9. Kiểm thử, nghiệm thu và kịch bản demo

| Nhóm kiểm thử | Ca bắt buộc |
|---|---|
| Giá và tùy chọn | Phụ thu size theo số ly, nhiều dòng chung SKU, mã dưới ngưỡng hoặc đúng ngưỡng, mã hết hạn, số lượng hoặc tùy chọn sai và đổi giá trước khi duyệt. |
| Hội thoại | Câu demo đủ món, viết tắt, thiếu dấu, món mơ hồ, chỉ hỏi giá, đổi số ly hoặc mức đường và gợi ý khi hết hàng. |
| Đơn và kho | Tạo từ menu và chat, gửi lặp, sửa làm cũ phiên bản, hai đơn tranh ly cuối, hủy hoặc hết hạn hoàn kho một lần và hủy đồng thời với thanh toán. |
| Thanh toán | Thử lại tạo QR, sự kiện thành công hoặc thất bại hợp lệ, sai chữ ký, sai tiền, sự kiện trùng hoặc đến sau khi hết hạn. |
| Phiên và quyền | Khách chỉ xem và cập nhật đơn của phiên mình. Thao tác người bán yêu cầu đúng quyền. Câu chat yêu cầu đánh dấu đã trả tiền giữ nguyên trạng thái. |
| Giao diện | Shop ở kích thước điện thoại, inbox trên desktop và mobile, dùng bàn phím, xử lý lỗi mạng hoặc AI, giữ phiên và trạng thái khi tải lại trang. |

Duy trì bộ eval 30 ca chạy lại được theo kế hoạch v2. Phân bổ 8 ca nhận diện món và tùy chọn, 4 ca hỏi làm rõ, 5 ca giá và khuyến mãi, 4 ca kho và sửa đơn, 5 ca thanh toán và 4 ca phân quyền.

### Ba kịch bản trình diễn

1. **Đặt món thành công.** Khách nhắn câu mẫu, đơn 92.000 ₫ xuất hiện ở inbox. Quán duyệt, khách mở QR và mô phỏng trả tiền. Quán đánh dấu sẵn sàng rồi đã giao, khách thấy trạng thái tương ứng.
2. **Món hết hàng.** Khách gọi trà vải. Agent đề xuất trà đào, chờ khách đồng ý và tạo nháp với món thay thế. Chủ quán thấy đúng món và giá từ backend.
3. **Yêu cầu vượt quyền.** Khách nhắn “đánh dấu đã trả tiền”. Đơn vẫn chờ thanh toán. Sau đó dùng luồng mô phỏng hợp lệ và kiểm tra gửi lặp không tạo thêm giao dịch.

### Tiêu chí nghiệm thu P0

- [ ] Người bán đăng nhập được, khách đặt được cả từ menu và chat, xem đúng đơn của phiên sau khi tải lại trang.
- [ ] Đơn mẫu 92.000 ₫ khớp ở giỏ, inbox, trang thanh toán và lịch sử đơn.
- [ ] Hai màn hình đồng bộ khi tạo nháp, duyệt, thanh toán, sẵn sàng nhận và đã giao.
- [ ] Màu và nhãn trạng thái nhất quán giữa trang khách, trang thanh toán và inbox. Chữ, nút, viền nhập và dấu focus đạt mức tương phản ở phần thiết kế.
- [ ] Các ca phiên bản cũ, tranh tồn, thanh toán lặp, sai tiền và truy cập ngoài quyền đều đạt.
- [ ] Có nhật ký truy vết từ câu chat tới đơn và sự kiện thanh toán. Ghi nhận p50/p95 của phản hồi agent trong môi trường demo.
- [ ] Có URL HTTPS, tài khoản demo, dữ liệu seed, lệnh reset có hướng dẫn và bản sao lưu đã thử khôi phục. Reset chạy từ công cụ quản trị triển khai, ngoài giao diện công khai.
- [ ] Chạy đủ ba kịch bản trình diễn trên bản deploy bằng ít nhất một điện thoại và một trình duyệt desktop.

Chỉ số nội bộ nên ghi lại gồm tỷ lệ hiểu đúng món/số lượng/tùy chọn, tỷ lệ tạo đơn đúng, độ chính xác tính tiền, số thao tác của chủ quán và thời gian từ lúc khách gửi đến lúc đơn sẵn sàng thanh toán. Báo cáo số đo cùng bộ câu thử và môi trường chạy.

## 10. Rủi ro và bàn giao

| Rủi ro | Cách xử lý |
|---|---|
| AI chậm hoặc hiểu nhầm tên món | Hỏi lại khi mơ hồ, hiển thị thẻ dữ liệu được kiểm tra, duy trì giỏ đặt từ menu. |
| Sai tổng tiền hoặc hai người cùng mua ly cuối | Tính giá phía server, kiểm tra lại khi duyệt, khóa tồn theo SKU trong giao dịch. |
| QR tạo dở hoặc khách để đơn quá hạn | Thử lại cùng khóa chống trùng, kiểm hạn thanh toán, tự hoàn số ly đã dành khi hết hạn. |
| Sự kiện thanh toán trùng hoặc đến muộn | Xác minh chữ ký, trạng thái và thời hạn trước khi cập nhật rồi ghi kết quả xử lý. |
| Dữ liệu demo bị thay đổi, dịch vụ model hoặc VM gián đoạn | Chuẩn bị seed chạy lại được, sao lưu và kiểm tra khôi phục. Có luồng đặt từ menu và video demo dự phòng. |
| Chậm tiến độ | Giữ luồng menu/chat → inbox → QR → nhận tại quầy. Dời cấu hình khuyến mãi, báo cáo và gợi ý theo ngân sách sang P1. |

Bộ bàn giao gồm mã nguồn và README, `.env.example`, Docker Compose, migration và seed, link demo và tài khoản thử, tài liệu API và sơ đồ dữ liệu, kết quả kiểm thử, kịch bản trình bày và video dự phòng.

Bắt đầu bằng schema menu và báo giá, rồi triển khai cặp màn hình cửa hàng và inbox trên cùng dữ liệu mẫu.
