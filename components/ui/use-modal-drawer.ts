"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])"
].join(", ");

export function getNextTrapFocusIndex(currentIndex: number, total: number, shiftKey: boolean): number {
  if (total <= 0) return -1;
  if (shiftKey) return currentIndex <= 0 ? total - 1 : currentIndex - 1;
  return currentIndex >= total - 1 || currentIndex < 0 ? 0 : currentIndex + 1;
}

export function useModalDrawer({
  open,
  onClose,
  containerRef,
  triggerRef,
  initialFocusRef
}: {
  open: boolean;
  onClose: () => void;
  containerRef: RefObject<HTMLElement | null>;
  triggerRef: RefObject<HTMLElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
}) {
  const wasOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        triggerRef.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const container = containerRef.current;
    const markedElements: Array<{ el: HTMLElement; prevInert: boolean; prevAriaHidden: string | null }> = [];

    // Mark background siblings inert so keyboard/screen-reader focus cannot escape the modal drawer.
    if (container) {
      let node: HTMLElement | null = container;
      while (node && node.parentElement && node !== document.body) {
        const parent: HTMLElement = node.parentElement;
        for (const sibling of Array.from(parent.children)) {
          if (sibling === node || !(sibling instanceof HTMLElement)) continue;
          if (sibling.tagName === "SCRIPT" || sibling.tagName === "STYLE") continue;
          if (sibling.hasAttribute("data-modal-backdrop")) continue;
          markedElements.push({
            el: sibling,
            prevInert: sibling.inert,
            prevAriaHidden: sibling.getAttribute("aria-hidden")
          });
          sibling.inert = true;
          sibling.setAttribute("aria-hidden", "true");
        }
        node = parent;
      }
    }

    const focusFirst = () => {
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus();
        return;
      }
      const focusables = container
        ? Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
            (el) => el.offsetParent !== null || el === document.activeElement
          )
        : [];
      focusables[0]?.focus();
    };

    const raf = window.requestAnimationFrame(focusFirst);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !container) return;

      const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true"
      );
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const currentIndex = focusables.indexOf(document.activeElement as HTMLElement);
      const nextIndex = getNextTrapFocusIndex(currentIndex, focusables.length, event.shiftKey);
      if (nextIndex >= 0 && (!container.contains(document.activeElement) || currentIndex === 0 && event.shiftKey || currentIndex === focusables.length - 1 && !event.shiftKey)) {
        event.preventDefault();
        focusables[nextIndex]?.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      for (const item of markedElements) {
        item.el.inert = item.prevInert;
        if (item.prevAriaHidden === null) item.el.removeAttribute("aria-hidden");
        else item.el.setAttribute("aria-hidden", item.prevAriaHidden);
      }
    };
  }, [open, containerRef, triggerRef, initialFocusRef]);
}
