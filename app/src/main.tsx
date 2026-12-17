import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { API_URL, initData } from "./data/source";

const root = createRoot(document.getElementById("root")!);

/* The app modules read the datasets when they are first evaluated, so they are
   imported only after initData() has settled: bundled data, or the read-only API
   when VITE_API_URL is set. initData() never rejects; it falls back to the bundle. */
async function boot() {
  if (API_URL)
    root.render(
      <p role="status" className="p-6 text-sm text-muted-foreground">
        Cargando datos…
      </p>,
    );
  await initData();
  const { default: App } = await import("./App.tsx");
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void boot();
