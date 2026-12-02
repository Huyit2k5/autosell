import type { ModelTier } from "./model";

// Anything that can touch a cart, a draft or a price goes to the strong model; plain questions go to the fast one.
// Diacritics are stripped, so "sữa" and "sửa" are both "sua": only the edit phrases may match.
// A wrong "strong" only costs money, a wrong "fast" costs a worse answer, so these words lean toward strong.
const ACTION = new RegExp(String.raw`\b(?:dat|mua|goi|lay|them|bot|doi|bo|xoa|sua (?:gio|don|lai)|huy|chot|thanh toan|gio hang|nhu thuong|nhu moi khi|nhu lan truoc|ma giam|khuyen mai|voucher|` +
  String.raw`cho (?:(?:chi|em|minh|anh|toi) )?(?:\d+|mot|hai|ba|bon|nam))\b`);
const LONG_MESSAGE = 240;

export type Route = { tier: ModelTier; reason: string };

export function routeTurn(input: { seller: boolean; message: string; normalized: string; nutritionInquiry: boolean }): Route {
  if (input.seller) return { tier: "strong", reason: "seller" };
  if (input.nutritionInquiry) return { tier: "strong", reason: "nutrition" };
  if (input.message.length > LONG_MESSAGE) return { tier: "strong", reason: "long" };
  if (ACTION.test(input.normalized)) return { tier: "strong", reason: "order-words" };
  return { tier: "fast", reason: "question" };
}
