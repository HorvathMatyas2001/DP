import {useCallback, useState} from 'react';
import {saveGridToFile, loadGridFromFile} from '../services/fileService';
import {Grid} from '../types';

export const useFileOperations = () => {
    const [currentFileName, setCurrentFileName] = useState<string>('');
    const [currentFilePath, setCurrentFilePath] = useState<string>('');

    const saveFile = useCallback(async (grid: Grid, filePath?: string): Promise<boolean> => {
        const pathToUse = filePath || currentFilePath;

        if (!pathToUse) {
            alert('No file path set. Please create a new file first (File → New).');
            return false;
        }

        try {
            await saveGridToFile(grid, pathToUse);
            console.log('Board saved successfully to:', pathToUse);
            alert('Board saved successfully!');
            return true;
        } catch (error) {
            console.error('Failed to save board:', error);
            alert('Failed to save board: ' + error);
            return false;
        }
    }, [currentFilePath]);

    const loadFile = useCallback(async (filePath: string) => {
        try {
            const result = await loadGridFromFile(filePath);

            // Extract file name from path
            const pathParts = filePath.split(/[\\/]/);
            const fileNameWithExt = pathParts[pathParts.length - 1];
            const fileName = fileNameWithExt.replace('.json', '');

            setCurrentFileName(fileName);
            setCurrentFilePath(filePath);

            return result;
        } catch (error) {
            console.error('Failed to load file:', error);
            throw error;
        }
    }, []);

    const createNewFile = useCallback((fileName: string, filePath: string) => {
        setCurrentFileName(fileName);
        setCurrentFilePath(filePath);
    }, []);

    return {
        currentFileName,
        currentFilePath,
        saveFile,
        loadFile,
        createNewFile,
        setCurrentFileName,
        setCurrentFilePath
    };
};