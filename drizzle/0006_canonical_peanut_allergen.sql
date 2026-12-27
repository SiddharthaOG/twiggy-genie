-- Frozen contract allergen vocabulary uses singular `peanut`.
-- Convert previously normalised `peanuts` tags without changing dish/profile records.
UPDATE dishes SET allergens = array_replace(allergens, 'peanuts', 'peanut') WHERE 'peanuts' = ANY(allergens);
UPDATE profiles SET allergens = array_replace(allergens, 'peanuts', 'peanut') WHERE 'peanuts' = ANY(allergens);
UPDATE order_items SET allergens = array_replace(allergens, 'peanuts', 'peanut') WHERE 'peanuts' = ANY(allergens);
