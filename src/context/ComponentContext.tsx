// src/context/ComponentContext.tsx
import { createContext, useContext, useState, ReactNode } from "react";

export type DrawType = "NONE" | "VALVE" | "PUMP" | "PIPE" | "SENSOR";

interface ComponentContextProps {
    drawType: DrawType;
    setDrawType: (type: DrawType) => void;
}

const ComponentContext = createContext<ComponentContextProps | null>(null);

export const ComponentProvider = ({ children }: { children: ReactNode }) => {
    const [drawType, setDrawType] = useState<DrawType>("NONE");

    return (
        <ComponentContext.Provider value={{ drawType, setDrawType }}>
            {children}
        </ComponentContext.Provider>
    );
};

export const useComponent = () => {
    const ctx = useContext(ComponentContext);
    if (!ctx) throw new Error("useComponent must be used inside ComponentProvider");
    return ctx;
};
