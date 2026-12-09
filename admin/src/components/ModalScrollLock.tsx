"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const LOCK_CLASS = "modal-scroll-locked";
const OVERLAY_SELECTOR = '.fixed.inset-0, [data-modal-overlay="true"]';
const SCROLLABLE_OVERFLOWS = new Set(["auto", "scroll", "overlay"]);

interface ActiveOverlay {
  el: HTMLElement;
  zIndex: number;
}

function parseZIndex(value: string): number {
  const n = Number.parseInt(value, 10);
  return Number.isNaN(n) ? 0 : n;
}

function toHTMLElement(node: EventTarget | null): HTMLElement | null {
  let cur = node instanceof Node ? node : null;
  while (cur) {
    if (cur instanceof HTMLElement) return cur;
    cur = cur.parentElement;
  }
  return null;
}

function isModalOverlayElement(el: HTMLElement): boolean {
  if (!el.isConnected) return false;

  const isExplicit = el.dataset.modalOverlay === "true";
  if (!isExplicit) {
    const cls = typeof el.className === "string" ? el.className : "";
    if (!/\bbg-black\/\d+/.test(cls)) return false;
  }

  if (el.classList.contains("pointer-events-none") || el.classList.contains("opacity-0")) {
    return false;
  }

  const style = window.getComputedStyle(el);
  if (
    style.position !== "fixed" ||
    style.display === "none" ||
    style.visibility === "hidden" ||
    style.pointerEvents === "none"
  ) {
    return false;
  }

  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getTopActiveOverlay(): ActiveOverlay | null {
  const candidates = document.querySelectorAll<HTMLElement>(OVERLAY_SELECTOR);
  let top: ActiveOverlay | null = null;

  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i];
    if (!isModalOverlayElement(el)) continue;

    const zIndex = parseZIndex(window.getComputedStyle(el).zIndex);
    if (!top || zIndex >= top.zIndex) {
      top = { el, zIndex };
    }
  }

  return top;
}

/**
 * Tìm container thuộc lớp modal/drawer trên cùng chứa target:
 * - Bên trong chính overlay đang mở
 * - Hoặc bên trong phần tử fixed anh em nằm phía trên overlay (ví dụ mobile Sidebar z-50 trên backdrop z-40)
 */
function findActiveLayerRoot(target: HTMLElement, topOverlay: ActiveOverlay): HTMLElement | null {
  if (topOverlay.el.contains(target)) {
    return topOverlay.el;
  }

  let cur: HTMLElement | null = target;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const style = window.getComputedStyle(cur);
    if (style.position === "fixed") {
      const z = parseZIndex(style.zIndex);
      if (z >= topOverlay.zIndex && cur !== topOverlay.el) {
        return cur;
      }
    }
    cur = cur.parentElement;
  }

  return null;
}

function canElementScroll(el: HTMLElement, deltaX: number, deltaY: number): boolean {
  const style = window.getComputedStyle(el);

  if (Math.abs(deltaY) >= Math.abs(deltaX) && deltaY !== 0) {
    if (SCROLLABLE_OVERFLOWS.has(style.overflowY) && el.scrollHeight > el.clientHeight + 1) {
      if (deltaY < 0) return el.scrollTop > 0.5;
      if (deltaY > 0) return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    }
  } else if (deltaX !== 0) {
    if (SCROLLABLE_OVERFLOWS.has(style.overflowX) && el.scrollWidth > el.clientWidth + 1) {
      if (deltaX < 0) return el.scrollLeft > 0.5;
      if (deltaX > 0) return el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    }
  }

  return false;
}

function canScrollWithinLayer(
  target: HTMLElement,
  layerRoot: HTMLElement,
  deltaX: number,
  deltaY: number
): boolean {
  let cur: HTMLElement | null = target;
  while (cur) {
    if (canElementScroll(cur, deltaX, deltaY)) {
      return true;
    }
    if (cur === layerRoot) break;
    cur = cur.parentElement;
  }
  return false;
}

function isRelevantNode(node: Node): boolean {
  if (!(node instanceof Element)) return false;
  return node.matches(OVERLAY_SELECTOR) || node.querySelector(OVERLAY_SELECTOR) !== null;
}

export function ModalScrollLock() {
  const pathname = usePathname();

  useEffect(() => {
    let isLocked = false;
    let activeOverlayEl: HTMLElement | null = null;
    let compensatedMainEl: HTMLElement | null = null;
    let prevMainPaddingRight = "";
    let lastTouchX = 0;
    let lastTouchY = 0;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;

      const top = getTopActiveOverlay();
      if (!top) {
        syncLock();
        return;
      }

      const target = toHTMLElement(e.target);
      if (!target) {
        e.preventDefault();
        return;
      }

      const layerRoot = findActiveLayerRoot(target, top);
      if (!layerRoot) {
        e.preventDefault();
        return;
      }

      const interactive = target.closest('.leaflet-container, input[type="range"]');
      if (interactive && layerRoot.contains(interactive)) {
        return;
      }

      if (!canScrollWithinLayer(target, layerRoot, e.deltaX, e.deltaY)) {
        e.preventDefault();
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        lastTouchX = e.touches[0].clientX;
        lastTouchY = e.touches[0].clientY;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;

      const top = getTopActiveOverlay();
      if (!top) {
        syncLock();
        return;
      }

      const touch = e.touches[0];
      const deltaX = lastTouchX - touch.clientX;
      const deltaY = lastTouchY - touch.clientY;
      lastTouchX = touch.clientX;
      lastTouchY = touch.clientY;

      const target = toHTMLElement(e.target);
      if (!target) {
        e.preventDefault();
        return;
      }

      const layerRoot = findActiveLayerRoot(target, top);
      if (!layerRoot) {
        e.preventDefault();
        return;
      }

      const interactive = target.closest('.leaflet-container, input[type="range"]');
      if (interactive && layerRoot.contains(interactive)) {
        return;
      }

      if (!canScrollWithinLayer(target, layerRoot, deltaX, deltaY)) {
        e.preventDefault();
      }
    };

    const lock = () => {
      if (isLocked) return;
      isLocked = true;

      // Bù độ rộng thanh cuộn cho vùng <main> để giao diện nền không bị giật ngang khi ẩn scrollbar
      const mainEl = document.getElementById("admin-main-scroll");
      if (mainEl) {
        const scrollbarWidth = mainEl.offsetWidth - mainEl.clientWidth;
        if (scrollbarWidth > 0) {
          compensatedMainEl = mainEl;
          prevMainPaddingRight = mainEl.style.paddingRight;
          const currentPad = Number.parseFloat(window.getComputedStyle(mainEl).paddingRight) || 0;
          mainEl.style.paddingRight = `${currentPad + scrollbarWidth}px`;
        }
      }

      document.documentElement.classList.add(LOCK_CLASS);
      window.addEventListener("wheel", handleWheel, { passive: false, capture: true });
      window.addEventListener("touchstart", handleTouchStart, { passive: true, capture: true });
      window.addEventListener("touchmove", handleTouchMove, { passive: false, capture: true });
    };

    const unlock = () => {
      if (!isLocked) return;
      isLocked = false;
      document.documentElement.classList.remove(LOCK_CLASS);

      if (compensatedMainEl) {
        compensatedMainEl.style.paddingRight = prevMainPaddingRight;
        compensatedMainEl = null;
        prevMainPaddingRight = "";
      }

      window.removeEventListener("wheel", handleWheel, { capture: true });
      window.removeEventListener("touchstart", handleTouchStart, { capture: true });
      window.removeEventListener("touchmove", handleTouchMove, { capture: true });
    };

    const syncLock = () => {
      const top = getTopActiveOverlay();
      activeOverlayEl = top ? top.el : null;
      if (top) {
        lock();
      } else {
        unlock();
      }
    };

    syncLock();

    const observer = new MutationObserver((mutations) => {
      let shouldSync = false;
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === "attributes") {
          if (m.target === activeOverlayEl || isRelevantNode(m.target)) {
            shouldSync = true;
            break;
          }
        } else if (m.type === "childList") {
          for (let j = 0; j < m.addedNodes.length; j++) {
            if (isRelevantNode(m.addedNodes[j])) {
              shouldSync = true;
              break;
            }
          }
          if (shouldSync) break;
          for (let j = 0; j < m.removedNodes.length; j++) {
            if (isRelevantNode(m.removedNodes[j])) {
              shouldSync = true;
              break;
            }
          }
          if (shouldSync) break;
        }
      }

      if (shouldSync) {
        syncLock();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden", "data-modal-overlay"],
    });

    window.addEventListener("resize", syncLock);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", syncLock);
      unlock();
    };
  }, [pathname]);

  return null;
}
