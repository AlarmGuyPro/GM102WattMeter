// Entry for the standalone desktop app: bundles React and the fonts (the app
// must work offline), and renders the shared panel against the local HTTP API.
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/old-standard-tt/latin-400.css";
import "@fontsource/old-standard-tt/latin-400-italic.css";
import "@fontsource/nixie-one/latin-400.css";
import { createRoot } from "react-dom/client";
import { createHttpClient } from "./client";
import { MeterPanel } from "./MeterPanel";

const client = createHttpClient();
createRoot(document.getElementById("root")!).render(<MeterPanel client={client} />);
