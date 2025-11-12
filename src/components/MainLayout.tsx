import React from "react";
import ComponentPalette from "./ComponentPalette.tsx";
import Canvas from "./Canvas/Canvas.tsx";
import InfoPanel from "./InfoPanel.tsx";

const MainLayout: React.FC = () => {
    return (
        <div className="flex flex-1 h-full overflow-hidden">
            <div className="w-1/5 border-r border-gray-300">
                <ComponentPalette />
            </div>
            <div className="flex-1 bg-gray-50">
                <Canvas />
            </div>
            <div className="w-1/5 border-l border-gray-300">
                <InfoPanel />
            </div>
        </div>
    );
};

export default MainLayout;