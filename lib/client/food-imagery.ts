export type FoodImageAsset = {
  src: string;
  alt: string;
  key: string;
};

/**
 * Curated local food photography stored in `public/editorial/`.
 * Every asset is pre-cropped to clean aspect ratios so cards and thumbnails
 * never suffer distortion, hotlink failures, or mismatched cuisines.
 */
export const CUISINE_IMAGES: Record<string, FoodImageAsset> = {
  biryani: {
    key: "biryani",
    src: "/editorial/cuisine-biryani.jpg",
    alt: "Fragrant basmati biryani served in a warm ceramic bowl"
  },
  chinese: {
    key: "chinese",
    src: "/editorial/cuisine-chinese.jpg",
    alt: "Hot wok-tossed noodles with crisp vegetables and savory broth"
  },
  desserts: {
    key: "desserts",
    src: "/editorial/cuisine-desserts.jpg",
    alt: "Warm Indian dessert plate garnished for evening service"
  },
  healthy: {
    key: "healthy",
    src: "/editorial/cuisine-healthy.jpg",
    alt: "Fresh seasonal grain and greens bowl with vibrant vegetables"
  },
  "north indian": {
    key: "north-indian",
    src: "/editorial/cuisine-north-indian.jpg",
    alt: "North Indian platter with spiced curry bowls and warm flatbread"
  },
  seafood: {
    key: "seafood",
    src: "/editorial/cuisine-seafood.jpg",
    alt: "Herb-crusted seafood fillet plated with fresh coastal accompaniments"
  },
  "south indian": {
    key: "south-indian",
    src: "/editorial/cuisine-south-indian.jpg",
    alt: "Crisp spiced South Indian appetizer served warm with chutney"
  },
  "street food": {
    key: "street-food",
    src: "/editorial/cuisine-street-food.jpg",
    alt: "Richly spiced Indian street-style dish served hot in a bowl"
  }
};

export const HERO_PANEER_IMAGE: FoodImageAsset = {
  key: "hero-paneer",
  src: "/editorial/hero-paneer.jpg",
  alt: "Rich paneer butter masala simmered in a warm tomato-spice gravy"
};

export const EDITORIAL_BANNER_IMAGE: FoodImageAsset = {
  key: "table-biryani",
  src: "/editorial/table-biryani.jpg",
  alt: "Aromatic biryani spread plated in warm evening light"
};

const DISH_KEYWORD_RULES: ReadonlyArray<{ keywords: readonly string[]; asset: FoodImageAsset }> = [
  {
    keywords: ["biryani", "pulao", "khichdi", "dum rice", "jeera rice", "lemon rice"],
    asset: CUISINE_IMAGES.biryani
  },
  {
    keywords: ["dosa", "idli", "vada", "upma", "uttapam", "pongal", "appam", "sambar", "chettinad", "rasam"],
    asset: CUISINE_IMAGES["south indian"]
  },
  {
    keywords: ["noodle", "hakka", "chow mein", "ramen", "manchurian", "fried rice", "momo", "dim sum", "chilli garlic", "schezwan", "spring roll"],
    asset: CUISINE_IMAGES.chinese
  },
  {
    keywords: ["gulab jamun", "halwa", "kheer", "payasam", "brownie", "cake", "ice cream", "rasmalai", "ladoo", "kulfi", "pastry", "dessert", "sweet", "waffle"],
    asset: CUISINE_IMAGES.desserts
  },
  {
    keywords: ["fish", "prawn", "shrimp", "crab", "squid", "seafood", "salmon", "surmai", "pomfret", "calamari"],
    asset: CUISINE_IMAGES.seafood
  },
  {
    keywords: ["salad", "buddha bowl", "quinoa", "sprouts", "avocado", "oats", "protein bowl", "grilled veg", "soup"],
    asset: CUISINE_IMAGES.healthy
  },
  {
    keywords: ["chaat", "pani puri", "bhel", "sev puri", "samosa", "kachori", "pav bhaji", "vada pav", "pakora", "tikki", "dahi puri", "chole bhature"],
    asset: CUISINE_IMAGES["street food"]
  },
  {
    keywords: ["paneer", "butter masala", "tikka masala", "shahi paneer", "kadai paneer", "palak paneer"],
    asset: HERO_PANEER_IMAGE
  },
  {
    keywords: ["naan", "roti", "paratha", "dal", "korma", "kofta", "chana", "rajma", "curry", "chicken", "mutton", "keema", "thali", "kulcha"],
    asset: CUISINE_IMAGES["north indian"]
  }
];

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Resolves the best matched local food photograph for a restaurant based on its
 * declared cuisines. Returns null when no cuisine confidently matches so callers
 * can display an editorial fallback instead of showing an unrelated dish.
 */
export function resolveRestaurantImage(cuisines: readonly string[] | undefined): FoodImageAsset | null {
  if (!cuisines || cuisines.length === 0) return null;
  for (const raw of cuisines) {
    const key = normalize(raw);
    const exact = CUISINE_IMAGES[key];
    if (exact) return exact;
  }
  return null;
}

/**
 * Resolves the best matched local food photograph for a dish based strictly on
 * dish name keywords first, then restaurant cuisine fallback. Returns null when
 * neither matches confidently (never substitutes an unrelated dish like dessert
 * for biryani).
 */
export function resolveDishImage(
  dishName: string,
  restaurantCuisines?: readonly string[]
): FoodImageAsset | null {
  const name = normalize(dishName);
  if (name) {
    for (const rule of DISH_KEYWORD_RULES) {
      if (rule.keywords.some((kw) => name.includes(kw))) {
        return rule.asset;
      }
    }
  }
  return resolveRestaurantImage(restaurantCuisines);
}
