import type { LanguagePreference } from "../db/schema";

export const NAMED_DISH_ALLERGEN_CHOICE_POLICY =
  "If a user specifically names a dish that conflicts with their saved diet or allergen restrictions, do not silently substitute or add a different dish. Explain why the named dish is blocked, suggest compliant alternatives, and wait for the user to explicitly choose one before calling add_to_cart for any alternative.";

export function buildLanguageInstruction(
  preference: LanguagePreference | string | null | undefined,
  latestUserMessage: string
): string {
  switch (preference) {
    case "hinglish":
      return "Reply in natural Roman-script Hinglish (Hindi-English mix). Keep food names and prices exact.";
    case "hi":
      return "Reply in Hindi using Devanagari script. Keep restaurant/dish names, identifiers and prices exact.";
    case "auto":
      return "Auto language mode: strictly match the language and script of the user's LATEST message only. English input means English output; Roman Hindi/Hinglish input means Roman Hinglish output; Devanagari Hindi input means Hindi in Devanagari. Do not let older messages override the latest message. The latest user message is: " + JSON.stringify(latestUserMessage);
    case "en":
    default:
      return "Reply in English only, regardless of the language used earlier in this conversation. Do not switch to Hindi or Hinglish unless the user changes the saved preference.";
  }
}
