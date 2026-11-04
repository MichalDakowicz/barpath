import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // The mobile app pins its own react, hoisted to the root; react-dom must use the web copy.
  resolve: { dedupe: ["react", "react-dom"] },
  server: { port: 5173, strictPort: true },
});
