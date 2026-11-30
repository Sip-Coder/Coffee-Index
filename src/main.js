import "./styles.css";
import { mountCoffeeTickers } from "./coffee-tickers.js";

const app = document.querySelector("#app");
app.innerHTML = '<main class="site-shell" id="coffee-tickers"></main>';
mountCoffeeTickers(app.querySelector("main"));
