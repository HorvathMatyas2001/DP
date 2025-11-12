// src/components/Dialogs/NewFileDialog.tsx
import React, { useState } from "react";

interface NewFileDialogProps {
    onClose: () => void;
    onCreate?: (fileName: string, width: number, height: number, path: string) => void;
}

const NewFileDialog: React.FC<NewFileDialogProps> = ({ onClose, onCreate }) => {
    const [fileName, setFileName] = useState("");
    const [width, setWidth] = useState(10);
    const [height, setHeight] = useState(10);
    const [path, setPath] = useState("");

    const handleCreate = () => {
        if (!fileName || !path || width <= 0 || height <= 0) {
            alert("Please fill all fields with valid values.");
            return;
        }
        onCreate && onCreate(fileName, width, height, path);
        onClose();
    };

    // This could later use Tauri dialog to browse directories
    const handleBrowse = () => {
        // Placeholder: in Tauri, you can use invoke('open_dialog') here
        const fakePath = "/user/schemes";
        setPath(fakePath);
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded shadow-lg w-96 p-6">
                <h2 className="text-xl font-bold mb-4">New Scheme</h2>

                <div className="space-y-3">
                    <div>
                        <label className="block font-medium mb-1">File Name</label>
                        <input
                            type="text"
                            value={fileName}
                            onChange={(e) => setFileName(e.target.value)}
                            className="w-full border rounded px-2 py-1"
                            placeholder="Enter file name"
                        />
                    </div>

                    <div className="flex space-x-2">
                        <div className="flex-1">
                            <label className="block font-medium mb-1">Width</label>
                            <input
                                type="number"
                                value={width}
                                min={1}
                                onChange={(e) => setWidth(parseInt(e.target.value))}
                                className="w-full border rounded px-2 py-1"
                            />
                        </div>
                        <div className="flex-1">
                            <label className="block font-medium mb-1">Height</label>
                            <input
                                type="number"
                                value={height}
                                min={1}
                                onChange={(e) => setHeight(parseInt(e.target.value))}
                                className="w-full border rounded px-2 py-1"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block font-medium mb-1">Save Location</label>
                        <div className="flex">
                            <input
                                type="text"
                                value={path}
                                readOnly
                                className="flex-1 border rounded-l px-2 py-1"
                                placeholder="Select folder"
                            />
                            <button
                                onClick={handleBrowse}
                                className="bg-gray-200 border-l border-gray-300 px-3 rounded-r hover:bg-gray-300"
                            >
                                Browse
                            </button>
                        </div>
                    </div>
                </div>

                <div className="mt-6 flex justify-end space-x-2">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 rounded bg-gray-200 hover:bg-gray-300"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleCreate}
                        className="px-4 py-2 rounded bg-blue-600 text-white hover:bg-blue-700"
                    >
                        Create
                    </button>
                </div>
            </div>
        </div>
    );
};

export default NewFileDialog;
