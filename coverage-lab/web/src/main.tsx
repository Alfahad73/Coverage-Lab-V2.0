import { setSharePreference } from "./lab/privacy.ts";
import { AccessGate } from "./lab/Owner.tsx";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Isolate the original English tools and their styles from the multilingual workspace.
async function start() {
  let mask = true;
  try { mask = localStorage.getItem("cl.studio.share") === "true"; } catch {}
  setSharePreference(mask);
  const classic = !mask && new URLSearchParams(location.search).has("classic");
  if (classic) await import("./theme.css");
  const App = classic ? (await import("./App.tsx")).App : (await import("./lab/Studio.tsx")).Studio;
  createRoot(document.getElementById("root")!).render(<StrictMode><AccessGate><App /></AccessGate></StrictMode>);
}
void start();
