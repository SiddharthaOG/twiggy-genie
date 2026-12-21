import type { CartView } from "@/components/cart/cart-panel";

// Mock adapter for isolated frontend development and local UI prototyping.
// It is never selected by the production API path.
export const mockCart: CartView = {
  cart: {
    id: "mock-cart", restaurant_id: "R001",
    restaurant: { id: "R001", name: "Chaat Hub 1", cuisine: "South Indian" },
    items: [
      { dish_id: "D0001", name: "Mysore Masala Dosa", quantity: 1, unit_price: 343, allergens: [], veg_type: "veg", veg: true, jain_friendly: false }
    ],
    subtotal: 343, delivery_fee: 0, total: 343
  },
  effective_constraints: { diet: "veg", exclude_allergens: ["peanuts"] },
  is_orderable: true
};
