import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

// Restore the selected app palette before the first render so navigation never
// flashes or falls back to Grutto green after a reload.
try {
  const savedThemeColor = localStorage.getItem("grutto_theme_color");
  const allowedThemeColors = ["green", "red", "pink", "blue", "purple", "yellow", "orange"];
  document.documentElement.dataset.themeColor = allowedThemeColors.includes(savedThemeColor || "") ? savedThemeColor! : "green";
} catch {
  document.documentElement.dataset.themeColor = "green";
}

createRoot(document.getElementById("root")!).render(<App />);
