import assert from "node:assert/strict";
import test from "node:test";
import { buildLanguageInstruction } from "../src/server/chat/prompt-policy";

test("English preference stays English regardless of prior chat language", () => {
  assert.match(buildLanguageInstruction("en", "Something spicy under 300"), /English only/);
  assert.match(buildLanguageInstruction("en", "Hinglish message"), /regardless of the language used earlier/);
});

test("explicit Hinglish and Hindi preferences are unambiguous", () => {
  assert.match(buildLanguageInstruction("hinglish", "hello"), /Roman-script Hinglish/);
  assert.match(buildLanguageInstruction("hi", "hello"), /Devanagari/);
});

test("auto mode follows the latest message only", () => {
  const instruction = buildLanguageInstruction("auto", "Something spicy under ₹300");
  assert.match(instruction, /LATEST message only/);
  assert.match(instruction, /English input means English output/);
  assert.match(instruction, /Roman Hindi\/Hinglish input/);
});
