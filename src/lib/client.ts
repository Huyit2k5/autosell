export class ApiError extends Error {
  constructor(public status: number, message: string, public detail?: unknown) { super(message); }
}

export async function api<T>(url: string, method = "GET", data?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    method, signal, cache: "no-store",
    ...(data === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, result?.message || "Không thể kết nối. Vui lòng thử lại.", result?.detail);
  return result as T;
}

export const errorMessage = (error: unknown) => error instanceof ApiError ? error.message : "Không thể kết nối. Vui lòng thử lại.";
