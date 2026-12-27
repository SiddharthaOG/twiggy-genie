export type DishMentionCandidate = { id: string; name: string };

function normalizeDishMention(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Match explicit catalogue dish mentions without treating a shorter dish name
 * as mentioned when it is only a substring of a more specific mentioned name.
 */
export function findSpecificDishMentions<T extends DishMentionCandidate>(
  text: string,
  catalogue: T[]
): Set<string> {
  const normalizedText = normalizeDishMention(text);
  // When the assistant includes an exact catalogue ID, that ID is the
  // unambiguous identity. Do not fan one named dish out to every duplicate
  // menu variant that happens to share the same display name.
  const explicitlyIdentified = catalogue.filter((dish) =>
    normalizedText.includes(normalizeDishMention(dish.id))
  );
  if (explicitlyIdentified.length > 0) return new Set(explicitlyIdentified.map((dish) => dish.id));

  const mentioned = catalogue.filter((dish) => {
    const name = normalizeDishMention(dish.name);
    return dish.name.trim().length >= 4 &&
      (normalizedText.includes(name) || normalizedText.includes(normalizeDishMention(dish.id)));
  });
  return new Set(mentioned.filter((dish) => {
    const name = normalizeDishMention(dish.name);
    return !catalogue.some((other) => {
      if (other.id === dish.id) return false;
      const otherName = normalizeDishMention(other.name);
      return otherName.length > name.length &&
        otherName.includes(name) &&
        normalizedText.includes(otherName);
    });
  }).map((dish) => dish.id));
}
