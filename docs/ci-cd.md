# CI/CD lên AWS (GitHub Actions, ECR, SSM)

Mỗi lần push vào `main`, workflow [.github/workflows/ci.yml](../.github/workflows/ci.yml) chạy kiểm thử rồi tự triển khai lên EC2:

1. `check`: typecheck, unit test, build.
2. `database-tests`: integration test và e2e Playwright trên Postgres tạo sẵn trong Actions.
3. `deploy` (chỉ trên `main`): build image ARM64, đẩy lên ECR với thẻ là mã commit, rồi gửi lệnh qua SSM để EC2 kéo image, sao lưu DB, chạy migration và khởi động lại.

Không có cổng nào mở thêm và GitHub không giữ khóa AWS lâu dài. Workflow lấy quyền tạm thời qua OIDC, và role chỉ dùng được từ đúng repository và nhánh `main`.

Nếu health check sau deploy thất bại, [infra/aws/deploy.sh](../infra/aws/deploy.sh) tự đưa `WEB_IMAGE` về bản trước. Migration không được hoàn tác, nên migration mới phải tương thích với bản image trước đó.

## Thiết lập một lần

### 1. Sao lưu DB (khuyến nghị)
```bash
docker compose exec -T db pg_dump -U quanha quanha > backup.sql
```

### 2. Tạo stack CI/CD
Trên AWS console, vùng **Singapore**, mở CloudFormation, bấm **Create stack, With new resources**, tải lên `infra/aws/cicd.yml`:
- `GitHubRepo`: `Huyit2k5/autosell` (phân biệt hoa thường).
- `GitHubBranch`: `main`.
- `GitHubSubject`: lấy bằng `gh api repos/Huyit2k5/autosell/actions/oidc/customization/sub --jq .sub_claim_prefix` (dạng `repo:Huyit2k5@<id>/autosell@<id>`). Bắt buộc khi repo dùng subject bất biến (`use_immutable_subject: true`), nếu để trống job deploy báo `Not authorized to perform sts:AssumeRoleWithWebIdentity`. Repo cũ không bật chế độ này thì để trống.
- `InstanceId`: mã `i-...` của máy EC2 hiện tại (EC2, Instances).
- `CreateGitHubOidcProvider`: để `true`. Nếu tài khoản đã có OIDC provider của GitHub và lỗi báo đã tồn tại, đặt `false` và điền ARN vào `ExistingGitHubOidcProviderArn`.
- Ở bước cuối, tick ô **I acknowledge that AWS CloudFormation might create IAM resources**.

Sau khi `CREATE_COMPLETE`, tab **Outputs** có `RepositoryUri`, `DeployRoleArn` và `InstanceProfileName`.

### 3. Gắn quyền cho máy EC2 hiện tại
EC2, Instances, chọn máy, **Actions, Security, Modify IAM role**, chọn `InstanceProfileName`, rồi **Update IAM role**. Việc này không thay máy và không mất dữ liệu.

Sau vài phút, Systems Manager, **Fleet Manager** phải hiện máy ở trạng thái **Online**. Nếu chưa, SSH vào máy và chạy `sudo systemctl restart amazon-ssm-agent`.

### 4. Khai báo biến trên GitHub
Repository, **Settings, Secrets and variables, Actions, Variables**, thêm:

| Biến | Giá trị |
|---|---|
| `AWS_REGION` | `ap-southeast-1` |
| `AWS_ROLE_ARN` | `DeployRoleArn` ở bước 2 |
| `EC2_INSTANCE_ID` | mã `i-...` của máy |
| `ECR_REPOSITORY` | `autosell-web` (mặc định, có thể bỏ qua) |
| `BUILD_RUNNER` | chỉ đặt `ubuntu-latest` nếu repo không có runner ARM (khi đó build qua QEMU, chậm) |

Đây là các giá trị không bí mật. Job `deploy` chỉ chạy khi `AWS_ROLE_ARN` đã có.

### 5. Chạy lần đầu
Merge vào `main` (hoặc **Actions, CI and deploy, Run workflow** trên `main`). Deploy đầu tiên thay image `autosell-web:local` đang chạy bằng image từ ECR. `.env` trên máy chỉ được thêm đúng một dòng `WEB_IMAGE=...`.

## Dùng hằng ngày
- Mở pull request: chỉ chạy kiểm thử.
- Merge vào `main`: kiểm thử, rồi deploy.
- Xem kết quả deploy ở log của job `deploy`: in ra đầu ra và lỗi của lệnh trên máy.
- Quay về bản cũ thủ công: trên máy, sửa `WEB_IMAGE` trong `/opt/autosell/.env` về thẻ cũ rồi `docker compose up -d --no-build`. ECR giữ 15 image gần nhất. Bản sao lưu DB trước mỗi lần deploy nằm ở `/opt/autosell/backups` (giữ 5 bản).

## Máy EC2 tạo mới
Nếu dựng lại stack chính, điền `InstanceProfileName` (đầu ra của `cicd.yml`) để máy mới có quyền ngay từ đầu. Để trống khi cập nhật stack đang chạy, vì thay launch template sẽ buộc thay máy.
