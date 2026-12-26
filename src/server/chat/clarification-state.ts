export const CLARIFICATION_TYPES = [
  "budget",
  "eta",
  "cuisine_dish",
  "dietary_preference",
  "other"
] as const;

export type ClarificationType = (typeof CLARIFICATION_TYPES)[number];

export type ClarificationRequestConstraints = {
  max_total?: number;
  max_eta_minutes?: number;
  max_dish_price?: number;
  jain_only?: boolean;
  spice_preference?: "spicy" | "mild";
  open_now?: boolean;
};

export type ClarificationContext = {
  type: ClarificationType;
  prompt?: string;
  askedAt?: string;
  requestConstraints?: ClarificationRequestConstraints;
};

export type PersistedClarificationFields = {
  askedClarification?: boolean | null;
  clarificationType?: string | null;
  clarificationContext?: ClarificationContext | null;
};

export function isClarificationType(value: unknown): value is ClarificationType {
  return typeof value === "string" && (CLARIFICATION_TYPES as readonly string[]).includes(value);
}

/**
 * Resolves the active typed clarification from a conversation row.
 * Legacy rows that only have `asked_clarification = true` with a NULL
 * `clarification_type` safely resolve to `null` so old conversations never
 * silently accept bare budget refinements or carry forward stale limits.
 */
function normalizeRequestConstraints(value: unknown): ClarificationRequestConstraints | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const source = value as Record<string, unknown>;
  const result: ClarificationRequestConstraints = {};
  for (const key of ["max_total", "max_eta_minutes", "max_dish_price"] as const) {
    const number = source[key];
    if (typeof number === "number" && Number.isFinite(number) && number >= 0) result[key] = number;
  }
  if (source.jain_only === true) result.jain_only = true;
  if (source.open_now === true) result.open_now = true;
  if (source.spice_preference === "spicy" || source.spice_preference === "mild") {
    result.spice_preference = source.spice_preference;
  }
  return Object.keys(result).length ? result : undefined;
}

export function resolvePendingClarification(
  row: PersistedClarificationFields | null | undefined
): ClarificationContext | null {
  if (!row) return null;
  const stored = row.clarificationContext;
  const type = isClarificationType(row.clarificationType)
    ? row.clarificationType
    : stored && isClarificationType(stored.type) ? stored.type : null;
  if (!type) return null;
  const requestConstraints = normalizeRequestConstraints(stored?.requestConstraints);
  return {
    type,
    ...(typeof stored?.prompt === "string" ? { prompt: stored.prompt } : {}),
    ...(typeof stored?.askedAt === "string" ? { askedAt: stored.askedAt } : {}),
    ...(requestConstraints ? { requestConstraints } : {})
  };
}

export function shouldAcceptBudgetRefinement(clarification: ClarificationContext | null): boolean {
  return clarification?.type === "budget";
}

export function shouldCarryForwardLimit(
  clarification: ClarificationContext | null,
  field: "max_total" | "max_eta_minutes"
): boolean {
  if (!clarification) return false;
  switch (clarification.type) {
    case "budget":
    case "eta":
    case "cuisine_dish":
    case "dietary_preference":
      return field === "max_total" || field === "max_eta_minutes";
    case "other":
      return false;
  }
}

const CONFIRMATION_QUESTION_RE = /\b(place\s+(?:this|the)\s+order|confirm\s+(?:this|the)?\s*(?:order|preview)?|proceed\s+with\s+(?:this|the)\s+order|shall\s+i\s+(?:place|confirm|go\s+ahead)|would\s+you\s+like\s+(?:me\s+)?to\s+(?:place|confirm|proceed|order)|ready\s+to\s+(?:place|order|confirm)|go\s+ahead\s+(?:and\s+)?(?:place|order)|should\s+i\s+(?:place|confirm))\b/i;

const GENERIC_CLOSER_RE = /^(?:anything\s+else|can\s+i\s+help\s+(?:you\s+)?with\s+anything\s+else|is\s+there\s+anything\s+else|need\s+anything\s+else|let\s+me\s+know\s+if\s+you\s+(?:need|want)\s+anything\s+else|aur\s+kuch)\??$/i;

const QUESTION_FOCUS_RULES: ReadonlyArray<{ type: ClarificationType; pattern: RegExp }> = [
  {
    type: "budget",
    pattern: /\b(what(?:'s|\s+is)?\s+(?:your\s+)?budget|which\s+budget|budget\s+(?:limit|range|cap|ceiling)|price\s+(?:limit|range|cap|ceiling)|how\s+much\s+(?:would\s+you\s+like|do\s+you\s+want|are\s+you\s+looking)\s+to\s+spend|how\s+much\s+(?:is\s+)?your\s+(?:max|budget)|max(?:imum)?\s+(?:total|budget|price|spend)|under\s+how\s+much|what\s+price|kitna\s+budget|kitne\s+tak)\b/i
  },
  {
    type: "eta",
    pattern: /\b(how\s+(?:soon|fast|quickly)|what(?:'s|\s+is)?\s+(?:your\s+)?(?:eta|delivery\s+time|time\s+limit|deadline)|within\s+how\s+(?:many|long)|how\s+many\s+minutes|preferred\s+delivery\s+(?:time|window|eta)|by\s+when|kitni\s+der|kab\s+tak)\b/i
  },
  {
    type: "dietary_preference",
    pattern: /\b(spicy\s+or\s+mild|mild\s+or\s+spicy|spice\s+(?:level|preference)|veg(?:etarian)?\s+or\s+non[- ]?veg|non[- ]?veg\s+or\s+veg|jain[- ]?(?:friendly|only)|any\s+(?:allergies|allergens|dietary\s+restrictions?)|diet(?:ary)?\s+(?:preference|requirement|restriction)|egg(?:etarian)?\s+okay|do\s+you\s+prefer\s+(?:spicy|mild|veg|jain))\b/i
  },
  {
    type: "cuisine_dish",
    pattern: /\b((?:which|what)\s+(?:cuisine|dish(?:es)?|restaurant|branch|food|meal|item)|what\s+(?:would\s+you\s+like|are\s+you\s+(?:craving|in\s+the\s+mood\s+for))(?:\s+to\s+(?:eat|order))?|south\s+indian\s+or\s+north\s+indian|north\s+indian\s+or\s+south\s+indian|kya\s+khana|kaun(?:sa|si)\s+(?:dish|cuisine|restaurant))\b/i
  }
];

function extractQuestions(text: string): string[] {
  const normalized = text.replace(/\r?\n+/g, " ").trim();
  if (!normalized) return [];
  const matches = normalized.match(/[^.!?]*\?/g) ?? [];
  return matches
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 1)
    .filter((sentence) => !GENERIC_CLOSER_RE.test(sentence))
    .filter((sentence) => !CONFIRMATION_QUESTION_RE.test(sentence));
}

export function classifyClarificationMessage(
  text: string,
  options: { hasPendingConfirmation?: boolean; askedAt?: string; requestConstraints?: ClarificationRequestConstraints } = {}
): ClarificationContext | null {
  if (options.hasPendingConfirmation) return null;
  const questions = extractQuestions(text);
  if (questions.length === 0) return null;

  const askedAt = options.askedAt ?? new Date().toISOString();
  for (const question of questions) {
    for (const rule of QUESTION_FOCUS_RULES) {
      if (rule.pattern.test(question)) {
        return {
          type: rule.type,
          prompt: question.slice(0, 240),
          askedAt,
          ...(options.requestConstraints && Object.keys(options.requestConstraints).length
            ? { requestConstraints: options.requestConstraints }
            : {})
        };
      }
    }
  }

  return {
    type: "other",
    prompt: questions[questions.length - 1].slice(0, 240),
    askedAt,
    ...(options.requestConstraints && Object.keys(options.requestConstraints).length
      ? { requestConstraints: options.requestConstraints }
      : {})
  };
}
