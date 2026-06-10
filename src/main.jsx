import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import PokerOdds from "./PokerOdds";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <PokerOdds />
  </StrictMode>
);
