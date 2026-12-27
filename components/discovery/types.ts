export type DiscoveryDishPreview = {
  id: string;
  name: string;
  price: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: string;
  allergens: string[];
  prep_time_minutes: number;
};

export type DiscoveryRestaurant = {
  id: string;
  name: string;
  cuisine: string[];
  rating: number;
  price_band: string;
  eta_minutes: number;
  is_open: boolean;
  city: string;
  veg: boolean;
  jain_friendly: boolean;
  min_dish_price: number;
  menu_preview: DiscoveryDishPreview[];
};

export type MenuDish = {
  id: string;
  name: string;
  price: number;
  veg: boolean;
  veg_type: string;
  jain_friendly: boolean;
  eggetarian: boolean;
  spice_level: string;
  allergens: string[];
  prep_time_minutes: number;
  allowed: boolean;
  blocked_by: Array<"DIET_VIOLATION" | "ALLERGEN_CONFLICT">;
  compatible_with_profile: boolean;
};

export type RestaurantMenuPayload = {
  restaurant: {
    id: string;
    name: string;
    cuisine: string[];
    rating: number;
    price_band: string;
    eta_minutes: number | null;
    is_open: boolean;
  };
  dishes: MenuDish[];
  is_orderable: boolean;
  blocked_reason: "RESTAURANT_CLOSED" | "NOT_SERVICEABLE" | null;
};
