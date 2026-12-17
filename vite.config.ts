import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { workflow } from "workflow/vite";

export default defineConfig({
  plugins: [react(), workflow()],
  build: { target: "es2022" },
});
