// src/components/Canvas/Tile.tsx
import React from "react";
import { PlacedComponent } from "../../context/GridContext";

interface TileProps {
    component: PlacedComponent;
    size: number; // pixels
    onClick?: (comp: PlacedComponent) => void;
}

interface TileState {
    warning?: boolean;
    airState?: "AIR" | "HIGH" | "LOW";
    active?: boolean;
}

const Tile: React.FC<TileProps & TileState> = ({
                                                   component,
                                                   size,
                                                   warning = false,
                                                   airState = "AIR",
                                                   active = false,
                                                   onClick,
                                               }) => {
    const colors: Record<typeof airState, string> = {
        AIR: "#a3bffa",
        HIGH: "#6366f1",
        LOW: "#c7d2fe",
    };

    return (
        <div
            className="relative border border-gray-400 rounded-md"
            style={{
                width: size,
                height: size,
                margin: 2,
                backgroundColor: colors[airState],
            }}
            onClick={() => onClick && onClick(component)}
        >
            {/* Name label on top border, slightly outside */}
            <div
                className="absolute -top-2 left-1/2 -translate-x-1/2 bg-white px-1 text-xs border border-gray-300 rounded"
            >
                {component.type}
            </div>

            {/* Warning circle top-left */}
            {warning && (
                <div
                    className="absolute top-1 left-1 w-4 h-4 rounded-full bg-yellow-400 text-black text-xs font-bold flex items-center justify-center border border-gray-600"
                >
                    !
                </div>
            )}

            {/* Air/Vacuum indicator bottom-left */}
            <div
                className="absolute bottom-1 left-1 text-xs font-semibold"
            >
                {airState}
            </div>

            {/* Active button bottom-right */}
            {active && (
                <button
                    className="absolute bottom-1 right-1 w-4 h-4 bg-green-500 rounded text-white text-[10px] flex items-center justify-center"
                >
                    A
                </button>
            )}
        </div>
    );
};

export default Tile;
