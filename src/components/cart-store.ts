"use client";
import { useSyncExternalStore } from "react";
import { cartKey, type CartItem } from "@/lib/domain";

const storageKey = "quan-ha:cart:v1";
const orderKey = "quan-ha:last-order:v1";
const eventName = "quanha-cart";
const empty: CartItem[] = [];
let seen: string | null | undefined;
let snapshot = empty;
function load() {
  const raw = localStorage.getItem(storageKey);
  if (raw === seen) return snapshot;
  seen = raw;
  try { snapshot = raw ? JSON.parse(raw) : empty; }
  catch { snapshot = empty; }
  if (!Array.isArray(snapshot)) snapshot = empty;
  return snapshot;
}
function subscribe(callback: () => void) {
  window.addEventListener(eventName, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(eventName, callback);
    window.removeEventListener("storage", callback);
  };
}
export const currentCart = () => load();
export function useCart() { return useSyncExternalStore(subscribe, load, () => empty); }
export function setCart(items: CartItem[]) {
  localStorage.setItem(storageKey, JSON.stringify(items));
  window.dispatchEvent(new Event(eventName));
}
export function addToCart(item: CartItem) {
  const cart = load();
  const existing = cart.find(row => cartKey(row) === cartKey(item));
  setCart(existing ? cart.map(row => row === existing ? { ...row, quantity: row.quantity + item.quantity } : row) : [...cart, item]);
}
export const saveLastOrder = (id: string) => localStorage.setItem(orderKey, id);
export const lastOrder = () => localStorage.getItem(orderKey);
