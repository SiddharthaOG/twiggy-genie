"use client";

import { useState } from "react";
import { CartPanel } from "@/components/cart/cart-panel";

export function CartHarnessClient() {
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [previewCount, setPreviewCount] = useState(0);

  return (
    <main className="min-h-screen bg-[var(--tw-cream)] p-4">
      <div className="mb-4 rounded-2xl border border-[var(--tw-line)] bg-[var(--tw-paper)] p-4">
        <p className="eyebrow text-[var(--tw-action)]">UI test harness</p>
        <h1 className="display-font mt-1 text-2xl">Cart sheet harness</h1>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="harness-bump-refresh"
            onClick={() => setRefreshSignal((v) => v + 1)}
            className="rounded-full border border-[var(--tw-line)] bg-white px-3 py-1.5 text-xs font-semibold"
          >
            Trigger refresh ({refreshSignal})
          </button>
          <span data-testid="harness-preview-count" className="rounded-full bg-[var(--tw-cream-2)] px-3 py-1.5 text-xs font-semibold">
            Previews: {previewCount}
          </span>
        </div>
      </div>
      <CartPanel refreshSignal={refreshSignal} onPreview={() => setPreviewCount((v) => v + 1)} />
    </main>
  );
}
