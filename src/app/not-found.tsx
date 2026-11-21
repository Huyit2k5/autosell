import Link from "next/link";
import { Empty } from "@/components/common";
import { SHOP_PATH } from "@/lib/domain";

export default function NotFound() {
  return <main className="shell interior"><Empty title="Không tìm thấy trang" text="Kiểm tra lại địa chỉ hoặc quay về thực đơn.">
    <Link className="button" href={SHOP_PATH}>Về thực đơn</Link>
  </Empty></main>;
}
