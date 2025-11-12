import React from "react";

const InfoPanel: React.FC = () => {
    return (
        <div className="p-2">
            <h2 className="font-bold mb-2">Component Info</h2>
            <div className="bg-gray-100 p-4 rounded min-h-[200px]">
                <p>Select a component on the grid to see details here.</p>
            </div>
        </div>
    );
};

export default InfoPanel;