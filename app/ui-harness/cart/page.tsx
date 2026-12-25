import { notFound } from "next/navigation";
import { CartHarnessClient } from "./cart-harness-client";

export const dynamic = "force-dynamic";

export default function CartHarnessPage() {
  if (process.env.TWIGGY_UI_HARNESS !== "1") notFound();
  return <CartHarnessClient />;
}
