import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { localDate, STORE_NAME } from "@/lib/domain";
import { assertOrigin, clientKey, guest, GUEST_AGE, GUEST_COOKIE, limit, login, logout, requireSeller, seller, SELLER_AGE, SELLER_COOKIE, setCookie } from "@/server/auth";
import { conversationActions, getChatState } from "@/server/agent/conversations";
import { openChat } from "@/server/agent/runner";
import { accountOf, deleteNote, listNotes, registerAccount, signInAccount, usualDrinks } from "@/server/accounts";
import { adjustStock, catalog, ingredientList, publicStore, saveIngredient, saveProduct, setToppingAvailability, storeBySlug, storeForSeller, updateStore } from "@/server/catalog";
import { submitCustomerDraft } from "@/server/drafts";
import { dailyBrief, ownerSuggestions } from "@/server/brief";
import { AppError } from "@/server/errors";
import { notifyNewOrder, receiveZaloWebhook } from "@/server/zalo";
import { advanceOrder, autoConfirmOrder, dailyReport, getOrder, history, placeOrder, queue, quoteCart, savePromotion, trackedOrder } from "@/server/orders";
import { confirmDraft, issueApprovalNonce } from "@/server/payment/approval";
import { paymentDetails, receivePaymentWebhook, retryPayment, simulatePayment } from "@/server/payment/service";
import * as verify from "@/server/validation";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path: string[] }> };
const respond = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function rawBody(request: NextRequest) {
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 24000) { await reader.cancel(); throw new AppError(413, "Dữ liệu gửi quá dài."); }
      chunks.push(next.value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks, size);
}

async function body(request: NextRequest) {
  const data = await rawBody(request);
  try { return JSON.parse(data.toString("utf8")) as unknown; }
  catch { throw new AppError(400, "Dữ liệu gửi chưa hợp lệ."); }
}

async function paymentActor(request: NextRequest) {
  const [session, user] = await Promise.all([guest(request), seller(request.cookies.get(SELLER_COOKIE)?.value)]);
  return { guestHash: session?.hash, storeId: user?.storeId };
}

const sessionParam = (request: NextRequest) => {
  const value = request.nextUrl.searchParams.get("c");
  return value ? verify.uuid.parse(value) : undefined;
};
function chatResponse(chat: Awaited<ReturnType<typeof openChat>>) {
  return new NextResponse(chat.stream, { headers: {
    "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Request-Id": chat.requestId,
  } });
}

async function route(request: NextRequest, { params }: Context) {
  try {
    const [area, id, operation, subId, ...extra] = (await params).path;
    const method = request.method;
    const customerSubmit = method === "POST" && area === "shop" && operation === "chat" && subId === "orders"
      && extra.length === 2 && extra[1] === "submit";
    if (extra.length && !customerSubmit) throw new AppError(404, "Không tìm thấy đường dẫn.");
    if (method === "POST" && area === "webhooks" && id === "payment" && !operation) {
      return respond(await receivePaymentWebhook(await rawBody(request), request.headers.get("x-payment-timestamp"), request.headers.get("x-payment-signature")));
    }
    if (method === "POST" && area === "webhooks" && id === "zalo" && !operation) {
      return respond(await receiveZaloWebhook(await rawBody(request), request.headers.get("x-bot-api-secret-token"), chatId => limit(`zalo-reply:${chatId}`, 3, 600)));
    }
    if (method !== "GET") assertOrigin(request);

    if (method === "GET" && area === "payments" && id && !operation) {
      return respond(await paymentDetails(verify.uuid.parse(id), await paymentActor(request), process.env.APP_ORIGIN || request.nextUrl.origin));
    }
    if (method === "POST" && area === "mock-provider" && id && operation === "simulate" && !subId) {
      const input = verify.mockOutcome.parse(await body(request));
      await limit(`mock-payment:${clientKey(request)}`, 40, 60);
      return respond(await simulatePayment(verify.uuid.parse(id), await paymentActor(request), input.outcome));
    }

    if (area === "shop" && id) {
      if (customerSubmit) {
        const session = await guest(request);
        if (!session) throw new AppError(401, "Phiên đặt hàng đã hết hạn. Vui lòng tải lại hội thoại.");
        const orderId = verify.uuid.parse(extra[0]);
        const { version } = verify.customerDraftSubmit.parse(await body(request));
        await Promise.all([limit(`order-session:${session.hash}`, 15, 600), limit(`order-network:${clientKey(request)}`, 100, 600)]);
        return respond({ order: await submitCustomerDraft(id, session.hash, orderId, version) });
      }
      if (method === "GET" && operation === "menu" && !subId) {
        const store = await storeBySlug(id);
        return respond({ store: publicStore(store), products: await catalog(store.id) });
      }
      if (operation === "chat" && !subId) {
        const store = await storeBySlug(id);
        const current = await guest(request);
        if (method === "GET") return respond(await getChatState(current ? { kind: "CUSTOMER", storeId: store.id, slug: store.slug, guestHash: current.hash } : undefined, sessionParam(request)));
        if (method === "POST") {
          const input = verify.chatMessage.parse(await body(request));
          await limit(`chat-network:${clientKey(request)}`, 60, 60);
          if (!current) await limit(`guest-start:${clientKey(request)}`, 100, 600);
          const session = current ?? (await guest(request, true))!;
          await limit(`chat-session:${session.hash}`, 8, 60);
          const response = chatResponse(await openChat({ kind: "CUSTOMER", storeId: store.id, slug: store.slug, guestHash: session.hash }, input.message, request.signal, input.cart,
            { id: input.conversationId, fresh: input.newSession }));
          if (session.newToken) setCookie(response, GUEST_COOKIE, session.newToken, GUEST_AGE, request);
          return response;
        }
      }
      if (operation === "account") {
        const store = await storeBySlug(id);
        const current = await guest(request);
        if (method === "GET" && !subId) {
          const account = await accountOf(store.id, current?.hash);
          const [usuals, notes] = account ? await Promise.all([usualDrinks(store.id, account.id), listNotes(account.id)]) : [[], []];
          return respond({ account: account && { name: account.name, email: account.email }, usuals, notes });
        }
        if (method === "POST" && subId === "forget") {
          const account = await accountOf(store.id, current?.hash);
          if (!account) throw new AppError(401, "Bạn cần đăng nhập để tiếp tục.");
          await deleteNote(account.id, verify.forgetNote.parse(await body(request)).noteId);
          return respond({ ok: true });
        }
        if (method === "POST" && subId === "logout") {
          const response = respond({ ok: true });
          setCookie(response, GUEST_COOKIE, "", 0, request);
          return response;
        }
        if (method === "POST" && (subId === "register" || subId === "login")) {
          await limit(`account-network:${clientKey(request)}`, 20, 600);
          const register = subId === "register";
          const input = register ? verify.accountRegister.parse(await body(request)) : verify.accountSignIn.parse(await body(request));
          await limit(`account-email:${input.email.toLowerCase()}`, 10, 600);
          const result = register ? await registerAccount(store.id, verify.accountRegister.parse(input), current?.hash)
            : await signInAccount(store.id, input, current?.hash);
          const response = respond({ account: { name: result.account.name, email: result.account.email } }, subId === "register" ? 201 : 200);
          if (result.session.newToken) setCookie(response, GUEST_COOKIE, result.session.newToken, GUEST_AGE, request);
          return response;
        }
      }
      if (method === "POST" && operation === "quote" && !subId) {
        const input = await body(request);
        const { items, promotionCode, customerName } = Array.isArray(input) ? { items: verify.cart.parse(input), promotionCode: undefined, customerName: undefined } :
          verify.cartQuote.extend({ customerName: verify.customerName.optional() }).parse(input);
        const current = await guest(request);
        if (!current) await limit(`guest-start:${clientKey(request)}`, 100, 600);
        const quote = await quoteCart(id, items, promotionCode, current ? { guestHash: current.hash, customerName } : undefined);
        const session = current ?? (await guest(request, true))!;
        const response = respond(quote);
        if (session.newToken) setCookie(response, GUEST_COOKIE, session.newToken, GUEST_AGE, request);
        return response;
      }
      if (operation === "orders") {
        const session = await guest(request);
        if (!session) throw new AppError(method === "GET" ? 404 : 401,
          method === "GET" ? "Không tìm thấy đơn trong phiên này." : "Phiên đặt hàng đã hết hạn. Vui lòng tải lại báo giá.");
        if (method === "POST" && !subId) {
          await Promise.all([limit(`order-session:${session.hash}`, 15, 600), limit(`order-network:${clientKey(request)}`, 100, 600)]);
          const placed = await placeOrder(id, session.hash, verify.checkout.parse(await body(request)));
          // The rules never block an order: on any failure it simply waits for staff.
          const confirmed = await autoConfirmOrder((await storeBySlug(id)).id, placed.id).catch(() => null);
          void notifyNewOrder(confirmed ?? placed);
          return respond(confirmed ?? placed, 201);
        }
        if (method === "GET" && subId) return respond(await trackedOrder(id, verify.uuid.parse(subId), session.hash));
      }
    }
    if (area === "assistant") {
      const user = await requireSeller(request);
      const store = await storeForSeller(user.storeId);
      const actor = { kind: "SELLER", sellerId: user.id, storeId: user.storeId, slug: store.slug, role: user.role } as const;
      if (id === "chat" && !operation) {
        if (method === "GET") return respond(await getChatState(actor, sessionParam(request)));
        if (method === "POST") {
          const input = verify.chatMessage.parse(await body(request));
          await limit(`seller-chat:${user.id}`, 15, 60);
          return chatResponse(await openChat(actor, input.message, request.signal, [], { id: input.conversationId, fresh: input.newSession }));
        }
      }
      if (id === "sessions" && operation && subId === "actions" && method === "GET") {
        return respond(await conversationActions(actor, verify.uuid.parse(operation)));
      }
    }
    if (area === "auth" && method === "POST" && !operation) {
      if (id === "login") {
        const input = verify.credentials.parse(await body(request));
        await Promise.all([limit(`login-email:${input.email.toLowerCase()}`, 10, 600), limit(`login-network:${clientKey(request)}`, 40, 600)]);
        const token = await login(input.email, input.password);
        const response = respond({ ok: true });
        setCookie(response, SELLER_COOKIE, token, SELLER_AGE, request);
        return response;
      }
      if (id === "logout") {
        await logout(request.cookies.get(SELLER_COOKIE)?.value);
        const response = respond({ ok: true });
        setCookie(response, SELLER_COOKIE, "", 0, request);
        return response;
      }
    }
    if (area === "inbox" && !id && method === "GET") {
      const user = await requireSeller(request);
      return respond(await queue(user.storeId));
    }
    if (area === "orders" && !subId) {
      const user = await requireSeller(request);
      if (method === "GET" && !operation) {
        if (id) return respond(await getOrder(user.storeId, verify.uuid.parse(id)));
        const query = request.nextUrl.searchParams;
        const date = query.get("date");
        const status = query.get("status");
        return respond(await history(user.storeId, {
          date: date ? verify.day.parse(date) : undefined, status: status ? verify.orderStatus.parse(status) : undefined,
          code: query.get("code")?.slice(0, 20) || undefined,
        }));
      }
      if (method === "POST" && id && operation === "transition") {
        return respond(await advanceOrder(user.storeId, user.id, verify.uuid.parse(id), verify.transition.parse(await body(request))));
      }
      if (method === "POST" && id && operation === "approval") {
        const input = verify.approvalVersion.parse(await body(request));
        return respond(await issueApprovalNonce(user, verify.uuid.parse(id), input.expected_order_version));
      }
      if (method === "POST" && id && operation === "confirm") {
        const input = verify.draftApproval.parse(await body(request));
        return respond(await confirmDraft(user, verify.uuid.parse(id), input.expected_order_version, input.approval_nonce));
      }
      if (method === "POST" && id && operation === "payment-request") {
        const input = verify.approvalVersion.parse(await body(request));
        return respond(await retryPayment(user.storeId, user.id, verify.uuid.parse(id), input.expected_order_version));
      }
    }
    if (area === "products" && !subId) {
      if (id && operation === "topping-availability" && method === "PATCH") {
        const user = await requireSeller(request);
        const { code, available } = verify.toppingAvailability.parse(await body(request));
        return respond(await setToppingAvailability(user.storeId, verify.uuid.parse(id), code, available));
      }
      const user = await requireSeller(request, method !== "GET");
      if (!id && method === "GET") return respond(await catalog(user.storeId, { includeHidden: true }));
      if (!id && method === "POST") return respond(await saveProduct(user.storeId, verify.productInput.parse(await body(request))), 201);
      if (id && !operation && method === "PATCH") return respond(await saveProduct(user.storeId, verify.productInput.parse(await body(request)), verify.uuid.parse(id)));
      if (id && operation === "stock-adjustments" && method === "POST") {
        const input = verify.adjustment.parse(await body(request));
        return respond(await adjustStock(user.storeId, user.id, verify.uuid.parse(id), input.delta, input.reason, input.requestKey));
      }
    }
    if (area === "ingredients" && !id) {
      const user = await requireSeller(request, method !== "GET");
      if (method === "GET") return respond(await ingredientList(user.storeId));
      if (method === "POST") return respond(await saveIngredient(user.storeId, verify.ingredientInput.parse(await body(request))));
    }
    if (area === "store" && id === "settings" && !operation) {
      const user = await requireSeller(request, true);
      if (method === "GET") return respond(await storeForSeller(user.storeId));
      if (method === "PATCH") return respond(await updateStore(user.storeId, verify.settings.parse(await body(request))));
    }
    if (area === "store" && id === "promotions" && !operation && method === "POST") {
      const user = await requireSeller(request, true);
      return respond(await savePromotion(user.storeId, verify.promotionSettings.parse(await body(request))));
    }
    if (area === "brief" && !id && method === "GET") return respond(await dailyBrief((await requireSeller(request, true)).storeId));
    if (area === "suggestions" && !id && method === "GET") return respond(await ownerSuggestions((await requireSeller(request, true)).storeId));
    if (area === "reports" && id === "daily" && !operation && method === "GET") {
      const user = await requireSeller(request, true);
      return respond(await dailyReport(user.storeId, verify.day.parse(request.nextUrl.searchParams.get("date") || localDate())));
    }
    throw new AppError(404, "Không tìm thấy đường dẫn.");
  } catch (error) {
    if (error instanceof AppError) return respond({ message: error.message, detail: error.detail }, error.status);
    if (error instanceof ZodError) return respond({ message: error.issues.find(issue => issue.code === "custom")?.message || "Vui lòng kiểm tra lại thông tin đã nhập." }, 422);
    const requestId = randomUUID();
    const failure = error as { name?: string; code?: string; cause?: { code?: string } };
    console.error(`${STORE_NAME} API`, { requestId, method: request.method, path: request.nextUrl.pathname, name: failure?.name, code: failure?.cause?.code ?? failure?.code });
    return respond({ message: "Có lỗi xảy ra. Vui lòng thử lại.", requestId }, 500);
  }
}

export const GET = route;
export const POST = route;
export const PATCH = route;
