import {useEffect, useRef, useState} from 'react';
import {AppMode} from '../types';
import { getCurrentWindow } from '@tauri-apps/api/window';

interface HeaderProps {
    onNew: () => void;
    onOpen: () => void
    onSave: () => void;
    onSaveAs: () => void;
    onAddColumnLeft: () => void;
    onAddColumnRight: () => void;
    onAddRowTop: () => void;
    onAddRowBottom: () => void;
    onRemoveColumnLeft: () => void;
    onRemoveColumnRight: () => void;
    onRemoveRowTop: () => void;
    onRemoveRowBottom: () => void;
    appMode: AppMode;
    onToggleMode: () => void;
    /** True when a run was attempted but blocked due to errors/warnings */
    hasBlockedAttempt: boolean;
}

const Header = ({
                    onNew,
                    onOpen,
                    onSave,
                    onSaveAs,
                    onAddColumnLeft,
                    onAddColumnRight,
                    onAddRowTop,
                    onAddRowBottom,
                    onRemoveColumnLeft,
                    onRemoveColumnRight,
                    onRemoveRowTop,
                    onRemoveRowBottom,
                    appMode,
                    onToggleMode,
                    hasBlockedAttempt,
                }: HeaderProps) => {
    const [showFileMenu, setShowFileMenu] = useState(false);
    const [showEditMenu, setShowEditMenu] = useState(false);
    const [showAddMenu, setShowAddMenu] = useState(false);
    const [showRemoveMenu, setShowRemoveMenu] = useState(false);

    const headerRef = useRef<HTMLDivElement>(null);

    const closeAll = () => {
        setShowFileMenu(false);
        setShowEditMenu(false);
        setShowAddMenu(false);
        setShowRemoveMenu(false);
    };

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
                closeAll();
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const isSimulation = appMode === 'simulation';

    return (
        <div ref={headerRef} className="bg-gray-800 text-white shadow-lg">
            <div className="flex items-center px-4 py-2">
                {/* File Menu */}
                <div className="relative">
                    <button
                        onClick={() => {
                            if (isSimulation) return;
                            setShowFileMenu(!showFileMenu);
                            setShowEditMenu(false);
                        }}
                        className={`px-4 py-2 rounded transition-colors ${isSimulation ?
                            'text-gray-500 cursor-not-allowed' : 'hover:bg-gray-700'}`}
                        disabled={isSimulation}
                    >
                        File
                    </button>
                    {showFileMenu && !isSimulation && (
                        <div className="absolute left-0 mt-1 w-48 bg-white text-gray-800 rounded shadow-lg z-50">
                            <button
                                onClick={() => { onNew(); closeAll(); }}
                                className="w-full text-left px-4 py-2 hover:bg-gray-100"
                            >
                                New
                            </button>
                            <button
                                onClick={() => { onOpen(); closeAll(); }}
                                className="w-full text-left px-4 py-2 hover:bg-gray-100"
                            >
                                Open
                            </button>
                            <button
                                onClick={() => { onSave(); closeAll(); }}
                                className="w-full text-left px-4 py-2 hover:bg-gray-100"
                            >
                                Save
                            </button>
                            <button
                                onClick={() => { onSaveAs(); closeAll(); }}
                                className="w-full text-left px-4 py-2 hover:bg-gray-100"
                            >
                                Save As
                            </button>
                            <hr className="my-1"/>
                            <button
                                onClick={() => getCurrentWindow().close()}
                                className="w-full text-left px-4 py-2 hover:bg-gray-100"
                            >
                                Exit
                            </button>
                        </div>
                    )}
                </div>

                {/* Edit Menu */}
                <div className="relative">
                    <button
                        onClick={() => {
                            if (isSimulation) return;
                            setShowEditMenu(!showEditMenu);
                            setShowFileMenu(false);
                        }}
                        className={`px-4 py-2 rounded transition-colors ${isSimulation ?
                            'text-gray-500 cursor-not-allowed' : 'hover:bg-gray-700'}`}
                        disabled={isSimulation}
                    >
                        Edit
                    </button>
                    {showEditMenu && !isSimulation && (
                        <div className="absolute left-0 mt-1 w-48 bg-white text-gray-800 rounded shadow-lg z-50">
                            {/* Add submenu */}
                            <div
                                className="relative"
                                onMouseEnter={() => setShowAddMenu(true)}
                                onMouseLeave={() => setShowAddMenu(false)}
                            >
                                <button className="w-full text-left px-4 py-2 hover:bg-gray-100 flex justify-between">
                                    Add <span>›</span>
                                </button>
                                {showAddMenu && (
                                    <div className="absolute left-full top-0 w-48 bg-white text-gray-800 rounded shadow-lg z-50">
                                        <button onClick={() => { onAddColumnLeft(); closeAll(); }} className="w-full text-left px-4 py-2 hover:bg-gray-100">
                                            Column to Left
                                        </button>
                                        <button onClick={() => { onAddColumnRight(); closeAll(); }} className="w-full text-left px-4 py-2 hover:bg-gray-100">
                                            Column to Right
                                        </button>
                                        <button onClick={() => { onAddRowTop(); closeAll(); }} className="w-full text-left px-4 py-2 hover:bg-gray-100">
                                            Row to Top
                                        </button>
                                        <button onClick={() => { onAddRowBottom(); closeAll(); }} className="w-full text-left px-4 py-2 hover:bg-gray-100">
                                            Row to Bottom
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Remove submenu */}
                            <div
                                className="relative"
                                onMouseEnter={() => setShowRemoveMenu(true)}
                                onMouseLeave={() => setShowRemoveMenu(false)}
                            >
                                <button className="w-full text-left px-4 py-2 hover:bg-gray-100 flex justify-between">
                                    Remove <span>›</span>
                                </button>
                                {showRemoveMenu && (
                                    <div className="absolute left-full top-0 w-48 bg-white text-gray-800 rounded shadow-lg z-50"
                                         onMouseEnter={() => setShowRemoveMenu(true)}
                                         onMouseLeave={() => setShowRemoveMenu(false)}
                                    >
                                        <button onClick={() => { onRemoveColumnLeft(); closeAll(); }} className="w-full text-left px-4 py-2 hover:bg-gray-100">
                                            Column from Left
                                        </button>
                                        <button onClick={() => { onRemoveColumnRight(); closeAll(); }} className="w-full text-left px-4 py-2 hover:bg-gray-100">
                                            Column from Right
                                        </button>
                                        <button onClick={() => { onRemoveRowTop(); closeAll(); }} className="w-full text-left px-4 py-2 hover:bg-gray-100">
                                            Row from Top
                                        </button>
                                        <button onClick={() => { onRemoveRowBottom(); closeAll(); }} className="w-full text-left px-4 py-2 hover:bg-gray-100">
                                            Row from Bottom
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {/* Spacer */}
                <div className="flex-1" />

                {/* Mode indicator badge + error message */}
                <div className="flex items-center gap-3 mr-2">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                        isSimulation
                            ? 'bg-green-900/40 border-green-500 text-green-400'
                            : 'bg-gray-700 border-gray-500 text-gray-400'
                    }`}>
                        {isSimulation ? 'SIMULATION' : 'EDITOR'}
                    </span>

                    {/* "Fix errors" message — only shown after a blocked run attempt */}
                    {!isSimulation && hasBlockedAttempt && (
                        <span className="text-xs text-red-400 font-medium flex items-center gap-1">
                            <span>⚠</span> Fix errors to run
                        </span>
                    )}

                    {/* Run / Stop button — always green when in editor, always clickable */}
                    <button
                        onClick={onToggleMode}
                        title={isSimulation ? 'Stop simulation (Esc)' : 'Run simulation'}
                        className={`flex items-center justify-center w-8 h-8 rounded-full font-bold text-white transition-all shadow-md ${
                            isSimulation
                                ? 'bg-red-500 hover:bg-red-400 active:scale-95'
                                : 'bg-green-500 hover:bg-green-400 active:scale-95'
                        }`}
                    >
                        {isSimulation ? (
                            /* Stop square */
                            <span className="w-3 h-3 bg-white rounded-sm block" />
                        ) : (
                            /* Play triangle */
                            <span
                                className="block"
                                style={{
                                    width: 0,
                                    height: 0,
                                    borderTop: '5px solid transparent',
                                    borderBottom: '5px solid transparent',
                                    borderLeft: '9px solid white',
                                    marginLeft: '2px',
                                }}
                            />
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default Header;