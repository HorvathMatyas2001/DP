// src/App.tsx
import  { useState } from "react";
import Header from "./components/Header";
import MainLayout from "./components/MainLayout";
import NewFileDialog from "./components/Dialogs/NewFileDialog";
import { useGrid } from "./context/GridContext";

function App() {
    const [showNewFileDialog, setShowNewFileDialog] = useState(false);
    const { dispatch } = useGrid();

    const handleCreateNewFile = (
        fileName: string,
        width: number,
        height: number,
        path: string
    ) => {
        console.log("Creating new file:", { fileName, width, height, path });

        // Reset grid first
        dispatch({ type: "RESET_GRID" });

        // Then initialize new grid
        setTimeout(() => {
            dispatch({ type: "INIT_GRID", width, height });
        }, 0);
    };

    return (
        <div className="h-screen flex flex-col">
            <Header onNewFile={() => setShowNewFileDialog(true)} />
            <MainLayout />
            {showNewFileDialog && (
                <NewFileDialog
                    onClose={() => setShowNewFileDialog(false)}
                    onCreate={handleCreateNewFile}
                />
            )}
        </div>
    );
}

export default App;
