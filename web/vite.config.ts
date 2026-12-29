import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// /api goes to the API, the same way nginx does it in Docker
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": { target: "http://127.0.0.1:4000", rewrite: (path) => path.replace(/^\/api/, "") } } },
});
