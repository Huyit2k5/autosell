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
| `bedrock` | `BEDROCK_MODEL_ID`, `AWS_REGION` và `AWS_BEARER_TOKEN_BEDROCK` nếu xác thực bằng API key. Nếu để key trống, SDK dùng AWS profile hoặc IAM role. |
| `openai` | `OPENAI_API_KEY`, `OPENAI_MODEL_ID`. |
| `gemini` | `GEMINI_API_KEY`, `GEMINI_MODEL_ID`. |
| `openai-compatible` | `OPENAI_COMPATIBLE_BASE_URL`, `OPENAI_COMPATIBLE_API_KEY`, `OPENAI_COMPATIBLE_MODEL_ID`. |

Với model tự host, đặt base URL đến tiền tố API, ví dụ `https://ai.company.example/v1`. Backend AutoSell cần truy cập được máy chủ đó. Provider gửi key qua `Authorization: Bearer`. API cần hỗ trợ `/chat/completions`, gọi tool qua streaming và trả usage qua `stream_options.include_usage` để Agent theo dõi hạn mức token.

Sau khi cấu hình, chạy `npm run ai:smoke`. Lệnh kiểm tra model gọi tool thử một lần và trả lời qua stream sau khi nhận kết quả, dùng dữ liệu thử riêng. Xem [runbook EC2 Singapore](./aws-deployment.md) để chạy trên AWS.

## Kiểm thử chat và thanh toán

Chạy `npm run test:unit` cho tính giá, tìm món và phân quyền công cụ. Dùng PostgreSQL kiểm thử riêng, chạy `npm run db:migrate` và `npm run db:demo` trên DB đó, rồi đặt `TEST_DATABASE_URL` để chạy `npm run test:integration` và `npm run test:e2e`. Chạy `npm run build` trước Playwright và eval.

`npm run ai:eval` chạy 30 ca và xuất `test-results/autosell-eval.md`. Mặc định Playwright và eval dùng fixture Bedrock cục bộ để kiểm tra luồng ứng dụng. Đặt `TEST_BEDROCK_LIVE=1` để chạy với mô hình Bedrock đã cấu hình và đo chất lượng xử lý ngôn ngữ thực tế. Dùng DB demo mới cho mỗi lần đo vì bộ test tạo đơn và thay đổi tồn kho.

## Khuyến mãi theo khách và FAQ

`npm run db:demo` tạo mã `LAN5` cho hồ sơ Nguyễn Thu Lan. Trong **Trợ lý**, thử “Đặt 1 trà sữa trân châu cho Nguyễn Thu Lan, áp mã LAN5”. Khách trên trang đặt món nhận ưu đãi theo hồ sơ đã gắn với phiên khách. Khi phiên có nhiều hồ sơ, tên nhận đồ xác định hồ sơ trong phiên đó.

Chủ quán có thể tạo hoặc cập nhật mã bằng `POST /api/store/promotions` với các trường `code`, `customerId`, `type` (`FIXED` hoặc `PERCENT`), `value`, `minSpend`, `startAt`, `endAt` và `isActive`. Truyền `customerId: null` cho ưu đãi công khai. `startAt` và `endAt` dùng thời gian ISO 8601 có múi giờ. API dùng phiên đăng nhập của chủ quán.

Trong **Cài đặt quán**, điền chính sách giao hàng và đổi trả để trợ lý trả lời từ nội dung cửa hàng đã lưu. Khi chính sách đổi trả để trống, trợ lý báo cửa hàng chưa công bố chính sách đó.
