/**
 * Client-side persistent shopping cart store (localStorage + server sync).
 * Keeps unregistered visitors' selected plans across login, OTP, and profile completion.
 */

import {
  normalizeCartItems,
  addPlanToCart,
  updateCartItemQuantity,
  removePlanFromCart,
  mergeCarts,
  calculateCartSummary,
} from './auth-commerce.mjs';

export const CART_STORAGE_KEY = 'mg_cart_v1';

export function readLocalCart() {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return normalizeCartItems(parsed);
  } catch {
    return [];
  }
}

export function writeLocalCart(items) {
  const normalized = normalizeCartItems(items);
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors
  }
  return normalized;
}

export function clearLocalCart() {
  try {
    window.localStorage.removeItem(CART_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function fetchCustomerSession() {
  try {
    const res = await fetch('/api/customer/me', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return { authenticated: false, customer: null };
    return await res.json();
  } catch {
    return { authenticated: false, customer: null };
  }
}

export async function syncCartToServer(items) {
  const normalized = writeLocalCart(items);
  try {
    const res = await fetch('/api/customer/cart', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: normalized }),
    });
    if (res.ok) {
      const data = await res.json();
      return data.cart || calculateCartSummary(normalized);
    }
  } catch {
    // Keep local cart intact when offline/unauthenticated
  }
  return calculateCartSummary(normalized);
}

export async function addPlan(planId, quantity = 1, isAuthenticated = false) {
  const next = addPlanToCart(readLocalCart(), planId, quantity);
  writeLocalCart(next);
  if (isAuthenticated) {
    return await syncCartToServer(next);
  }
  return calculateCartSummary(next);
}

export async function setPlanQuantity(planId, quantity, isAuthenticated = false) {
  const next = updateCartItemQuantity(readLocalCart(), planId, quantity);
  writeLocalCart(next);
  if (isAuthenticated) {
    return await syncCartToServer(next);
  }
  return calculateCartSummary(next);
}

export async function removePlan(planId, isAuthenticated = false) {
  const next = removePlanFromCart(readLocalCart(), planId);
  writeLocalCart(next);
  if (isAuthenticated) {
    return await syncCartToServer(next);
  }
  return calculateCartSummary(next);
}

export function hydrateCartFromSession(sessionData) {
  const local = readLocalCart();
  const serverItems = sessionData?.customer?.cart?.items?.map((i) => ({
    planId: i.planId,
    quantity: i.quantity,
  })) || [];
  if (!sessionData?.authenticated) {
    return calculateCartSummary(local);
  }
  const merged = mergeCarts(serverItems, local);
  writeLocalCart(merged);
  return calculateCartSummary(merged);
}

export { calculateCartSummary, mergeCarts };
