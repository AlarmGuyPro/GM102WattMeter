// Entry for the standalone desktop app: bundles React and renders the shared
// panel against the app's local HTTP API.
import { createRoot } from "react-dom/client";
import { createHttpClient } from "./client";
import { MeterPanel } from "./MeterPanel";

const client = createHttpClient();
createRoot(document.getElementById("root")!).render(<MeterPanel client={client} />);
