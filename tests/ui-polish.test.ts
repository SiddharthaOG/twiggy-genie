import test from "node:test";
import assert from "node:assert/strict";
import { orderStatusToneClass } from "../components/orders/placed-order-card";
import { formatItemCount } from "../components/cart/cart-panel";

test("orderStatusToneClass maps successful, pending, and cancelled/failed statuses", () => {
  assert.match(orderStatusToneClass("DELIVERED"), /--tw-basil/);
  assert.match(orderStatusToneClass("CONFIRMED"), /--tw-basil/);
  assert.match(orderStatusToneClass("ACCEPTED"), /--tw-basil/);
  assert.match(orderStatusToneClass("PLACED"), /--tw-saffron/);
  assert.match(orderStatusToneClass("PREPARING"), /--tw-saffron/);
  assert.match(orderStatusToneClass("OUT_FOR_DELIVERY"), /--tw-saffron/);
  assert.match(orderStatusToneClass("CANCELLED"), /--tw-tomato/);
  assert.match(orderStatusToneClass("FAILED"), /--tw-tomato/);
  assert.match(orderStatusToneClass("REJECTED"), /--tw-tomato/);
});

test("formatItemCount handles singular and plural item counts", () => {
  assert.equal(formatItemCount(0), "0 items");
  assert.equal(formatItemCount(1), "1 item");
  assert.equal(formatItemCount(2), "2 items");
  assert.equal(formatItemCount(5), "5 items");
});
