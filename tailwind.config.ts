import type { Config } from "tailwindcss";

// Tailwind v4 is configured CSS-first in app/globals.css.
// This file is retained as a clear extension point for the frontend handoff.
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"]
};
export default config;
