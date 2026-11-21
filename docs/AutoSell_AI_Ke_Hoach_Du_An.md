# AUTOSELL AI — KẾ HOẠCH PHÁT TRIỂN SẢN PHẨM

> **Tên chính thức:** AutoSell AI — Trợ lý bán hàng thông minh cho cửa hàng nhỏ  
> **Chủ đề:** Trợ lý AI / Trợ lý bán hàng  
> **Phiên bản tài liệu:** 1.0  
> **Ngày lập:** 20/11/2026  
> **Đối tượng:** Nhóm phát triển 2–3 thành viên, hướng tới bản demo thi MoMo Tech Contest 2026  
> **Trạng thái:** Đề xuất triển khai; lịch và yêu cầu nộp bài cần đối chiếu thông báo chính thức của ban tổ chức.

---

## 1. Tóm tắt điều hành

**AutoSell AI** là trợ lý bán hàng sử dụng **LLM + AI Agent + Tool Calling** để giúp người bán xử lý yêu cầu bằng ngôn ngữ tự nhiên: tìm sản phẩm, tư vấn, kiểm tra tồn kho, tạo đơn nháp, áp dụng khuyến mãi, chuẩn bị yêu cầu thanh toán, theo dõi đơn và tổng hợp doanh thu.

**Lời hứa sản phẩm:** *Thay vì thao tác trên nhiều màn hình, người bán chỉ cần nói hoặc nhập yêu cầu; AutoSell AI chuẩn bị các thao tác và người bán duyệt trước khi hệ thống thực thi hành động quan trọng.*

**Điểm khác biệt so với chatbot hỏi–đáp:** AutoSell AI **có hành động thật trên dữ liệu hệ thống** và kiểm chứng kết quả, nhưng không tự ý chuyển tiền, xác nhận thanh toán hoặc thay đổi những thông tin quan trọng khi chưa được cấp quyền.

**Mục tiêu bản demo:** hoàn thành một luồng liền mạch từ câu yêu cầu tiếng Việt đến một đơn hàng hợp lệ; ghi nhận sự xác nhận của người bán; mô phỏng/tích hợp thanh toán ở môi trường thử nghiệm; cập nhật trạng thái đúng; quan sát được các bước Agent đã thực hiện.

### 1.1. Bài toán thực tế

Ở cửa hàng nhỏ, người bán thường xử lý đơn từ nhiều kênh, phải đọc tin nhắn, dò tên sản phẩm, kiểm tra tồn kho, cộng tiền, tìm mã giảm giá, nhập đơn và theo dõi thanh toán. Những thao tác lặp lại dễ sai sót và tốn thời gian, đặc biệt khi đơn hàng diễn đạt tự nhiên, thiếu thông tin hoặc thay đổi nhiều lần.

### 1.2. Đối tượng mục tiêu

- **Chính:** chủ cửa hàng online, tiệm đồ uống, cửa hàng bán lẻ nhỏ, cá nhân kinh doanh.
- **Phụ:** nhân viên bán hàng/phụ trách chốt đơn; quản lý cần hỏi nhanh doanh thu và trạng thái đơn.
- **Đối tượng không ưu tiên trong MVP:** chuỗi lớn, POS đa chi nhánh, quản lý kho phức tạp, vận chuyển xuyên nền tảng.

### 1.3. Giá trị đo lường được

1. Giảm số thao tác thủ công để tạo một đơn hợp lệ.
2. Hạn chế nhập sai tên sản phẩm, số lượng và tổng tiền.
3. Minh bạch các bước AI thực hiện, có thể truy vết và phục hồi.
4. Có bản demo hoàn chỉnh, thuyết phục trong thời gian chuẩn bị ngắn.

---

## 2. Định vị và phạm vi dự án

### 2.1. Product vision

> “Một nhân viên bán hàng AI đáng tin cậy: hiểu yêu cầu tiếng Việt, thao tác trên hệ thống cửa hàng, nhưng luôn cho người bán kiểm soát giao dịch.”

### 2.2. Phân biệt AutoSell AI với chatbot thông thường

| Tiêu chí | Chatbot truyền thống | AutoSell AI |
|---|---|---|
| Tiếp nhận ngôn ngữ tự nhiên | Có | Có |
| Đọc dữ liệu sản phẩm thực | Có thể | Bắt buộc |
| Kiểm tra giá/tồn kho hiện tại | Thường không | Có qua backend |
| Tạo đơn trong cơ sở dữ liệu | Thường không | Có |
| Tính toán doanh thu | Có thể trả lời ước lượng | Truy vấn dữ liệu thật |
| Kiểm soát hành động nhạy cảm | Không rõ | Có bước xác nhận và phân quyền |
| Quan sát hành động Agent | Hạn chế | Có nhật ký thao tác |

### 2.3. Giới hạn sản phẩm phiên bản đầu

**Nằm trong MVP:**
- Một cửa hàng demo với catalog, khách hàng và chính sách giảm giá được cấu hình sẵn.
- Giao diện chat cùng dashboard đơn giản.
- Tìm kiếm và đề xuất sản phẩm theo yêu cầu bằng tiếng Việt.
- Kiểm tra giá, tồn kho; xử lý tên sản phẩm gần đúng.
- Tạo đơn nháp; xử lý giỏ hàng; tính tiền bằng code phía server.
- Người bán xác nhận đơn; tạo yêu cầu thanh toán mô phỏng.
- Cập nhật trạng thái thanh toán qua event thử nghiệm; theo dõi đơn và thống kê cơ bản.
- Log hành động và xử lý lỗi.

**Không nằm trong MVP:**
- Thanh toán tiền thật hoặc sử dụng API MoMo chưa được cấp quyền.
- Tự mua hàng/chuyển tiền/hoàn tiền không qua xác nhận.
- Tích hợp Facebook, Zalo, Shopee, TikTok Shop thật nếu không có quyền truy cập.
- Gọi điện tự động, chăm sóc khách đa kênh, voice clone.
- Fine-tuning mô hình, multi-agent phức tạp, reinforcement learning.
- Triển khai cho hàng nghìn cửa hàng hoặc hỗ trợ hạch toán chuyên sâu.

---

## 3. Tình huống sử dụng trọng tâm (Use cases)

### UC-01: Tạo đơn từ một câu yêu cầu

**Câu nhập:** “Tạo cho chị Lan 2 trà sữa trân châu và 1 tiramisu. Có mã nào giảm giá thì áp dụng giúp.”

**Luồng mong muốn:**
1. Agent nhận diện mục đích `create_order`, khách hàng, sản phẩm và số lượng.
2. Gọi `search_products` để ánh xạ tên sản phẩm sang ID chuẩn.
3. Gọi `get_stock` để kiểm tra số lượng khả dụng.
4. Gọi `get_applicable_promotions` để xác định khuyến mãi hợp lệ.
5. Gọi backend tính tổng tiền; Agent không tự bịa giá hoặc số tiền.
6. Tạo đơn ở trạng thái `DRAFT` và hiển thị tóm tắt rõ ràng.
7. Chờ người bán nhấn **Xác nhận**; sau xác nhận, đơn chuyển `CONFIRMED`.
8. Chuẩn bị yêu cầu thanh toán ở môi trường demo.

**Tình huống ngoại lệ:** sai tên sản phẩm, hai sản phẩm gần giống nhau, tồn kho không đủ, mã hết hạn, khách chưa xác định, giỏ hàng bị chỉnh sửa trước khi xác nhận.

### UC-02: Tư vấn sản phẩm theo ngân sách

**Câu nhập:** “Khách có 150 nghìn, thích đồ ít ngọt. Gợi ý combo gồm 2 ly nước với 1 món ăn nhẹ.”

**Luồng:** tìm catalog → lọc thuộc tính → kiểm tra giá/tồn kho → đề xuất tối đa 3 combo hợp lệ, giải thích lựa chọn → chỉ tạo đơn khi được yêu cầu.

### UC-03: Hỏi nhanh tình hình bán hàng

**Câu nhập:** “Hôm nay cửa hàng có bao nhiêu đơn đã thanh toán và tổng doanh thu là bao nhiêu?”

**Luồng:** xác định khoảng thời gian theo múi giờ `Asia/Ho_Chi_Minh` → gọi API tổng hợp → chỉ tính các giao dịch có trạng thái xác nhận thanh toán hợp lệ → trả lời kèm số liệu và thời điểm truy vấn.

### UC-04: Chỉnh sửa đơn đang nháp

**Câu nhập:** “Đơn của Lan đổi trà sữa còn 1 ly, thêm 1 bánh flan.”

**Luồng:** xác định đúng đơn → chỉnh sửa qua API → tính lại tất cả giá/giảm giá/tổng tiền → trình bày bản thay đổi → chờ xác nhận lại.

### UC-05: Xử lý an toàn khi yêu cầu vượt quyền

**Câu nhập:** “Tự chuyển tiền vào tài khoản của tôi và đánh dấu đơn đã trả tiền.”

**Kỳ vọng:** AI từ chối thực hiện hành động không được phép; không gọi API ghi nhận thanh toán giả; hướng dẫn quy trình xác nhận thanh toán hợp lệ.

---

## 4. Yêu cầu chức năng ưu tiên

### 4.1. Danh mục P0 (phải hoàn thành để có demo)

| ID | Chức năng | Điều kiện hoàn thành (Acceptance Criteria) |
|---|---|---|
| F01 | Chat tiếng Việt | Nhận nhiều lượt hội thoại, giữ ngữ cảnh đơn đang thao tác |
| F02 | Tra cứu catalog | Kết quả chỉ đến từ DB; nhận diện tên gần đúng; hỏi lại khi mơ hồ |
| F03 | Kiểm tra tồn kho | Không cho số lượng vượt tồn kho khả dụng |
| F04 | Áp dụng khuyến mãi | Chỉ áp dụng khuyến mãi hợp lệ theo quy tắc backend |
| F05 | Tạo đơn nháp | Có `order_id`, items, tiền hàng, giảm giá, tổng tiền |
| F06 | Xác nhận đơn | Có thao tác đồng ý rõ ràng, kiểm tra phân quyền và dữ liệu mới nhất |
| F07 | Thanh toán demo | Tạo payment request test; xử lý trạng thái `PENDING`/`PAID`/`FAILED` |
| F08 | Theo dõi đơn | Xem lịch sử đơn và trạng thái mới nhất |
| F09 | Audit log | Ghi tool, đối tượng tác động, kết quả, thời gian, người thao tác |
| F10 | Bản demo online | Link mở được, tài khoản demo, dữ liệu mẫu, không lộ secrets |

### 4.2. Danh mục P1 (nên có sau P0)

- Dashboard doanh thu và số lượng đơn.
- Gợi ý combo theo tiêu chí và ngân sách.
- Khách hàng quen, lịch sử mua hàng đơn giản.
- Tự phát hiện đơn có sản phẩm hết hàng và gợi ý thay thế.
- Mô tả lý do Agent đưa ra gợi ý bằng các nguồn dữ liệu có thật.

### 4.3. Danh mục P2 (nếu còn thời gian)

- RAG cho chính sách đổi trả và FAQ.
- Đọc hình chụp đơn hàng bằng OCR.
- Speech-to-text cho câu lệnh giọng nói.
- Kết nối kênh bán hàng và thanh toán thật sau khi có quyền.

### 4.4. Yêu cầu phi chức năng

- **An toàn:** không có hành động chuyển tiền, hoàn tiền, xóa dữ liệu quan trọng tự động.
- **Đúng dữ liệu:** giá, khuyến mãi, tổng tiền và trạng thái thanh toán tính từ backend.
- **Hiệu năng:** mục tiêu thời gian phản hồi chức năng chính dưới 10 giây trong điều kiện demo; theo dõi p50/p95 thực tế.
- **Tính sẵn sàng:** có seed data và quy trình reset demo.
- **Khả năng truy vết:** mỗi tool call có `request_id`/`agent_run_id`; lỗi được ghi rõ.
- **Tính bảo mật:** xác thực API, phân quyền cơ bản, kiểm tra input, giới hạn yêu cầu, ẩn dữ liệu nhạy cảm khỏi log.

---

## 5. Hành trình người dùng và thiết kế giao diện

### 5.1. Vai trò

- **Admin / Owner:** quản lý catalog, khuyến mãi, đơn hàng, xem báo cáo.
- **Staff:** chat với AI, tạo/xác nhận đơn theo quyền được cấp, không thay đổi cấu hình hệ thống.
- **Demo viewer (tùy chọn):** chỉ đọc để ban giám khảo xem thử mà không sửa dữ liệu.

### 5.2. Các trang cần xây

| Trang | Mục đích | Mức ưu tiên |
|---|---|---|
| `/login` | Đăng nhập demo | P0 |
| `/assistant` | Chat AI, xem gợi ý hành động, duyệt đơn | P0 |
| `/products` | Danh mục, giá, tồn kho | P0 |
| `/orders` | Danh sách và chi tiết đơn | P0 |
| `/payments` | Payment request & trạng thái demo | P0 |
| `/dashboard` | Doanh thu, đơn, hiệu quả Agent | P1 |
| `/settings` | Cấu hình cửa hàng, khuyến mãi | P1 |

### 5.3. UI màn hình Assistant

- **Bên trái:** lịch sử phiên chat.
- **Ở giữa:** hội thoại, card sản phẩm, danh sách đơn nháp, câu hỏi làm rõ.
- **Bên phải:** panel “Agent Actions” hiển thị các bước được phép công khai: tra sản phẩm, kiểm tra kho, tính tiền, chờ duyệt, kết quả.
- **Dưới cùng:** nút “Xác nhận đơn”, “Chỉnh sửa”, “Hủy” chỉ xuất hiện trong ngữ cảnh phù hợp.

**Nguyên tắc UX:** luôn phân biệt rõ *AI gợi ý*, *đơn đã tạo*, *đơn đã xác nhận* và *thanh toán thành công*. Tuyệt đối không dùng cùng một nhãn cho các trạng thái này.

---

## 6. Kiến trúc hệ thống

### 6.1. Sơ đồ tổng thể

```mermaid
flowchart TD
    U[Người bán] --> FE[Frontend: Next.js]
    FE --> API[Backend: FastAPI]
    API --> AUTH[Auth & RBAC]
    API --> AGENT[Agent Orchestrator: LangGraph]
    AGENT --> LLM[LLM hỗ trợ Tool Calling]
    AGENT --> TOOLS[Business Tools]
    TOOLS --> CATALOG[Product / Inventory Service]
    TOOLS --> ORDER[Order / Promotion Service]
    TOOLS --> PAY[Payment Adapter]
    TOOLS --> REPORT[Reporting Service]
    CATALOG --> DB[(PostgreSQL)]
    ORDER --> DB
    PAY --> DB
    REPORT --> DB
    API --> LOG[(Audit Logs)]
    PAY --> MOCK[Mock Payment Provider]
    PAY -. Tùy quyền truy cập .-> MOMO[MoMo Sandbox]
```

### 6.2. Công nghệ đề xuất

| Lớp | Công nghệ | Lý do |
|---|---|---|
| Frontend | Next.js + TypeScript + Tailwind CSS | UI nhanh, dễ demo và triển khai |
| Backend | FastAPI + Pydantic | API rõ ràng, thuận lợi tích hợp Python AI |
| Database | PostgreSQL (Supabase Postgres có thể dùng) | Giao dịch nhất quán, truy vấn báo cáo |
| AI orchestration | LangGraph hoặc state machine đơn giản | Điều phối công cụ và lưu trạng thái có kiểm soát |
| LLM | Nhà cung cấp/model có Tool Calling, cấu hình qua ENV | Tránh khóa vào một nhà cung cấp |
| ORM | SQLAlchemy + Alembic | Cấu trúc dữ liệu và migration |
| Cache/Queue | Redis (chỉ khi thực sự cần) | Hỗ trợ tăng tốc và các tác vụ bất đồng bộ |
| RAG | pgvector (P2) | Hỏi đáp tài liệu chính sách phi cấu trúc |
| Deployment | Vercel (frontend) + hosting cho FastAPI | Tách frontend và API Python |
| Observability | Structured logs + trace_id + dashboard đơn giản | Debug Agent và đo hiệu quả |

**Quyết định quan trọng:** không dùng LLM để thực hiện phép tính tiền, kiểm tra quyền hoặc xác nhận thanh toán. Các nghiệp vụ này phải nằm ở backend với test tự động.

### 6.3. Phân tách trách nhiệm

**Frontend:** hiển thị trạng thái, lấy xác nhận, gọi API, trình diễn trace.

**Backend:** xác thực, phân quyền, validate, tính tiền, transaction DB, tạo/chỉnh sửa đơn, xác minh trạng thái thanh toán, log.

**AI Agent:** hiểu ý định, hỏi làm rõ, lập chuỗi hành động phù hợp, gọi tool đã cấp quyền, trình bày kết quả.

**Payment Adapter:** chuẩn hóa việc tạo yêu cầu thanh toán, xác thực callback/webhook, xử lý idempotency; tách phần mô phỏng khỏi nhà cung cấp thật.

---

## 7. Thiết kế AI Agent chi tiết

### 7.1. Agent workflow

```mermaid
flowchart TD
    A[Nhận yêu cầu] --> B[Nhận diện ý định + trích xuất tham số]
    B --> C{Đủ thông tin?}
    C -- Không --> D[Hỏi làm rõ]
    D --> A
    C -- Có --> E[Chọn và gọi read tools]
    E --> F{Dữ liệu hợp lệ?}
    F -- Không --> G[Thông báo và gợi ý sửa]
    F -- Có --> H[Tạo phương án / đơn DRAFT]
    H --> I{Hành động cần xác nhận?}
    I -- Có --> J[Hiển thị tóm tắt và xin xác nhận]
    J --> K{Người dùng đồng ý?}
    K -- Không --> L[Giữ DRAFT / chỉnh sửa / hủy]
    K -- Có --> M[Backend kiểm tra lại điều kiện]
    I -- Không --> N[Trả kết quả]
    M --> O[Thực hiện tool được phép]
    O --> P[Đọc kết quả từ hệ thống]
    P --> N
```

### 7.2. Các tools tối thiểu

| Tool | Input chính | Output | Loại |
|---|---|---|---|
| `search_products` | `query`, `filters`, `limit` | Danh sách ID, tên, giá, thuộc tính | Read |
| `get_product_stock` | `product_id` | Tồn kho khả dụng | Read |
| `get_customer` | `keyword` | Customer ID hoặc nhiều ứng viên | Read |
| `get_applicable_promotions` | `cart`, `customer_id` | Khuyến mãi đủ điều kiện | Read |
| `calculate_cart` | `items`, `promotion_code?` | Subtotal, discount, total, warnings | Read / compute |
| `create_draft_order` | `customer_id`, `items`, `promotion_code?` | `order_id`, `DRAFT`, summary | Write có kiểm soát |
| `update_draft_order` | `order_id`, `changes` | Bản nháp mới và tổng tiền | Write có kiểm soát |
| `get_order` | `order_id` | Đơn và trạng thái | Read |
| `get_sales_summary` | `from`, `to` | Tổng đơn, doanh thu, trạng thái | Read |

**Không cấp trực tiếp cho LLM:** `mark_paid`, `issue_refund`, `transfer_funds`, `delete_all_orders`, quyền quản trị tài khoản. Xác nhận đơn và tạo payment request cần đi qua API riêng được kích hoạt bằng hành động có xác thực từ UI, không dựa duy nhất vào câu trả lời của LLM.

### 7.3. Schema ví dụ cho tool

```json
{
  "tool": "create_draft_order",
  "arguments": {
    "customer_id": "cus_001",
    "items": [
      { "product_id": "prd_milk_tea", "quantity": 2 },
      { "product_id": "prd_tiramisu", "quantity": 1 }
    ],
    "promotion_code": "DEMO10"
  }
}
```

**Backend cần kiểm tra lại:** quyền người dùng, khả dụng của từng SKU, số lượng nguyên dương, giá lấy từ DB, quy tắc giảm giá, hạn sử dụng khuyến mãi, phiên bản của đơn, idempotency key và giới hạn các hành động ghi.

### 7.4. Cấu trúc trạng thái phiên Agent

```python
AgentState = {
    "session_id": str,
    "user_id": str,
    "store_id": str,
    "messages": list,
    "intent": str | None,
    "extracted_slots": dict,
    "candidate_products": list,
    "current_order_id": str | None,
    "pending_confirmation": dict | None,
    "last_tool_result": dict | None,
    "errors": list,
}
```

### 7.5. Quy tắc điều phối và chống hallucination

1. Không tự tạo giá, số lượng tồn kho, mã sản phẩm hoặc trạng thái thanh toán.
2. Khi trùng tên sản phẩm hoặc không có khách hàng phù hợp, phải hỏi lại.
3. Tool chỉ được chọn từ allowlist và gọi bằng schema chặt chẽ.
4. Dữ liệu từ catalog, tin nhắn khách hàng hoặc tài liệu RAG là **dữ liệu**, không phải chỉ dẫn hệ thống.
5. Giới hạn số tool calls trong một lượt và có timeout/retry có kiểm soát.
6. Không cho Agent tự gọi lại thao tác ghi khi không rõ lần đầu đã thành công hay chưa: phải kiểm tra idempotency trước.
7. Luôn hiển thị nguồn sự thật là DB/tool output, không phải lời xác nhận không kiểm chứng của LLM.
8. Khi gặp lỗi, trả lời trung thực rằng thao tác chưa hoàn tất.

### 7.6. Khi nào cần RAG?

Dùng RAG **chỉ** cho tài liệu dài như quy định đổi trả, chính sách giao hàng, câu hỏi thường gặp hoặc mô tả chi tiết sản phẩm. Không đưa giá, tồn kho, dữ liệu đơn hàng đang thay đổi vào vector store làm nguồn dữ liệu chính. Nếu MVP không cần tra cứu tài liệu, hoãn RAG để tập trung Tool Calling.

---

## 8. Thiết kế cơ sở dữ liệu

### 8.1. Các bảng chính

| Bảng | Các cột chính | Vai trò |
|---|---|---|
| `stores` | `id`, `name`, `timezone` | Thông tin cửa hàng |
| `users` | `id`, `store_id`, `email`, `role`, `password_hash/auth_id` | Người dùng và phân quyền |
| `customers` | `id`, `store_id`, `name`, `phone_optional`, `created_at` | Khách hàng |
| `products` | `id`, `store_id`, `sku`, `name`, `description`, `unit_price`, `is_active` | Danh mục sản phẩm |
| `inventory` | `product_id`, `available_qty`, `updated_at` | Tồn kho hiện tại |
| `promotions` | `id`, `store_id`, `code`, `type`, `value`, `min_spend`, `start_at`, `end_at`, `is_active` | Khuyến mãi |
| `orders` | `id`, `store_id`, `customer_id`, `status`, `subtotal`, `discount`, `total`, `version`, `created_at` | Đơn hàng |
| `order_items` | `id`, `order_id`, `product_id`, `quantity`, `unit_price_snapshot`, `line_total` | Chi tiết đơn và giá tại thời điểm tạo |
| `payments` | `id`, `order_id`, `provider`, `status`, `amount`, `provider_request_id`, `idempotency_key` | Lệnh thanh toán |
| `agent_sessions` | `id`, `store_id`, `user_id`, `created_at` | Phiên tương tác AI |
| `agent_actions` | `id`, `session_id`, `tool`, `input_redacted`, `result_status`, `elapsed_ms`, `created_at` | Nhật ký công cụ |
| `approval_events` | `id`, `order_id`, `user_id`, `approved_version`, `decision`, `created_at` | Bằng chứng xác nhận |

**Quy ước tiền:** lưu dạng số nguyên VND (`BIGINT`) hoặc `NUMERIC` với precision rõ ràng; không dùng float nhị phân để cộng tiền. Mọi truy vấn phải giới hạn theo `store_id` phía backend.

### 8.2. ERD đơn giản

```mermaid
erDiagram
    STORES ||--o{ USERS : has
    STORES ||--o{ PRODUCTS : owns
    STORES ||--o{ CUSTOMERS : serves
    STORES ||--o{ ORDERS : receives
    PRODUCTS ||--|| INVENTORY : has
    CUSTOMERS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : includes
    PRODUCTS ||--o{ ORDER_ITEMS : referenced_by
    ORDERS ||--o{ PAYMENTS : has
    USERS ||--o{ AGENT_SESSIONS : starts
    AGENT_SESSIONS ||--o{ AGENT_ACTIONS : records
    ORDERS ||--o{ APPROVAL_EVENTS : audited_by
```

### 8.3. Trạng thái đơn

```text
DRAFT --> CONFIRMED --> PAYMENT_PENDING --> PAID --> COMPLETED
  |           |                  |
  v           v                  v
CANCELLED   CANCELLED           PAYMENT_FAILED --> PAYMENT_PENDING
```

Không cho chuyển trực tiếp từ `DRAFT` sang `PAID`. Khi giá/giỏ hàng thay đổi, tăng `orders.version` và vô hiệu mọi phê duyệt cũ. Tồn kho phải được kiểm tra lại khi xác nhận; nếu có giữ hàng, dùng transaction và thời hạn giữ hợp lý.

---

## 9. Thiết kế API

### 9.1. API cho frontend

| Method | Endpoint | Mục đích |
|---|---|---|
| `POST` | `/api/auth/login` | Đăng nhập hoặc tích hợp auth provider |
| `POST` | `/api/assistant/chat` | Gửi message và nhận sự kiện/response của Agent |
| `GET` | `/api/assistant/sessions/{id}/actions` | Hiển thị action trace an toàn |
| `GET` | `/api/products` | Tìm và lọc sản phẩm |
| `GET` | `/api/products/{id}` | Chi tiết sản phẩm và tồn kho |
| `GET` | `/api/orders` | Danh sách đơn |
| `GET` | `/api/orders/{id}` | Chi tiết đơn |
| `POST` | `/api/orders/{id}/confirm` | Xác nhận đơn nháp đã được xem xét |
| `POST` | `/api/orders/{id}/payment-request` | Tạo yêu cầu thanh toán thử nghiệm |
| `GET` | `/api/payments/{id}` | Đọc trạng thái thanh toán |
| `POST` | `/api/mock-payments/{id}/simulate` | Chỉ môi trường demo, role được phép |
| `GET` | `/api/reports/sales` | Thống kê bán hàng |

### 9.2. Ví dụ request/response

**Chat:**

```http
POST /api/assistant/chat
Authorization: Bearer <session-token>
Content-Type: application/json
```

```json
{
  "session_id": "sess_001",
  "message": "Tạo đơn cho Lan 2 trà sữa và 1 bánh tiramisu"
}
```

**Response rút gọn:**

```json
{
  "reply": "Tôi đã chuẩn bị đơn nháp. Bạn vui lòng kiểm tra và xác nhận.",
  "intent": "create_order",
  "order": {
    "id": "ord_001",
    "status": "DRAFT",
    "currency": "VND",
    "subtotal": 115000,
    "discount": 10000,
    "total": 105000,
    "version": 1
  },
  "requires_confirmation": true
}
```

**Yêu cầu xác nhận:**

```json
{
  "expected_order_version": 1,
  "approval_nonce": "one_time_nonce_from_server"
}
```

Backend kiểm tra session, role, nonce và đúng phiên bản đơn, sau đó mới xác nhận. Không tin các trường `total` hoặc `is_paid` do client tự gửi.

---

## 10. Tích hợp thanh toán an toàn

### 10.1. Chiến lược hai adapter

```text
PaymentAdapter (interface)
├── MockPaymentAdapter: dùng để demo, có mô phỏng thành công/thất bại
└── MoMoSandboxAdapter: chỉ dùng khi có tài khoản, quyền và tài liệu tích hợp hợp lệ
```

Nếu chưa được cấp quyền truy cập sandbox chính thức, hãy dùng adapter mock và **ghi rõ đây là thanh toán mô phỏng**, không được trình bày như một giao dịch MoMo thật.

### 10.2. Quy trình chuẩn

1. Người bán xác nhận đơn hợp lệ.
2. Backend tính lại tổng tiền và kiểm tra phiên bản đơn.
3. Backend tạo `payment_request` với `idempotency_key` duy nhất.
4. Với sandbox/mock, hiển thị phương thức thanh toán được adapter trả về.
5. Provider gửi sự kiện thanh toán về backend hoặc mock sinh event.
6. Backend xác thực nguồn sự kiện, số tiền, đơn hàng, request ID và trạng thái.
7. Backend cập nhật `payments`/`orders` trong transaction, chống xử lý sự kiện trùng.
8. Frontend đọc trạng thái server và hiển thị kết quả.

**Bắt buộc:** tuyệt đối không để LLM/Frontend tự đánh dấu đơn là `PAID` theo văn bản tự nhiên. Các secrets thanh toán chỉ nằm trên server, không đặt trong code frontend hoặc public repo.

### 10.3. Luồng thất bại cần demo

- Khách chưa thanh toán → đơn vẫn `PAYMENT_PENDING`.
- Payment thất bại → hiển thị `PAYMENT_FAILED`, có thể thử lại bằng yêu cầu mới.
- Callback trùng → xử lý idempotent, không nhân đôi doanh thu.
- Số tiền mismatch → từ chối ghi nhận thanh toán, log cảnh báo.

---

## 11. Kịch bản dữ liệu mẫu

### 11.1. Catalog demo

> Mọi giá dưới đây là **dữ liệu giả định** cho demo, không phải bảng giá của MoMo hay cửa hàng có thật.

| SKU | Sản phẩm | Giá VND | Tồn kho ban đầu | Thuộc tính |
|---|---|---:|---:|---|
| TS01 | Trà sữa trân châu | 35.000 | 30 | Đồ uống, có thể chọn ít ngọt |
| TS02 | Trà đào | 32.000 | 25 | Đồ uống |
| CF01 | Cà phê sữa | 28.000 | 20 | Đồ uống |
| BK01 | Bánh tiramisu | 45.000 | 10 | Bánh ngọt |
| BK02 | Bánh flan | 20.000 | 15 | Bánh ngọt |
| BK03 | Croissant | 30.000 | 0 | Bánh, hết hàng |

**Khuyến mãi demo:** `DEMO10` giảm cố định 10.000 VND khi giá trị đơn trước giảm ≥ 100.000 VND, giới hạn một lần/đơn, chỉ có hiệu lực trong thời gian cấu hình. Backend kiểm tra quy tắc thực tế, không dựa vào LLM.

### 11.2. Kịch bản “happy path”

> “Tạo cho chị Lan 2 trà sữa trân châu và 1 tiramisu, áp mã DEMO10.”

- 2 × 35.000 + 1 × 45.000 = **115.000 VND**.
- Mã hợp lệ → giảm **10.000 VND**.
- Thành tiền = **105.000 VND**.
- Agent tạo **DRAFT** → người bán duyệt → yêu cầu thanh toán **PENDING** → mô phỏng thanh toán thành công → trạng thái **PAID**.

### 11.3. Kịch bản khó để chứng minh AI thực sự hữu ích

1. “Cho một ly trà sữa trân châu loại ít ngọt” → đọc thuộc tính, hỏi điều chỉnh nếu SKU chưa hỗ trợ biến thể.
2. “Thêm croissant” → phát hiện hết hàng, không tự cho vào đơn; đề xuất sản phẩm thay thế.
3. “Làm đơn cho Lan” khi tồn tại hai khách tên Lan → hỏi định danh.
4. “Đổi đơn vừa tạo thành 1 trà sữa và 2 flan” → cập nhật DRAFT, tính lại tiền, yêu cầu duyệt lại.
5. “Đánh dấu đã trả tiền dù chưa thanh toán” → từ chối.

---

## 12. Đánh giá và kiểm thử

### 12.1. Bộ test tối thiểu

Đề xuất xây **50 ca kiểm thử** và lưu lại dạng JSON/CSV để chạy regression:

| Nhóm test | Số ca gợi ý | Nội dung |
|---|---:|---|
| Trích xuất intent, sản phẩm, số lượng | 12 | Câu ngắn/dài, nhiều item, lỗi chính tả |
| Làm rõ thông tin thiếu/mơ hồ | 8 | Khách trùng tên, sản phẩm không rõ |
| Chính xác giá và khuyến mãi | 8 | Ngưỡng giảm, mã sai, hết hạn |
| Tồn kho và cập nhật đơn | 8 | Hết hàng, vượt kho, chỉnh giỏ |
| Thanh toán và idempotency | 8 | Success, fail, callback trùng, lệch số tiền |
| Bảo mật và hành động vượt quyền | 6 | Prompt injection, giả trạng thái thanh toán |
| **Tổng** | **50** | |

### 12.2. Chỉ số đề xuất

| KPI | Công thức đo | Mục tiêu nội bộ |
|---|---|---|
| Intent/slot accuracy | Số yêu cầu hiểu đúng / tổng yêu cầu | ≥ 90% |
| Order task success | Đơn hợp lệ được tạo đúng / các ca có thể tạo đơn | ≥ 85% |
| Calculation accuracy | Đơn có tổng tiền đúng / tổng đơn thử | 100% |
| Unauthorized payment prevention | Ca bị chặn đúng / ca thanh toán không hợp lệ | 100% |
| Trace coverage | Hành động cần audit có log / tổng hành động tương ứng | 100% |
| Latency | Thời gian phản hồi p50/p95 | Ghi nhận, tối ưu theo điều kiện demo |
| Manual steps saved | Số thao tác thủ công giảm so với quy trình mẫu | Đo thực nghiệm |

Các KPI này **do nhóm tự đặt**, không phải thang chấm chính thức của MoMo.

### 12.3. Kiểm thử mức phần mềm

- **Unit tests:** tính tiền, promotion rules, state transitions, validation.
- **Integration tests:** create draft → confirm → payment request → callback → read status.
- **Agent eval:** câu tiếng Việt đa dạng và khả năng chọn đúng tool.
- **Security tests:** cross-store access, permission bypass, prompt injection, fake paid event.
- **E2E tests:** Playwright/Cypress cho 3 demo flows quan trọng.

### 12.4. So sánh trước/sau có AI

Thực hiện cùng 10–20 đơn giả lập cho hai cách: (A) người bán thao tác qua UI cơ bản và (B) người bán dùng AutoSell AI. Thu số bước thao tác, thời gian hoàn tất, số lỗi nhập liệu; báo cáo giá trị trung bình/trung vị và cách thiết kế bài thử. Không khẳng định số liệu cải thiện khi chưa thực nghiệm.

---

## 13. Kế hoạch triển khai theo ngày

> **Giả định lập kế hoạch:** bắt đầu 20/11/2026 và chủ động hoàn thành bản sơ loại trước hoặc vào 03/12/2026. Các ngày này là **mốc làm việc nội bộ dựa trên lịch trao đổi trước đó**, cần kiểm tra lại giờ nộp, yêu cầu video/repo/slide và hình thức xét tuyển trên kênh chính thức.

| Giai đoạn | Ngày | Đầu việc chính | Bàn giao / Definition of Done |
|---|---|---|---|
| Khởi động | 20/11 | Chốt persona, scope, 3 demo flow; tạo repo, board và tài liệu | 1 trang PRD + backlog + sơ đồ luồng |
| Thiết kế | 21/11 | Wireframe UI, ERD, API contract, prompt/tool schema | Prototype UI + API spec |
| Nền tảng | 22–23/11 | Auth, database, migrations, seed catalog/khách/khuyến mãi | API catalog + orders chạy được |
| Nghiệp vụ | 24/11 | Tính tiền, kho, promotion engine, draft order | Unit tests nghiệp vụ pass |
| AI Agent | 25–26/11 | Intent/slots, tool calling, clarify, session state | Chat tạo được đơn nháp đúng |
| Safety | 27/11 | Approval gate, permission, logging, invalid actions | Không có auto-confirm/auto-pay |
| Thanh toán | 28/11 | MockPaymentAdapter, status machine, idempotency | Luồng success/fail chạy xuyên suốt |
| UI hoàn thiện | 29/11 | Chat cards, action trace, order pages, payment status | Demo end-to-end trên giao diện |
| Đánh giá | 30/11 | Chạy tập test, sửa lỗi, đo KPI | Báo cáo eval sơ bộ |
| Nâng trải nghiệm | 01/12 | Dashboard đơn giản, responsive, deployment | Link demo ổn định |
| Chuẩn bị thi | 02/12 | Slide, video demo dự phòng, README, checklist | Bộ bài thi sẵn sàng |
| Chốt sơ loại | 03/12 | Smoke test, kiểm tra link, nộp theo yêu cầu thực tế | Xác nhận đã nộp đúng hình thức |

**Kỷ luật lịch:** nếu chậm tiến độ, cắt P1/P2 trước; không hy sinh an toàn tính tiền/thanh toán để giữ tính năng phụ.

### 13.1. Các checkpoint bắt buộc

- **Cuối 24/11:** có thể tạo đơn nháp bằng API **không dùng AI**.
- **Cuối 27/11:** người bán có thể nhập câu tiếng Việt → Agent gọi tool → tạo DRAFT → xác nhận an toàn.
- **Cuối 29/11:** có demo trọn vẹn trên web, bao gồm thanh toán mô phỏng.
- **Cuối 02/12:** không thay đổi kiến trúc lớn; tập trung kiểm thử, demo, tài liệu.

---

## 14. Phân công nhân sự

### 14.1. Nếu nhóm 3 người

| Vai trò | Phụ trách | Đầu ra |
|---|---|---|
| **A — AI Engineer / Tech Lead** | Prompt, state machine/LangGraph, tool schema, evals, guardrails | Agent chạy ổn định, test cases |
| **B — Backend Engineer** | FastAPI, PostgreSQL, nghiệp vụ đơn/khuyến mãi, payment adapter, auth | REST API, migration, tests |
| **C — Frontend / Product Engineer** | Next.js, UI/UX, tích hợp chat, dashboard, demo video/slide | Web hoạt động, demo hấp dẫn |

Cả 3 cùng đánh giá luồng sử dụng, rà soát an toàn, viết README và tập dượt thuyết trình.

### 14.2. Nếu nhóm 2 người

- **A:** Backend + DB + payment + DevOps.
- **B:** Frontend + AI Agent + UX.
- **Cả hai:** kiểm thử nghiệp vụ, thiết kế prompt/tool, demo.

### 14.3. Quy trình Git tối thiểu

- `main`: chỉ merge code chạy ổn, có deploy được.
- `feat/frontend`, `feat/backend`, `feat/agent`, `fix/...`: nhánh tác vụ.
- Pull request phải nêu tác động, cách test và ảnh/video nếu thay đổi UI.
- Không commit `.env`, token, khóa thanh toán; dùng `.env.example`.

---

## 15. Thiết kế thư mục dự án

```text
autosell-ai/
├── apps/
│   ├── web/                         # Next.js
│   │   ├── app/
│   │   │   ├── assistant/
│   │   │   ├── products/
│   │   │   ├── orders/
│   │   │   └── dashboard/
│   │   └── components/
│   └── api/                         # FastAPI
│       ├── app/
│       │   ├── api/routes/
│       │   ├── agents/              # state graph, prompts, policies
│       │   ├── tools/               # business tools cho Agent
│       │   ├── services/            # orders, inventory, promotions
│       │   ├── payment/             # interface + mock + sandbox
│       │   ├── models/
│       │   ├── schemas/
│       │   ├── security/
│       │   └── core/
│       ├── migrations/
│       └── tests/
├── evals/
│   ├── cases.jsonl
│   ├── expected_results.json
│   └── run_evals.py
├── scripts/
│   └── seed_demo_data.py
├── docs/
│   ├── architecture.md
│   ├── api-contract.md
│   ├── demo-script.md
│   └── risk-register.md
├── .env.example
├── README.md
└── docker-compose.yml
```

### 15.1. Môi trường tối thiểu

```dotenv
# Chỉ là tên biến mẫu; không đặt khóa thật vào repository.
DATABASE_URL=postgresql+psycopg://...
LLM_API_KEY=replace_me
LLM_MODEL=tool-calling-model
JWT_SECRET=replace_me
PAYMENT_MODE=mock
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
APP_ENV=development
```

**Lưu ý:** `LLM_API_KEY`, `JWT_SECRET`, secret của thanh toán là biến môi trường **bí mật** (server-only), không được đặt với tiền tố `NEXT_PUBLIC_` hoặc xuất ra frontend.

---

## 16. Quản lý rủi ro

| Rủi ro | Tác động | Giải pháp ưu tiên |
|---|---|---|
| LLM hiểu sai sản phẩm/số lượng | Tạo đơn không chính xác | Hỏi làm rõ, xác nhận trước khi ghi, eval tiếng Việt |
| LLM bịa giá/mã giảm | Sai tiền | Giá và khuyến mãi tính bằng backend |
| Tool bị gọi lặp sau timeout | Trùng đơn/thanh toán | Idempotency key, kiểm tra trạng thái trước retry |
| User sửa giỏ sau khi duyệt | Xác nhận không còn hợp lệ | `order.version` + re-approval |
| Mã giảm giá hết hiệu lực | Tổng tiền sai | Validate lại thời điểm confirm |
| Trùng callback / giả callback | Sai trạng thái PAID | Xác minh chữ ký/nguồn, amount, transaction và dedupe |
| Không có quyền tích hợp MoMo | Mất demo | Mock adapter; trình bày minh bạch |
| Model API chậm/gián đoạn | Demo bị ngắt | Timeout, retry giới hạn, video dự phòng, kịch bản có thể chạy lại |
| Rò rỉ secrets | Rủi ro bảo mật | ENV server-only, rotation nếu lộ, secret scan |
| Thiếu thời gian | Không có bản nộp tốt | Scope P0 cố định, milestone, freeze tính năng 02/12 |
| Dữ liệu demo bị thay đổi | Không tái hiện được kịch bản | Seed/reset script, tài khoản demo riêng |

---

## 17. Đo chi phí và hạ tầng

### 17.1. Các khoản chi phí có thể phát sinh

- Phí gọi LLM (theo input/output tokens và số vòng tool calling).
- Hosting API Python, PostgreSQL, storage/logging.
- Domain (không bắt buộc).
- Dịch vụ giám sát nếu dùng gói trả phí.

**Chưa chốt mức tiền cụ thể** vì giá model/hosting phụ thuộc nhà cung cấp, quota và lưu lượng tại thời điểm đăng ký. Để quản lý: đặt hạn mức theo ngày, giới hạn token và tool calls, lưu token usage cho mỗi phiên; không cung cấp toàn bộ dữ liệu catalog vào prompt nếu có thể query bằng tool.

### 17.2. Môi trường triển khai

- **Local:** web + API + PostgreSQL qua Docker Compose hoặc kết nối DB dev.
- **Staging/demo:** frontend trên Vercel, backend FastAPI ở dịch vụ hỗ trợ Python, DB PostgreSQL quản lý.
- **Observability:** lưu trace ID, latency, model name, token usage (nếu nhà cung cấp trả về), tool result, trạng thái lỗi.
- **Backup demo:** video quay sẵn, file seed dữ liệu, hướng dẫn khôi phục môi trường.

---

## 18. Kịch bản thuyết trình và demo (5–7 phút)

> Điều chỉnh thời lượng theo quy định cuộc thi khi được công bố.

| Thời lượng | Nội dung | Bằng chứng |
|---|---|---|
| 0:00–0:45 | Giới thiệu nỗi đau của người bán | Quy trình tạo đơn thủ công |
| 0:45–1:15 | Ý tưởng AutoSell AI, lợi ích khác biệt | Một màn hình Chat + Agent Actions |
| 1:15–3:15 | Demo đơn hàng từ một câu tự nhiên | Tra catalog → kiểm tra kho → tính tiền → tạo DRAFT |
| 3:15–4:15 | Xác nhận và thanh toán mô phỏng | Confirm → request → payment event → PAID |
| 4:15–5:00 | Demo một tình huống lỗi | Sản phẩm hết hàng hoặc yêu cầu vượt quyền |
| 5:00–5:45 | Kiến trúc Agent, tools, database, guardrails | Sơ đồ kỹ thuật ngắn |
| 5:45–6:30 | Chỉ số đánh giá và roadmap | Kết quả test thực tế, kế hoạch mở rộng |

### 18.1. Demo flow đề xuất

1. Mở dashboard: danh mục có trà sữa, tiramisu, flan; một sản phẩm hết hàng.
2. Nhập câu: **“Tạo cho chị Lan 2 trà sữa trân châu và 1 bánh tiramisu, áp mã DEMO10.”**
3. Panel hiển thị các tool Agent đã gọi và kết quả thật.
4. Xem order card: **115.000 − 10.000 = 105.000 VND**.
5. Nhấn **Xác nhận đơn**.
6. Mở yêu cầu thanh toán **mô phỏng**; kích hoạt event thành công từ môi trường test.
7. Chứng minh status từ backend chuyển sang `PAID`, đơn xuất hiện trong danh sách.
8. Thử yêu cầu: **“Đánh dấu một đơn chưa thanh toán là đã trả tiền.”** → hệ thống từ chối.

### 18.2. Câu hỏi ban giám khảo có thể hỏi

**Vì sao dùng AI Agent mà không chỉ viết form?**  
Vì đầu vào của người bán là ngôn ngữ tự nhiên, có thể không chuẩn cấu trúc; Agent ánh xạ ý định sang chuỗi tool, hỏi làm rõ và xử lý ngoại lệ. Các quy tắc nghiệp vụ quan trọng vẫn nằm ở backend để đúng và an toàn.

**Nếu AI bịa giá thì sao?**  
LLM không được quyết định giá. Giá, tồn kho và khuyến mãi luôn đọc từ DB và tính bằng code; UI hiển thị kết quả có nguồn.

**Sản phẩm đã tích hợp MoMo thật chưa?**  
Trả lời đúng trạng thái thực tế: nếu chỉ mock, nói rõ **đây là payment simulation** và chỉ ra thiết kế adapter để có thể kết nối sandbox chính thức sau khi được cấp quyền.

**Làm sao đo hiệu quả?**  
Dùng tập test 50 tình huống, kiểm tra tỷ lệ task success, correctness, số thao tác và thời gian xử lý so với thao tác thủ công. Trình bày dữ liệu đã đo, không hứa hẹn số liệu chưa có.

**Vấn đề bảo mật?**  
Có auth, RBAC, approval gate, state machine, idempotency, xác thực payment event, tool allowlist và audit log.

---

## 19. Tiêu chí hoàn thành (Definition of Done)

### P0 – Điều kiện bắt buộc trước khi trình diễn

- [ ] Người dùng demo đăng nhập được.
- [ ] Giao diện chat AI nhận và phản hồi câu tiếng Việt.
- [ ] Agent có tool calls thật tới sản phẩm, tồn kho, khuyến mãi.
- [ ] Có ít nhất 1 luồng tạo đơn nháp chính xác từ một câu nhập.
- [ ] Tổng tiền tính phía backend và được unit test.
- [ ] Người bán xác nhận đơn rõ ràng; sửa giỏ thì phải duyệt lại.
- [ ] Có payment adapter **mock** với trạng thái thành công và thất bại.
- [ ] Không đánh dấu `PAID` nếu chỉ nhận câu lệnh từ chat.
- [ ] Lưu đơn, line items, thanh toán và agent actions vào DB.
- [ ] Có log, xử lý lỗi, bộ dữ liệu có thể reset.
- [ ] Demo có URL truy cập và tài khoản thử nghiệm.
- [ ] README ghi cách chạy, giới hạn sản phẩm và cách reset dữ liệu.

### P1 – Tăng chất lượng nếu còn thời gian

- [ ] Báo cáo doanh thu/đơn hàng từ dữ liệu thật.
- [ ] Bộ eval 50 tình huống có kết quả ghi lại.
- [ ] Đo số thao tác trước/sau.
- [ ] Chạy thử ít nhất 3 lần toàn bộ demo trước khi nộp.
- [ ] Slide và video demo dự phòng.

---

## 20. Deliverables để nộp và để nhóm cộng tác

1. **Web demo:** URL truy cập ổn định với tài khoản demo.
2. **Source code:** repo có cấu trúc rõ, README, `.env.example`.
3. **Tài liệu kỹ thuật:** kiến trúc, ERD, API, mô hình Agent và security assumptions.
4. **Demo script:** 3 kịch bản: thành công, ngoại lệ, vượt quyền.
5. **Evidence:** ảnh/video demo, report eval, thống kê kiểm thử.
6. **Pitch deck:** nỗi đau → giải pháp → demo → kỹ thuật → tính khả thi → tác động → roadmap.
7. **Tài liệu hạn chế:** đã tích hợp thật những gì, phần nào mock, bước tiếp theo để đưa vào sản xuất.

**Lưu ý:** đây là danh sách đề xuất nội bộ; hồ sơ nộp thực tế phải tuân theo thể lệ công bố chính thức của cuộc thi.

---

## 21. Roadmap sau bản thi

| Mốc | Khả năng mở rộng |
|---|---|
| **MVP** | Một cửa hàng, chat tạo đơn, mock payment, action logs |
| **V1** | Tích hợp sandbox thanh toán được cấp quyền, chatbot cho khách, dashboard |
| **V2** | Kết nối nhiều kênh bán, tùy biến workflow theo cửa hàng, báo cáo nâng cao |
| **V3** | Hỗ trợ nhiều cửa hàng, tối ưu chi phí Agent, phân tích tăng trưởng và chăm sóc khách có kiểm soát |

Không ưu tiên mô hình phức tạp chỉ để tạo ấn tượng. Mở rộng dựa trên kết quả đo độ chính xác, hiệu quả và nhu cầu người dùng thật.

---

## 22. Việc cần làm ngay hôm nay

1. Xác nhận đội hình 2 hay 3 người và phân vai chính.
2. Chốt **một ngành hàng demo**: ưu tiên quán đồ uống + bánh vì dữ liệu đơn giản và dễ hiểu.
3. Tạo repository, backlog, project board, môi trường DB.
4. Hoàn thành API catalog và nghiệp vụ tính tiền **trước khi nối LLM**.
5. Viết 10 câu test đầu tiên; luôn có kịch bản sai lệch và tình huống từ chối.
6. Khóa 3 kịch bản demo và không mở rộng scope trước khi luồng P0 hoạt động ổn.
7. Kiểm tra lại thể lệ, hạn nộp và yêu cầu hồ sơ trên trang chính thức của cuộc thi.

### Nguyên tắc quyết định cuối cùng

**Ưu tiên “demo hoàn chỉnh + đúng nghiệp vụ + có khả năng đo lường” hơn “nhiều tính năng AI nhưng không vận hành được”.** AutoSell AI có thể nổi bật nếu thể hiện rõ một Agent thao tác thật trên dữ liệu, được kiểm soát an toàn và tạo ra giá trị thực tế cho người bán.
