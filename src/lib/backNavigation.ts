import { useEffect, useId, useRef } from 'react';

interface BackEntry {
  id: string;
  onBack: () => void;
}

const stack: BackEntry[] = [];
let initialized = false;
let pushedDepth = 0;
let programmaticTargetDepth: number | null = null;
let reconcileScheduled = false;
let fallbackTimerId: number | null = null;

function readDepthFromState(state: unknown): number {
  if (
    state &&
    typeof state === 'object' &&
    'wcDepth' in state &&
    typeof (state as { wcDepth?: unknown }).wcDepth === 'number'
  ) {
    return Math.max(0, (state as { wcDepth: number }).wcDepth);
  }
  return 0;
}

function clearFallbackTimer(): void {
  if (fallbackTimerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(fallbackTimerId);
    fallbackTimerId = null;
  }
}

function scheduleReconcile(): void {
  if (typeof window === 'undefined' || reconcileScheduled) return;
  reconcileScheduled = true;
  queueMicrotask(() => {
    reconcileScheduled = false;
    reconcileHistory();
  });
}

function popAndInvokeHandlers(count: number): void {
  for (let i = 0; i < count && stack.length > 0; i += 1) {
    const top = stack.pop();
    if (top) {
      try {
        top.onBack();
      } catch {
        // Keep stack consistent even if a close callback throws
      }
    }
  }
}

function reconcileHistory(): void {
  if (typeof window === 'undefined') return;
  if (programmaticTargetDepth !== null) return;

  const targetDepth = stack.length;
  if (pushedDepth === targetDepth) return;

  if (pushedDepth < targetDepth) {
    while (pushedDepth < targetDepth) {
      pushedDepth += 1;
      const baseState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      window.history.pushState(
        { ...baseState, wcDepth: pushedDepth },
        '',
        window.location.href,
      );
    }
    return;
  }

  const delta = pushedDepth - targetDepth;
  programmaticTargetDepth = targetDepth;
  pushedDepth = targetDepth;
  clearFallbackTimer();
  fallbackTimerId = window.setTimeout(() => {
    programmaticTargetDepth = null;
    pushedDepth = readDepthFromState(window.history.state);
    reconcileHistory();
  }, 350);
  window.history.go(-delta);
}

function ensureInitialized(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const currentDepth = readDepthFromState(window.history.state);
  if (currentDepth !== 0) {
    const baseState =
      window.history.state && typeof window.history.state === 'object'
        ? window.history.state
        : {};
    window.history.replaceState(
      { ...baseState, wcDepth: 0 },
      '',
      window.location.href,
    );
  }
  pushedDepth = 0;

  window.addEventListener('popstate', (event) => {
    const stateDepth = readDepthFromState(event.state);

    if (programmaticTargetDepth !== null) {
      clearFallbackTimer();
      programmaticTargetDepth = null;
      pushedDepth = stateDepth;
      if (stateDepth < stack.length) {
        popAndInvokeHandlers(stack.length - stateDepth);
      } else {
        scheduleReconcile();
      }
      return;
    }

    pushedDepth = stateDepth;
    if (stack.length === 0) return;

    const countToPop = Math.max(1, stack.length - stateDepth);
    popAndInvokeHandlers(countToPop);
  });
}

function registerBackEntry(id: string, onBack: () => void): void {
  ensureInitialized();
  const idx = stack.findIndex((entry) => entry.id === id);
  if (idx !== -1) {
    stack[idx].onBack = onBack;
  } else {
    stack.push({ id, onBack });
  }
  scheduleReconcile();
}

function unregisterBackEntry(id: string): void {
  const idx = stack.findIndex((entry) => entry.id === id);
  if (idx !== -1) {
    stack.splice(idx, 1);
    scheduleReconcile();
  }
}

export function useBackHandler(active: boolean, onBack: () => void): void {
  const id = useId();
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) {
      unregisterBackEntry(id);
      return;
    }
    registerBackEntry(id, () => onBackRef.current());
    return () => {
      unregisterBackEntry(id);
    };
  }, [active, id]);
}
