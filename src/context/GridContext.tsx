// src/context/GridContext.tsx
import React, { createContext, useContext, ReactNode } from "react";

export interface PlacedComponent {
    id: string;
    type: string;
    x: number;
    y: number;
    warning?: boolean;
    airState?: "AIR" | "HIGH" | "LOW";
    active?: boolean;
}

interface GridState {
    width: number;
    height: number;
    initialized: boolean;
    components: PlacedComponent[];
}

type GridAction =
    | { type: "INIT_GRID"; width: number; height: number }
    | { type: "RESET_GRID" }
    | { type: "ADD_COMPONENT"; component: PlacedComponent };

const GridContext = createContext<{
    state: GridState;
    dispatch: React.Dispatch<GridAction>;
} | null>(null);

const gridReducer = (state: GridState, action: GridAction): GridState => {
    switch (action.type) {
        case "INIT_GRID":
            return {
                width: action.width,
                height: action.height,
                initialized: true,
                components: [],
            };
        case "RESET_GRID":
            return {
                width: 0,
                height: 0,
                initialized: false,
                components: [],
            };
        case "ADD_COMPONENT":
            return { ...state, components: [...state.components, action.component] };
        default:
            return state;
    }
};

export const GridProvider = ({ children }: { children: ReactNode }) => {
    const [state, dispatch] = React.useReducer(gridReducer, {
        width: 0,
        height: 0,
        initialized: false,
        components: [],
    });

    return (
        <GridContext.Provider value={{ state, dispatch }}>
            {children}
        </GridContext.Provider>
    );
};

export const useGrid = () => {
    const context = useContext(GridContext);
    if (!context) throw new Error("useGrid must be used within GridProvider");
    return context;
};
