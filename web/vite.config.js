import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

//base must match the repo name so GitHub Pages can find the files
export default defineConfig({
  plugins: [react()],
  base: "/LOL_Draft_Project/",
});
