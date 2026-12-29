import { Theme } from "@astryxdesign/core/theme";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme/global.css";
import { portalTheme } from "./theme/portal";

createRoot(document.getElementById("root")!).render(
  // always light, so the screens look the same on every machine
  <Theme theme={portalTheme} mode="light">
    <App />
  </Theme>,
);
