// src/components/Canvas/Canvas.tsx
import React from "react";
import { useGrid } from "../../context/GridContext";
import { useComponent } from "../../context/ComponentContext";
import Tile from "./Tile";
import { v4 as uuidv4 } from "uuid";

const Canvas: React.FC = () => {
    const { state, dispatch } = useGrid();
    const { drawType, setDrawType } = useComponent();
    const TILE_SIZE = 60;

    if (!state.initialized) {
        return (
            <div className="flex justify-center items-center h-full text-gray-400">
                No grid loaded
            </div>
        );
    }

    // Handle placement when clicking an empty tile
    const handleTileClick = (x: number, y: number) => {
        if (drawType === "NONE") return;

        // Check if a component already exists here
        const existing = state.components.find((c) => c.x === x && c.y === y);
        if (existing) return; // prevent overlap

        // Add component to grid
        dispatch({
            type: "ADD_COMPONENT",
            component: {
                id: uuidv4(),
                type: drawType,
                x,
                y,
            },
        });

        // Reset drawType to NONE if you want single placement per click
        setDrawType("NONE");
    };

    return (
        <div
            className="grid bg-gray-100 p-4"
            style={{
                gridTemplateColumns: `repeat(${state.width}, ${TILE_SIZE}px)`,
                gridTemplateRows: `repeat(${state.height}, ${TILE_SIZE}px)`,
                gap: 4,
            }}
        >
            {Array.from({ length: state.height }).map((_, y) =>
                Array.from({ length: state.width }).map((_, x) => {
                    const component = state.components.find((c) => c.x === x && c.y === y);
                    if (component) {
                        return (
                            <Tile
                                key={component.id}
                                component={component}
                                size={TILE_SIZE}
                                warning={component.warning ?? false}
                                airState={component.airState ?? "AIR"}
                                active={component.active ?? false}
                                onClick={() => handleTileClick(x, y)} // optional: for selecting existing component
                            />
                        );
                    } else {
                        // empty tile
                        return (
                            <div
                                key={`${x}-${y}`}
                                className="border border-gray-300 rounded-md w-[60px] h-[60px] cursor-pointer"
                                onClick={() => handleTileClick(x, y)}
                            />
                        );
                    }
                })
            )}
        </div>
    );
};

export default Canvas;
