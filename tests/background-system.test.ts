import test from "node:test";
import assert from "node:assert/strict";
import {
  BACKGROUND_PROFILES,
  clampDpr,
  computeInfluence,
  computeNodeOffset,
  normalizePointer,
  resolveBackgroundMode
} from "../components/ui/background-config";

test("resolveBackgroundMode maps routes and UI states with proper precedence", () => {
  assert.equal(resolveBackgroundMode("/"), "landing");
  assert.equal(resolveBackgroundMode("/genie"), "concierge");
  assert.equal(resolveBackgroundMode("/genie?c=abc"), "concierge");
  assert.equal(resolveBackgroundMode("/orders"), "checkout");
  assert.equal(resolveBackgroundMode("/orders/ord_123"), "checkout");
  assert.equal(resolveBackgroundMode("/mcp-info"), "default");

  // UI state overrides take precedence over route
  assert.equal(resolveBackgroundMode("/", { preloading: true }), "preloader");
  assert.equal(resolveBackgroundMode("/genie", { previewOpen: true }), "checkout");
  assert.equal(resolveBackgroundMode("/genie", { preloading: true, previewOpen: true }), "preloader");
});

test("background profiles enforce progressive restraint: landing > concierge > checkout", () => {
  const { landing, concierge, checkout } = BACKGROUND_PROFILES;

  assert.ok(landing.lineOpacity > concierge.lineOpacity);
  assert.ok(concierge.lineOpacity > checkout.lineOpacity);

  assert.ok(landing.dotOpacity > concierge.dotOpacity);
  assert.ok(concierge.dotOpacity > checkout.dotOpacity);

  assert.ok(landing.distortionStrength > concierge.distortionStrength);
  assert.ok(concierge.distortionStrength > checkout.distortionStrength);

  assert.ok(landing.glowOpacity > concierge.glowOpacity);
  assert.ok(concierge.glowOpacity > checkout.glowOpacity);

  assert.equal(landing.showDiagonals, true);
  assert.equal(concierge.showDiagonals, false);
  assert.equal(checkout.showDiagonals, false);
});

test("clampDpr caps DPR sensibly for desktop and touch devices", () => {
  assert.equal(clampDpr(1, false), 1);
  assert.equal(clampDpr(2, false), 2);
  assert.equal(clampDpr(3, false), 2);
  assert.equal(clampDpr(3, true), 1.5);
  assert.equal(clampDpr(0, false), 1);
  assert.equal(clampDpr(Number.NaN, true), 1);
});

test("normalizePointer clamps coordinates to [-0.5, 0.5]", () => {
  assert.deepEqual(normalizePointer(0, 0, 1000, 500), { x: -0.5, y: -0.5 });
  assert.deepEqual(normalizePointer(500, 250, 1000, 500), { x: 0, y: 0 });
  assert.deepEqual(normalizePointer(1000, 500, 1000, 500), { x: 0.5, y: 0.5 });
  assert.deepEqual(normalizePointer(2000, -100, 1000, 500), { x: 0.5, y: -0.5 });
});

test("computeInfluence and computeNodeOffset fall off smoothly to zero at radius", () => {
  assert.equal(computeInfluence(0, 200), 1);
  assert.equal(computeInfluence(100, 200), 0.25);
  assert.equal(computeInfluence(200, 200), 0);
  assert.equal(computeInfluence(250, 200), 0);

  const out = { ox: 99, oy: 99, influence: 99 };
  computeNodeOffset(100, 0, 200, 12, out);
  assert.equal(out.influence, 0.25);
  assert.equal(out.ox, 3);
  assert.equal(out.oy, 0);

  computeNodeOffset(200, 0, 200, 12, out);
  assert.equal(out.influence, 0);
  assert.equal(out.ox, 0);
  assert.equal(out.oy, 0);
});
