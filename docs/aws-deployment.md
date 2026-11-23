# Chạy demo AutoSell trên EC2 Singapore

Stack trong `infra/aws/stack.yml` tạo một EC2 `t4g.small` ARM64, ổ gp3 mã hóa, địa chỉ IPv4 công khai cố định và IAM instance profile giới hạn vào các ARN Bedrock đã chọn. Security group chỉ mở 80/443 và mở SSH cho một IPv4 quản trị `/32`. Compose chạy web, Postgres và Caddy trên cùng máy. AWS tính phí EC2, EBS, IPv4 và lượt gọi Bedrock theo tài khoản sử dụng.

## Kết nối AWS và kiểm tra mô hình

Cấu hình AWS CLI bằng cơ chế đăng nhập được tài khoản cấp. Với IAM Identity Center, chạy `aws configure sso --profile autosell-demo` rồi `aws sso login --profile autosell-demo`. Có thể dùng một profile sẵn có bằng cách thay `autosell-demo` trong các lệnh. Xác nhận tài khoản và region trước khi tạo tài nguyên.

```powershell
aws sts get-caller-identity --profile autosell-demo --region ap-southeast-1
$env:AWS_PROFILE = 'autosell-demo'
$env:AWS_REGION = 'ap-southeast-1'
$env:LLM_PROVIDER = 'bedrock'
$env:BEDROCK_MODEL_ID = 'apac.amazon.nova-lite-v1:0'
npm run ai:smoke
```

`apac.amazon.nova-lite-v1:0` là một inference profile có hỗ trợ Singapore. Dùng model ID khác nếu tài khoản được cấp model khác. Kiểm tra quyền truy cập model trong Bedrock trước khi chọn. [AWS Nova Lite](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-lite.html)

Khi dùng inference profile, lấy ARN của chính profile và các ARN model ở các region đích. Dùng danh sách đó cho tham số `BedrockResourceArns`.

```powershell
aws bedrock get-inference-profile --inference-profile-identifier $env:BEDROCK_MODEL_ID --region $env:AWS_REGION --profile $env:AWS_PROFILE --query '{Profile:inferenceProfileArn,Models:models[].modelArn}'
```

## Dựng EC2 và trỏ DNS

Chuẩn bị một public subnet có route tới Internet Gateway, EC2 key pair trong Singapore, IP SSH quản trị và một tên miền hoặc subdomain. Đặt cảnh báo ngân sách trong AWS Budgets theo mức credit được cấp.

```powershell
aws cloudformation deploy --profile autosell-demo --region ap-southeast-1 `
  --stack-name autosell-demo --template-file infra/aws/stack.yml --capabilities CAPABILITY_IAM `
  --parameter-overrides 'VpcId=vpc-REPLACE' 'PublicSubnetId=subnet-REPLACE' `
  'SshKeyName=REPLACE' 'AdminCidr=YOUR_PUBLIC_IP/32' 'BedrockResourceArns=PROFILE_ARN,MODEL_ARN_1,MODEL_ARN_2'

aws cloudformation describe-stacks --profile autosell-demo --region ap-southeast-1 --stack-name autosell-demo --query 'Stacks[0].Outputs'
```

Tạo bản ghi `A` trỏ subdomain vào `PublicIpv4`. Sau khi SSH bằng `ec2-user`, chờ bootstrap hoàn tất với `cloud-init status --wait`. Máy dùng IMDSv2 và cấp instance-role credentials cho container thông qua AWS SDK. [Cấu hình IMDS trên EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-IMDS-new-instances.html)

## Đưa ứng dụng lên máy

Build image ARM64 ở máy phát triển để máy demo chỉ cần nạp image và chạy. Trên máy x86, dùng Buildx với driver `docker-container` để có thể chạy bước build qua giả lập ARM64. Tạo builder một lần bằng `docker buildx create --name autosell-arm-check --driver docker-container`. Chuyển image, `compose.yml` và `Caddyfile` qua SSH, hoặc dùng image ARM64 từ registry mà máy có quyền đọc.

```powershell
docker buildx build --builder autosell-arm-check --platform linux/arm64 --load -t autosell-web:local .
docker image inspect autosell-web:local --format '{{.Architecture}}'
docker save -o autosell-web-arm64.tar autosell-web:local
scp autosell-web-arm64.tar compose.yml Caddyfile ec2-user@YOUR_PUBLIC_IP:/opt/autosell/
```

Trên VM, lưu `/opt/autosell/.env` với quyền `0600`. Cấu hình `SITE_HOSTNAME` là subdomain, `AWS_REGION=ap-southeast-1`, `LLM_PROVIDER=bedrock`, `BEDROCK_MODEL_ID` đã smoke test, và `PAYMENT_MODE=mock`. Để `AWS_BEARER_TOKEN_BEDROCK` trống khi dùng IAM instance profile. Nếu dùng API key Bedrock hoặc model khác, xem [cấu hình model](./README.md#cấu-hình-model-cho-agent). Tạo mật khẩu Postgres dạng hex để dùng an toàn trong `DATABASE_URL`. Tạo `PAYMENT_WEBHOOK_SECRET` riêng, tối thiểu 32 byte. Đặt hai mật khẩu tài khoản demo riêng có ít nhất 12 ký tự.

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

Kiểm tra URL HTTPS, endpoint `/api/shop/quan-ha/menu` và luồng chat tới thanh toán. Chạy smoke test trong container trên VM để kiểm chứng model và cách xác thực đã cấu hình. PostgreSQL lưu trên named volume. Đơn chat trừ kho khi cửa hàng duyệt thành công. Sự kiện thanh toán hợp lệ chỉ cập nhật trạng thái và ghi doanh thu một lần.
