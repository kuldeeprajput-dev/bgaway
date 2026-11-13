import "./styles/globals.css";

import { createRoot } from "react-dom/client";
import { migrateStorage } from "./state/storage";

async function start() {
  await migrateStorage().catch((err) => console.warn("couldn't migrate saved settings:", err));
  const { App } = await import("./ui/App");
  createRoot(document.getElementById("root")!).render(<App />);
}

void start();
