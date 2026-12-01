import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { NextRequest, NextResponse } from "next/server";
import { db } from "./db";
import { AppError } from "./errors";
import { guestSessions, rateLimits, sellerSessions, users } from "./schema";

const deriveKey = promisify(scrypt);
const randomToken = () => randomBytes(32).toString("base64url");
export const tokenHash = (value: string) => createHash("sha256").update(value).digest("hex");
export const GUEST_COOKIE = "qh_guest";
export const SELLER_COOKIE = "qh_seller";
export const GUEST_AGE = 60 * 60 * 24 * 30;
export const SELLER_AGE = 60 * 60 * 12;
const expiresIn = (seconds: number) => new Date(Date.now() + seconds * 1000);

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = await deriveKey(password, salt, 64) as Buffer;
  return `${salt}:${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored?: string) {
  const [salt, value] = (stored ?? `${"0".repeat(32)}:${"0".repeat(128)}`).split(":");
  const key = await deriveKey(password, salt, 64) as Buffer;
  return timingSafeEqual(key, Buffer.from(value, "hex")) && Boolean(stored);
}

export function setCookie(response: NextResponse, name: string, value: string, maxAge: number, request: NextRequest) {
  response.cookies.set(name, value, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge,
    secure: (process.env.APP_ORIGIN || request.nextUrl.origin).startsWith("https://"),
  });
}

export function assertOrigin(request: NextRequest) {
  const allowed = [process.env.APP_ORIGIN || request.nextUrl.origin, ...(process.env.EXTRA_ALLOWED_ORIGINS?.split(",") ?? [])]
    .flatMap(origin => origin.trim() ? [new URL(origin.trim()).origin] : []);
  if (!allowed.includes(request.headers.get("origin") ?? "")) throw new AppError(403, "Yêu cầu có nguồn không hợp lệ.");
}

export function clientKey(request: NextRequest) {
  return process.env.TRUST_PROXY === "1" ? request.headers.get("x-real-ip") || "unknown" : "local";
}

export async function limit(key: string, max: number, seconds: number) {
  const [row] = await db.insert(rateLimits).values({ key: tokenHash(key), count: 1, until: expiresIn(seconds) })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${rateLimits.until} <= now() then 1 else ${rateLimits.count} + 1 end`,
        until: sql`case when ${rateLimits.until} <= now() then now() + ${seconds} * interval '1 second' else ${rateLimits.until} end`,
      },
    }).returning({ count: rateLimits.count });
  if (row.count > max) throw new AppError(429, "Bạn thao tác quá nhiều. Vui lòng thử lại sau.");
}

export async function guest(request: NextRequest, create = false) {
  const token = request.cookies.get(GUEST_COOKIE)?.value;
  if (token) {
    const hash = tokenHash(token);
    const [session] = await db.select({ hash: guestSessions.hash }).from(guestSessions)
      .where(and(eq(guestSessions.hash, hash), gt(guestSessions.expires, new Date())));
    if (session) return { hash, newToken: undefined };
  }
  if (!create) return null;
  const newToken = randomToken();
  const hash = tokenHash(newToken);
  await db.insert(guestSessions).values({ hash, expires: expiresIn(GUEST_AGE) });
  return { hash, newToken };
}

// Signing in adopts the browser's anonymous session when it has no account yet, so earlier orders become part of the account's history.
export async function linkGuest(accountId: string, currentHash?: string) {
  if (currentHash) {
    const adopted = await db.update(guestSessions).set({ accountId })
      .where(and(eq(guestSessions.hash, currentHash), isNull(guestSessions.accountId), gt(guestSessions.expires, new Date())))
      .returning({ hash: guestSessions.hash });
    if (adopted.length) return { hash: currentHash, newToken: undefined };
  }
  const newToken = randomToken();
  const hash = tokenHash(newToken);
  await db.insert(guestSessions).values({ hash, expires: expiresIn(GUEST_AGE), accountId });
  return { hash, newToken };
}

export async function login(email: string, password: string) {
  const [user] = await db.select().from(users).where(eq(users.email, email.toLowerCase()));
  if (!(await verifyPassword(password, user?.passwordHash)) || !user) {
    throw new AppError(401, "Email hoặc mật khẩu chưa đúng.");
  }
  const token = randomToken();
  await db.insert(sellerSessions).values({ hash: tokenHash(token), userId: user.id, expires: expiresIn(SELLER_AGE) });
  return token;
}

export async function logout(token?: string) {
  if (token) await db.delete(sellerSessions).where(eq(sellerSessions.hash, tokenHash(token)));
}

export async function seller(token?: string) {
  if (!token) return null;
  const [result] = await db.select({ id: users.id, storeId: users.storeId, name: users.name, role: users.role })
    .from(sellerSessions).innerJoin(users, eq(sellerSessions.userId, users.id))
    .where(and(eq(sellerSessions.hash, tokenHash(token)), gt(sellerSessions.expires, new Date())));
  return result ?? null;
}

export async function requireSeller(request: NextRequest, owner = false) {
  const user = await seller(request.cookies.get(SELLER_COOKIE)?.value);
  if (!user) throw new AppError(401, "Bạn cần đăng nhập để tiếp tục.");
  if (owner && user.role !== "OWNER") throw new AppError(403, "Thao tác này dành cho chủ quán.");
  return user;
}
