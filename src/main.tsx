import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { GridProvider } from "./context/GridContext";
import "./index.css";
import {ComponentProvider} from "./context/ComponentContext.tsx";

ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
        <GridProvider>
            <ComponentProvider>
                <App />
            </ComponentProvider>
        </GridProvider>
    </React.StrictMode>
);
