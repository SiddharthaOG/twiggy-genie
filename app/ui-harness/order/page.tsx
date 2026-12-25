import { notFound } from "next/navigation";
import { OrderDetail } from "@/components/orders/order-detail";

export const dynamic = "force-dynamic";

export default function OrderHarnessPage() {
  if (process.env.TWIGGY_UI_HARNESS !== "1") notFound();
  return (
    <main className="min-h-screen bg-[var(--tw-cream)] p-5">
      <div className="mx-auto max-w-5xl">
        <p className="eyebrow text-[var(--tw-action)]">UI test harness</p>
        <h1 className="display-font my-3 text-4xl">Order cancellation harness</h1>
        <OrderDetail id="ord-mock-1" />
      </div>
    </main>
  );
}
