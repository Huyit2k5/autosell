import { loadEnvConfig } from "@next/env";
import { and, eq } from "drizzle-orm";
import { STORE_NAME, STORE_SLUG, type Product } from "../src/lib/domain";

loadEnvConfig(process.cwd());

const serveDemo = process.argv.includes("--demo");
const size = { code: "size", choices: [{ code: "m", label: "Size M", extra: 0 }, { code: "l", label: "Size L", extra: 5000 }] } as const;
const ice = { code: "ice", choices: [{ code: "normal", label: "Đá bình thường", extra: 0 }, { code: "less", label: "Ít đá", extra: 0 }, { code: "none", label: "Không đá", extra: 0 }] } as const;
const sugar = { code: "sugar", choices: [{ code: "normal", label: "Ngọt bình thường", extra: 0 }, { code: "less", label: "Ít ngọt", extra: 0 }, { code: "none", label: "Không đường", extra: 0 }] } as const;
const drinks = [
  ["TS01", "Trà sữa trân châu", "Trà sữa thơm béo, trân châu đường đen dai mềm.", "Trà sữa", 35000, 30, true],
  ["TS02", "Trà sữa ô long", "Hương ô long rang nhẹ, hậu vị trà thanh.", "Trà sữa", 38000, 20, true],
  ["TC01", "Trà đào", "Trà đen ủ lạnh với đào vàng giòn ngọt.", "Trà trái cây", 32000, 25, true],
  ["TC02", "Trà vải", "Trà thanh mát với vải thơm mọng nước.", "Trà trái cây", 34000, 0, true],
  ["CF01", "Cà phê sữa", "Cà phê phin đậm vị, hòa cùng sữa đặc.", "Cà phê", 28000, 20, false],
  ["CF02", "Bạc xỉu", "Sữa béo dịu với một lớp cà phê thơm.", "Cà phê", 32000, 15, false],
  ["MT01", "Matcha latte", "Matcha xanh mượt hòa cùng sữa tươi.", "Matcha", 42000, 12, true],
  ["NC01", "Nước cam", "Cam ép tươi, vị chua ngọt tự nhiên.", "Nước ép", 35000, 15, false],
] as const;
const desserts = [
  ["BK01", "Bánh tiramisu", "Bánh kem cà phê, phủ cacao.", 45000, 10],
  ["BK02", "Bánh flan", "Flan mềm với caramel.", 20000, 15],
  ["BK03", "Croissant", "Bánh sừng bò bơ.", 30000, 0],
] as const;

async function main() {
  const credentials = [
    { email: process.env.OWNER_EMAIL || "owner@quanha.local", password: process.env.OWNER_PASSWORD || (serveDemo ? "QuanHa-demo-owner!" : ""), name: "Chủ quán", role: "OWNER" },
    { email: process.env.STAFF_EMAIL || "staff@quanha.local", password: process.env.STAFF_PASSWORD || (serveDemo ? "QuanHa-demo-staff!" : ""), name: "Nhân viên", role: "STAFF" },
  ] as const;
  if (credentials.some(entry => entry.password.length < 12) || credentials[0].email.toLowerCase() === credentials[1].email.toLowerCase()) {
    throw new Error("Cần cấu hình hai email khác nhau và mật khẩu ít nhất 12 ký tự.");
  }
  const { db, closeDatabase } = await import("../src/server/db");
  const { stores, products, inventory, users, promotions, customers } = await import("../src/server/schema");
  const { hashPassword } = await import("../src/server/auth");
  const { replaceGroups } = await import("../src/server/catalog");
  const { customerSearchName } = await import("../src/server/customers");
  try {
    const accounts = await Promise.all(credentials.map(async ({ password, ...account }) => ({ ...account, email: account.email.toLowerCase(), passwordHash: await hashPassword(password) })));
    await db.transaction(async tx => {
      const storeValues = {
        slug: STORE_SLUG, name: STORE_NAME,
        address: process.env.STORE_ADDRESS || `Quầy nhận đồ ${STORE_NAME} (địa chỉ mẫu)`,
        hours: process.env.STORE_HOURS || "08:00–21:00",
        accepting: serveDemo,
      };
      await tx.insert(stores).values(storeValues).onConflictDoNothing();
      const [store] = await tx.select().from(stores).where(eq(stores.slug, storeValues.slug));
      if (!serveDemo && process.argv.includes("--update-passwords")) {
        for (const account of accounts) await tx.update(users).set({ passwordHash: account.passwordHash })
          .where(and(eq(users.email, account.email), eq(users.storeId, store.id), eq(users.role, account.role)));
      }
      await tx.insert(users).values(accounts.map(account => ({ ...account, storeId: store.id }))).onConflictDoNothing();
      if (!serveDemo) return;
      const lanId = "ce98e5ec-4faf-4021-bbee-1b525b8d88f8";
      await tx.insert(customers).values([
        { id: lanId, name: "Nguyễn Thu Lan" },
        { id: "cf2e3a04-f9cd-4533-817e-193ad87f7b4a", name: "Trần Ngọc Lan" },
        { id: "7da9af38-36b5-4e47-a27c-3bcd0c78f8fd", name: "Minh" },
      ].map(customer => ({ ...customer, storeId: store.id, searchName: customerSearchName(customer.name) }))).onConflictDoNothing();
      const now = new Date();
      const endAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      await tx.insert(promotions).values([
        { storeId: store.id, code: "DEMO10", type: "FIXED", value: 10000, minSpend: 100000, startAt: now, endAt },
        { storeId: store.id, code: "LAN5", type: "FIXED", value: 5000, customerId: lanId, startAt: now, endAt },
      ]).onConflictDoNothing();
      for (const [sku, name, description, price, stock] of desserts) {
        const [product] = await tx.insert(products).values({ storeId: store.id, sku, name, description, price, category: "Bánh ngọt" })
          .onConflictDoNothing().returning({ id: products.id });
        if (product) await tx.insert(inventory).values({ productId: product.id, stock });
      }
      for (const [sku, name, description, category, price, stock, withSugar] of drinks) {
        const [product] = await tx.insert(products).values({
          storeId: store.id, sku, name, description, category, price, image: `/drinks/${sku.toLowerCase()}.webp`,
        }).onConflictDoNothing().returning();
        if (!product) continue;
        await tx.insert(inventory).values({ productId: product.id, stock });
        const groups: Product["groups"] = (withSugar ? [size, sugar, ice] : [size, ice])
          .map(group => ({ code: group.code, choices: group.choices.map(choice => ({ ...choice })) }));
        await replaceGroups(tx, product.id, groups);
      }
    });
    console.log(serveDemo ? "Đã chuẩn bị cửa hàng và menu demo." : "Đã chuẩn bị cửa hàng và tài khoản vận hành.");
  } finally {
    await closeDatabase();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
