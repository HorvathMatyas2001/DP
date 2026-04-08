import {useCallback} from 'react';
import {Component} from '../types';
import {useFileOperations} from './useFileOperations';
import {useGrid} from './useGrid';
import {recalculateSimulationState} from '../services/simulationService';


type UseTileGridFileControllerParams = {
    fileOps: ReturnType<typeof useFileOperations>;
    gridHook: ReturnType<typeof useGrid>;
    setShowSaveAsDialog: (show: boolean) => void;
    setShowOpenFileDialog: (show: boolean) => void;
    setSelectedComponent: (component: Component | null | undefined) => void;
};

export const useTileGridFileController = ({
                                              fileOps,
                                              gridHook,
                                              setShowSaveAsDialog,
                                              setShowOpenFileDialog,
                                              setSelectedComponent
                                          }: UseTileGridFileControllerParams) => {
    const { createNewFile, saveFile, loadFile } = fileOps;
    const { grid, setGrid, setGridSize, resetGrid } = gridHook;
    const handleCreateNewFile = useCallback((fileName: string, width: number, height: number, fullPath: string) => {
        console.log('Creating new file:', {fileName, width, height, path: fullPath});
        createNewFile(fileName, fullPath);
        resetGrid(height, width);
        setSelectedComponent(undefined);
    }, [createNewFile, resetGrid, setSelectedComponent]);

    const handleSave = useCallback(async () => {
        await saveFile(grid);
    }, [saveFile, grid]);

    const handleSaveAs = useCallback(async (filePath: string) => {
        const success = await saveFile(grid, filePath);

        if (success) {
            setShowSaveAsDialog(false);
        }
    }, [saveFile, grid, setShowSaveAsDialog]);

    const handleOpen = useCallback(async (filePath: string) => {
        try {
            const result = await loadFile(filePath);

            setGrid(recalculateSimulationState(result.grid));
            setGridSize({ rows: result.height, cols: result.width });
            setShowOpenFileDialog(false);
        } catch (error) {
            console.error('Failed to load file:', error);
            alert('Could not load the file. Check the console for details.');
        }
    }, [loadFile, setGrid, setGridSize, setShowOpenFileDialog]);

    return {
        handleCreateNewFile,
        handleSave,
        handleSaveAs,
        handleOpen
    };
};