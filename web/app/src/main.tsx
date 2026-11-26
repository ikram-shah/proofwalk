import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import App from "./App";
// ?theme=light|dark (for captures) or the person's earlier pick; light by default, so every first visit sees the same design.
// "system" (chosen in the account menu) follows the device.
const pick = new URLSearchParams(location.search).get("theme") ?? (() => { try { return localStorage.getItem("pw-theme"); } catch { return null; } })() ?? "light";
if (pick === "light" || pick === "dark") document.documentElement.dataset.theme = pick;
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
