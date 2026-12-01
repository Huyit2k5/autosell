# Chạy demo AutoSell trên EC2 Singapore

Stack trong `infra/aws/stack.yml` tạo một EC2 `t4g.small` ARM64, ổ gp3 mã hóa, và địa chỉ IPv4 công khai cố định. Security group chỉ mở 80/443 và mở SSH cho một IPv4 quản trị `/32`. Compose chạy web, Postgres và Caddy trên cùng máy. AWS tính phí EC2, EBS và IPv4 theo tài khoản sử dụng. Model chạy ở nhà cung cấp bên ngoài (OpenAI-compatible, OpenAI hoặc Gemini) và tính phí riêng.

## Kết nối AWS

Cấu hình AWS CLI bằng cơ chế đăng nhập được tài khoản cấp. Với IAM Identity Center, chạy `aws configure sso --profile autosell-demo` rồi `aws sso login --profile autosell-demo`. Có thể dùng một profile sẵn có bằng cách thay `autosell-demo` trong các lệnh. Xác nhận tài khoản và region trước khi tạo tài nguyên.

```powershell
aws sts get-caller-identity --profile autosell-demo --region ap-southeast-1
```

Model của Agent cấu hình trên VM ở bước đưa ứng dụng lên máy, rồi kiểm tra bằng `npm run ai:smoke`.

## Dựng EC2 và trỏ DNS

Chuẩn bị một public subnet có route tới Internet Gateway, EC2 key pair trong Singapore, IP SSH quản trị và một tên miền hoặc subdomain. Đặt cảnh báo ngân sách trong AWS Budgets theo mức credit được cấp.

```powershell
aws cloudformation deploy --profile autosell-demo --region ap-southeast-1 `
  --stack-name autosell-demo --template-file infra/aws/stack.yml `
  --parameter-overrides 'VpcId=vpc-REPLACE' 'PublicSubnetId=subnet-REPLACE' `
  'SshKeyName=REPLACE' 'AdminCidr=YOUR_PUBLIC_IP/32'

aws cloudformation describe-stacks --profile autosell-demo --region ap-southeast-1 --stack-name autosell-demo --query 'Stacks[0].Outputs'
```

Tạo bản ghi `A` trỏ subdomain vào `PublicIpv4`. Sau khi SSH bằng `ec2-user`, chờ bootstrap hoàn tất với `cloud-init status --wait`. Máy bắt buộc IMDSv2. [Cấu hình IMDS trên EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-IMDS-new-instances.html)

## Đưa ứng dụng lên máy

Build image ARM64 ở máy phát triển để máy demo chỉ cần nạp image và chạy. Trên máy x86, dùng Buildx với driver `docker-container` để có thể chạy bước build qua giả lập ARM64. Tạo builder một lần bằng `docker buildx create --name autosell-arm-check --driver docker-container`. Chuyển image, `compose.yml` và `Caddyfile` qua SSH, hoặc dùng image ARM64 từ registry mà máy có quyền đọc.

```powershell
docker buildx build --builder autosell-arm-check --platform linux/arm64 --load -t autosell-web:local .
docker image inspect autosell-web:local --format '{{.Architecture}}'
docker save -o autosell-web-arm64.tar autosell-web:local
scp autosell-web-arm64.tar compose.yml Caddyfile ec2-user@YOUR_PUBLIC_IP:/opt/autosell/
```

Trên VM, lưu `/opt/autosell/.env` với quyền `0600`. Cấu hình `SITE_HOSTNAME` là subdomain, `PAYMENT_MODE=mock` và biến của provider model, ví dụ `LLM_PROVIDER=openai-compatible` cùng `OPENAI_COMPATIBLE_BASE_URL`, `OPENAI_COMPATIBLE_API_KEY`, `OPENAI_COMPATIBLE_MODEL_ID`. Xem [cấu hình model](./README.md#cấu-hình-model-cho-agent). VM phải truy cập được máy chủ model (VPN hoặc mạng nội bộ nếu địa chỉ là IP riêng). Tạo mật khẩu Postgres dạng hex để dùng an toàn trong `DATABASE_URL`. Tạo `PAYMENT_WEBHOOK_SECRET` riêng, tối thiểu 32 byte. Đặt hai mật khẩu tài khoản demo riêng có ít nhất 12 ký tự.

```bash
cd /opt/autosell
umask 077
touch .env
chmod 600 .env
docker load -i autosell-web-arm64.tar
docker compose up -d db
docker compose run --rm --no-deps web npm run db:migrate
docker compose run --rm --no-deps web npm run db:demo
docker compose run --rm --no-deps web npm run ai:smoke
docker compose up -d --no-build
```

Kiểm tra URL HTTPS, endpoint `/api/shop/quan-ha/menu` và luồng chat tới thanh toán. Chạy smoke test trong container trên VM để kiểm chứng model và khóa API đã cấu hình. PostgreSQL lưu trên named volume. Đơn chat trừ kho khi cửa hàng duyệt thành công. Sự kiện thanh toán hợp lệ chỉ cập nhật trạng thái và ghi doanh thu một lần.

## Tự động deploy

Để mỗi lần push vào `main` tự kiểm thử và triển khai lên máy này, xem [ci-cd.md](./ci-cd.md).
