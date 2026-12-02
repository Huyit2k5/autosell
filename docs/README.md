# TwoChickens · Website bán đồ uống mang đi

Khách đặt từ menu và nhận tại quầy. Người bán xử lý đơn, theo dõi pha chế, quản lý tồn và ghi nhận tiền mặt đã thu.

## Chạy bản demo trên máy

Yêu cầu Node.js 24 và PostgreSQL 17. Có thể dùng Docker cho cơ sở dữ liệu.

```sh
docker run --name quanha-db -e POSTGRES_USER=quanha -e POSTGRES_DB=quanha -e POSTGRES_PASSWORD=dev-local-only -p 127.0.0.1:5432:5432 -v quanha-local-db:/var/lib/postgresql/data -d postgres:17-alpine
npm ci
npm run db:migrate
npm run db:demo
npm run dev
```

Trước khi chạy lệnh npm, sao chép `.env.example` thành `.env.local` và dùng kết nối PostgreSQL trong file mẫu. Nếu container đã tồn tại, dùng `docker start quanha-db`. Mở [thực đơn](http://localhost:3000/shop/quan-ha) và [inbox](http://localhost:3000/login) ở hai phiên trình duyệt.

| Vai trò | Email demo | Mật khẩu demo |
|---|---|---|
| Chủ quán | `owner@quanha.local` | `QuanHa-demo-owner!` |
| Nhân viên | `staff@quanha.local` | `QuanHa-demo-staff!` |

`db:demo` bổ sung menu mẫu và tài khoản vào cơ sở dữ liệu demo. Lệnh có thể chạy lại và giữ lại nội dung vận hành hiện có. Mật khẩu demo chỉ dành cho cơ sở dữ liệu thử nghiệm.

## Triển khai HTTPS với Docker Compose

1. Trỏ tên miền của quán về địa chỉ máy chủ và mở cổng 80/443. Trên máy chủ, sao chép `.env.example` thành `.env`. Đặt `SITE_HOSTNAME` bằng tên miền, `POSTGRES_PASSWORD` bằng chuỗi ngẫu nhiên hệ hex, tạo hai mật khẩu riêng ít nhất 12 ký tự và nhập địa chỉ, giờ nhận đồ.
2. Chạy các lệnh sau để tạo schema và tài khoản vận hành. Cửa hàng khởi tạo ở trạng thái tạm dừng.

```sh
docker compose build web
docker compose up -d --wait db
docker compose run --rm web npm run db:migrate
docker compose run --rm web npm run db:seed
docker compose up -d
```

3. Mở địa chỉ HTTPS, đăng nhập Owner, tạo sản phẩm và nhập tồn. Kiểm tra đúng địa chỉ nhận đồ rồi bật nhận đơn ở **Cài đặt quán**.
4. Khi cập nhật bản phát hành, thực hiện sao lưu trước, build ảnh, chạy migration rồi khởi tạo lại các dịch vụ bằng `docker compose up -d`. Lệnh `npm run db:seed -- --update-passwords` trong container cập nhật mật khẩu được cấu hình cho các email vận hành đã tồn tại.

### Sao lưu và khôi phục

Lưu bản sao ra ngoài máy chủ sau mỗi đợt bán và trước khi cập nhật.

```sh
docker compose exec -T db pg_dump -U quanha -d quanha --no-owner -Fc -f /tmp/quanha.dump
docker compose cp db:/tmp/quanha.dump ./quanha.dump
```

Kiểm tra định kỳ bằng cách khôi phục vào một cơ sở dữ liệu riêng và đối chiếu số đơn, tồn cùng tổng tiền đã thu.

```sh
docker compose cp ./quanha.dump db:/tmp/quanha-check.dump
docker compose exec -T db createdb -U quanha quanha_restore_check
docker compose exec -T db pg_restore -U quanha -d quanha_restore_check --no-owner --exit-on-error /tmp/quanha-check.dump
docker compose exec -T db psql -U quanha -d quanha_restore_check -c "SELECT count(*) FROM orders;"
```

Chọn tên cơ sở dữ liệu thử mới cho mỗi lần kiểm tra. Khi cần phục hồi vận hành, tạm dừng người bán và lưu bản hiện tại trước, rồi chuyển ứng dụng sang cơ sở dữ liệu mới từ bản sao đã đối chiếu.

## Checklist tại quầy

- **Mở ca.** Chủ quán kiểm tra tồn khả dụng, món tạm hết, giờ nhận và trạng thái nhận đơn.
- **Nhận đơn.** Nhân viên kiểm tra món và ghi chú, xác nhận, bấm **Bắt đầu pha** và **Sẵn sàng nhận** đúng thời điểm.
- **Giao đồ.** Đối chiếu mã, thu tiền mặt và giao đồ, rồi xác nhận trong inbox.
- **Đóng ca.** Tạm dừng nhận đơn mới, xử lý các đơn đang mở và đối soát tổng thu trong **Lịch sử đơn**.

## Kiểm thử

`npm run typecheck` kiểm tra TypeScript và `npm run build` kiểm tra bản build Next.js. Chạy bài kiểm thử đầu cuối với một cơ sở dữ liệu demo riêng vì bài kiểm thử ghi đơn và điều chỉnh tồn.

```sh
npx playwright install chromium
npm run test:e2e
```

`TEST_BASE_URL` đổi địa chỉ web kiểm thử. `TEST_BROWSER_PATH` trỏ đến Chrome hoặc Chromium đã cài để dùng trình duyệt đó. Các bài kiểm thử dùng hai tài khoản demo trong bảng trên.

Sau khi build và chuẩn bị một cơ sở dữ liệu kiểm thử bằng `db:migrate` và `db:demo`, đặt `TEST_DATABASE_URL` trỏ đến cơ sở dữ liệu đó. Playwright sẽ tự chạy ứng dụng ở cổng 3100 và tắt khi kiểm thử xong.

## Ảnh demo

Bộ ảnh trong `public/drinks/` được tạo bằng ImageGen và chuyển sang WebP. Hai yêu cầu tạo ảnh gồm bộ ảnh studio dạng lưới 3 × 3 cho tám đồ uống Việt Nam trên nền pastel và ảnh bìa ngang với trà đào đá, matcha latte, nền vàng bơ cùng ánh sáng ban ngày. Các ảnh đại diện cho menu mẫu của TwoChickens.
## Cấu hình model cho Agent

Chọn `LLM_PROVIDER` trong `.env.local` khi chạy local hoặc `.env` của Docker Compose. Điền model ID được cấp trên nhà cung cấp tương ứng. Lưu API key trong cấu hình backend.

| `LLM_PROVIDER` | Biến cần điền |
|---|---|
| `openai` | `OPENAI_API_KEY`, `OPENAI_MODEL_ID`. |
| `gemini` | `GEMINI_API_KEY`, `GEMINI_MODEL_ID`. |
| `openai-compatible` | `OPENAI_COMPATIBLE_BASE_URL`, `OPENAI_COMPATIBLE_API_KEY`, `OPENAI_COMPATIBLE_MODEL_ID`. |

Với model tự host, đặt base URL đến tiền tố API, ví dụ `https://ai.company.example/v1`. Backend AutoSell cần truy cập được máy chủ đó. Provider gửi key qua `Authorization: Bearer`. API cần hỗ trợ `/chat/completions`, gọi tool qua streaming và trả usage qua `stream_options.include_usage` để Agent theo dõi hạn mức token.

Để giảm chi phí, đặt thêm `OPENAI_COMPATIBLE_FAST_MODEL_ID` (model rẻ, nhanh). Bộ định tuyến bằng luật trong `src/server/agent/router.ts` gửi câu hỏi thông thường của khách và bản tin đầu ngày sang model này. Người bán, câu hỏi dinh dưỡng, tin dài hoặc tin có từ khóa thao tác (đặt, thêm, bớt, đổi, hủy, chốt, giỏ hàng, mã giảm giá) luôn dùng `OPENAI_COMPATIBLE_MODEL_ID`. Để trống biến này thì mọi lượt dùng một model. Mỗi lượt ghi tầng đã chọn vào metadata Langfuse (`route`) và model đã dùng vào `agent_runs`.

Với DeepSeek, đặt `OPENAI_COMPATIBLE_BASE_URL=https://api.deepseek.com`, model mạnh `deepseek-v4-pro` và model nhanh `deepseek-flash`. Khi base URL là `api.deepseek.com`, backend tự gửi `thinking: {"type":"disabled"}` vì chế độ suy luận mặc định đòi trả lại `reasoning_content` ở mỗi lượt gọi tool, điều mà SDK không làm.

Mỗi người dùng chat có thể mở nhiều phiên: nút **Phiên mới** bắt đầu cuộc trò chuyện khác, nút đồng hồ mở lại phiên cũ. Phiên dài được tự tóm tắt bằng model nhanh (xem `compactConversation` trong `src/server/agent/conversations.ts`), và lượt tóm tắt tính vào `DAILY_TOKEN_BUDGET`. Chủ quán còn có thể nhắn trợ lý để nhập thêm tồn kho hoặc thêm món mới: trợ lý chỉ tạo thẻ đề xuất, chỉ khi chủ quán bấm **Xác nhận** thì hệ thống mới ghi.

Sau khi cấu hình, chạy `npm run ai:smoke`. Lệnh kiểm tra model gọi tool thử một lần và trả lời qua stream sau khi nhận kết quả, dùng dữ liệu thử riêng. Xem [runbook EC2 Singapore](./aws-deployment.md) để chạy trên AWS.

## Thông báo đơn mới qua Zalo Bot

Khi khách đặt đơn từ menu, backend gửi một tin cho chủ quán qua [Zalo Bot](https://bot.zapps.me/docs): mã đơn, tên khách, các món, tổng tiền, ghi chú và đường dẫn tới hộp đơn. Việc này do luật làm, không tốn token AI, và nếu gửi lỗi thì đơn vẫn được tạo bình thường (xem `src/server/zalo.ts`). Gói Basic miễn phí cho 3.000 tin mỗi tháng và 50 người dùng cho mỗi bot.

1. Trong Zalo, nhắn "Zalo Bot Manager", chọn **Tạo bot** (tên bắt đầu bằng "Bot"). Token được gửi về Zalo của bạn.
2. Trên server, đặt `ZALO_BOT_TOKEN` và `ZALO_WEBHOOK_SECRET` (chuỗi ngẫu nhiên 8 đến 256 ký tự) trong `.env`, rồi `docker compose up -d web`.
3. Đăng ký webhook: `npm run zalo:webhook -- https://tên-miền-của-bạn`. Bot sẽ gửi sự kiện tới `/api/webhooks/zalo`, kiểm tra header `X-Bot-Api-Secret-Token`.
4. Nhắn một tin bất kỳ cho bot: bot trả lời mã chat của bạn. Đặt mã đó vào `ZALO_CHAT_IDS` (nhiều người thì cách nhau bằng dấu phẩy) và khởi động lại `web`. Để trống `ZALO_BOT_TOKEN` hoặc `ZALO_CHAT_IDS` thì tính năng gửi thông báo tắt.

Mỗi chat chỉ được bot trả lời mã tối đa 3 lần trong 10 phút. Một bot Zalo chỉ có một webhook, nên đăng ký webhook sẽ thay webhook cũ của bot đó. Khi chưa có webhook (chạy local), `npm run zalo:chat-id` thay cho bước 3 và 4: nhắn bot rồi script in ra mã chat bằng `getUpdates`. Đơn do chủ quán tạo trong trợ lý không gửi tin, vì chủ quán đang ở trong ứng dụng.


## Kiểm thử chat và thanh toán

Chạy `npm run test:unit` cho tính giá, tìm món và phân quyền công cụ. Dùng PostgreSQL kiểm thử riêng, chạy `npm run db:migrate` và `npm run db:demo` trên DB đó, rồi đặt `TEST_DATABASE_URL` để chạy `npm run test:integration` và `npm run test:e2e`. Chạy `npm run build` trước Playwright và eval.

`npm run ai:eval` chạy 54 ca gồm tìm món, tư vấn, giỏ hàng, topping theo từng ly, calo theo cấu hình món, hội thoại nhiều lượt, giới hạn phạm vi, phân quyền, thanh toán giả lập và cách ly dữ liệu. Báo cáo ghi tỷ lệ đạt theo nhóm, công cụ gọi thành công, độ trễ, token và nguyên nhân từng ca chưa đạt.

Mặc định eval dùng model fixture cục bộ và ghi `test-results/autosell-eval.md`. Đặt `TEST_AI_LIVE=1` và `LLM_PROVIDER` tương ứng với model đã cấu hình để đo qua API thật và ghi `test-results/autosell-eval-live.md`. Mỗi lần chạy cần một DB demo mới trong `TEST_DATABASE_URL` vì eval tạo đơn và đổi tồn kho. Khi chạy đồng thời, đặt `EVAL_PORT` khác nhau cho mỗi lần chạy.

Các ca tư vấn, báo giá và từ chối thao tác còn đối chiếu phiên bản đơn trong PostgreSQL để phát hiện thay đổi ngoài yêu cầu. Báo cáo qua API thật chịu hạn mức token của ứng dụng. Khi cần chạy cả bộ trong một ngày, đặt `DAILY_TOKEN_BUDGET` đủ lớn trong phiên chạy eval trên DB demo.

Dùng `EVAL_CASE_IDS` với danh sách mã ca phân cách bằng dấu phẩy để chạy nhanh một nhóm. `EVAL_RUN_NAME` thêm hậu tố vào tên báo cáo để giữ kết quả của từng lượt. Khi chạy bằng model thật, đặt `EVAL_CASE_FILE=evals/order-regressions.jsonl` để kiểm tra thêm các cách diễn đạt về đặt bằng mặc định, hỏi giá, mã hết hạn và sửa số lượng.

## Chat khách và giỏ hàng

Agent trên trang đặt món không tạo đơn. Nó hỏi như nhân viên quầy về size, đường, đá và topping còn thiếu, tư vấn khi cần, rồi gọi `set_cart` để điền giỏ hàng. Sau đó giao diện hiện hộp thoại **Mua tiếp** hoặc **Về giỏ hàng**. Khách kiểm tra món, nhập tên nhận đồ và bấm **Gửi đơn cho quán** ở trang giỏ hàng như khi chọn từ menu (tiền mặt tại quầy). Mỗi tin nhắn gửi kèm giỏ hiện tại nên agent sửa được giỏ thay vì ghi đè. Trang giỏ hàng chưa có ô nhập mã giảm giá.

Đơn nháp chờ duyệt và thanh toán QR giờ chỉ dành cho đơn người bán soạn trong **Trợ lý**.

## Topping và tùy chọn của từng ly

Chạy migration trước khi dùng code mới. Các món hiện có giữ lựa chọn đầu tiên làm mặc định. Các đơn đã lưu vẫn hiển thị theo dữ liệu lúc lập đơn. Tạo DB demo mới để lấy menu mẫu có topping. Trên DB đang dùng, chủ quán cấu hình topping, giá, giới hạn và mặc định của từng món trong **Sản phẩm**. Nhân viên mở mục **Topping** trên hàng của món để đổi trạng thái còn bán. Mỗi topping gọi thêm tính một phần trên mỗi ly của dòng.

Trong chat khách, thử “Cho 2 trà sữa trân châu. Một ly M ít ngọt, một ly L không đá thêm pudding. Báo tổng trước nhé.” Tổng demo là 82.000 đồng. Sau khi gửi “Chốt đơn đó giúp mình”, agent đưa đúng hai dòng đó vào giỏ hàng của khách. Pudding chỉ xuất hiện trên dòng size L. Trang giỏ hàng tính lại giá, nên khách thấy giá mới nếu phụ thu đã đổi. Chạy các mã `T01,T02,T03,T04,T05` để kiểm tra riêng các tình huống topping.

Agent gợi ý topping còn bán cùng phụ thu khi đơn nháp có món phù hợp. Khách có thể nhắn thêm topping, xem lại đơn nháp rồi bấm **Gửi đơn cho quán**. Sau bước này, đơn xuất hiện trong hộp đơn để quán xác nhận.

## Calo trên thực đơn

Chạy migration để thêm cấu hình calo. Trong **Sản phẩm**, chủ quán nhập kcal mỗi phần theo size và mức đường, cùng kcal của từng phần topping gọi thêm. Giá trị cơ sở đã bao gồm thành phần trong công thức mặc định. Bật tùy chọn đổi đá giữ nguyên calo nếu định lượng nguyên liệu có calo thực sự giữ nguyên. Menu lọc theo cấu hình mặc định, còn hộp chọn món và giỏ cập nhật theo lựa chọn thực tế. Tổng kcal của giỏ xuất hiện khi có đủ số liệu cho mọi dòng.

### Calo tự tính từ công thức

Thay vì gõ kcal từng size và mức đường, chủ quán có thể khai báo **công thức**. Trong **Sản phẩm**, mục *Nguyên liệu và calo* lưu kcal mỗi 100 g hoặc 100 ml của từng nguyên liệu. Trong biểu mẫu món, mục *Công thức* liệt kê nguyên liệu và số gram mỗi phần theo từng size. Đánh dấu *Theo mức đường* cho nguyên liệu đường hoặc syrup, vì phần này nhân 1, 0,5 và 0 với mức `normal`, `less` và `none`. Topping có thể gắn một nguyên liệu và số gram để tự có kcal.

Calo của món có công thức được tính lại mỗi lần đọc thực đơn (`withDerivedNutrition` trong `src/lib/nutrition.ts`), nên món mới có kcal ngay khi lưu và mọi món dùng nguyên liệu đó đổi theo khi sửa nguyên liệu. Thiếu nguyên liệu, số gram của một size hoặc mức đường lạ thì cấu hình đó không có số, không bị ước đoán. Trường nguồn (công thức hoặc demo) chỉ để người bán phân biệt dữ liệu, khách không thấy nhãn đó. Công thức không xuất hiện trên thực đơn công khai.

Agent có tool `get_nutrition_breakdown` để trả lời "ly này gồm những gì": kcal từng nguyên liệu và topping. Khách chỉ thấy kcal, người bán thấy thêm số gram. Món chưa có công thức chỉ có tổng kcal. Bản demo có công thức cho Trà đào; DB demo đã tạo từ trước cần nhập công thức này qua giao diện hoặc tạo lại DB.

DB demo mới có số liệu minh họa trên năm món. Hỏi Agent “Gợi ý cho mình một ly trà trái cây ít ngọt, dưới 150 kcal và 40.000đ. Nếu thêm thạch dừa thì còn trong giới hạn không?” Trà đào M ít ngọt có 115 kcal demo, thêm thạch dừa thành 145 kcal và 37.000đ. Chạy `N01,N02,N03,N04,N05` để kiểm tra các ca calo và phạm vi tư vấn.

Cách trình bày số liệu theo khẩu phần, tùy chọn và giỏ tham khảo từ [Starbucks](https://www.starbucks.com/menu/product/407/iced/nutrition), [Gong Cha Việt Nam](https://gongcha.com.vn/en/6-buoc-order/) và [McDonald’s](https://www.mcdonalds.com/us/en-us/about-our-food/nutrition-calculator.html).

## Khuyến mãi theo khách và FAQ

`npm run db:demo` tạo mã `LAN5` cho hồ sơ Nguyễn Thu Lan. Trong **Trợ lý**, thử “Đặt 1 trà sữa trân châu cho Nguyễn Thu Lan, áp mã LAN5”. Khách trên trang đặt món nhận ưu đãi theo hồ sơ đã gắn với phiên khách. Khi phiên có nhiều hồ sơ, tên nhận đồ xác định hồ sơ trong phiên đó.

Chủ quán có thể tạo hoặc cập nhật mã bằng `POST /api/store/promotions` với các trường `code`, `customerId`, `type` (`FIXED` hoặc `PERCENT`), `value`, `minSpend`, `startAt`, `endAt` và `isActive`. Truyền `customerId: null` cho ưu đãi công khai. `startAt` và `endAt` dùng thời gian ISO 8601 có múi giờ. API dùng phiên đăng nhập của chủ quán.

Trong **Cài đặt quán**, điền chính sách giao hàng và đổi trả để trợ lý trả lời từ nội dung cửa hàng đã lưu. Khi chính sách đổi trả để trống, trợ lý báo cửa hàng chưa công bố chính sách đó.
