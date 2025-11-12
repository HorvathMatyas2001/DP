// src/components/ComponentPalette.tsx
import React from "react";
import { useComponent } from "../context/ComponentContext";

const components = ["VALVE", "PUMP", "PIPE", "SENSOR"];

const ComponentPalette: React.FC = () => {
    const { drawType, setDrawType } = useComponent();

    return (
        <div className="p-2">
            <h2 className="font-bold mb-2">Components</h2>
            <ul className="space-y-2">
                {components.map((type) => (
                    <li
                        key={type}
                        onClick={() => setDrawType(drawType === type ? "NONE" : (type as any))}
                        className={`p-2 text-center rounded cursor-pointer ${
                            drawType === type
                                ? "bg-blue-500 text-white"
                                : "bg-gray-200 hover:bg-gray-300"
                        }`}
                    >
                        {type}
                    </li>
                ))}
            </ul>
        </div>
    );
};

export default ComponentPalette;
