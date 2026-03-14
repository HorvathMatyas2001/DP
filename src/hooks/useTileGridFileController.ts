import { useCallback } from 'react';
import { Component } from '../types';
import { useFileOperations } from './useFileOperations';
import { useGrid } from './useGrid';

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
    const handleCreateNewFile = useCallback((fileName: string, width: number, height: number, fullPath: string) => {
        console.log('Creating new file:', { fileName, width, height, path: fullPath });
        fileOps.createNewFile(fileName, fullPath);
        gridHook.resetGrid(height, width);
        setSelectedComponent(undefined);
    }, [fileOps, gridHook, setSelectedComponent]);

    const handleSave = useCallback(async () => {
        await fileOps.saveFile(gridHook.grid);
    }, [fileOps, gridHook.grid]);

    const handleSaveAs = useCallback(async (filePath: string) => {
        const success = await fileOps.saveFile(gridHook.grid, filePath);

        if (success) {
            setShowSaveAsDialog(false);
        }
    }, [fileOps, gridHook.grid, setShowSaveAsDialog]);

    const handleOpen = useCallback(async (filePath: string) => {
        try {
            const result = await fileOps.loadFile(filePath);

            gridHook.setGrid(result.grid);
            gridHook.setGridSize({ rows: result.height, cols: result.width });
            setShowOpenFileDialog(false);
        } catch (error) {
            console.error('Failed to load file:', error);
            alert('Could not load the file. Check the console for details.');
        }
    }, [fileOps, gridHook, setShowOpenFileDialog]);

    return {
        handleCreateNewFile,
        handleSave,
        handleSaveAs,
        handleOpen
    };
};