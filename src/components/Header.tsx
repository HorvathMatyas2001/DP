import {useState} from 'react';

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
                    onRemoveRowBottom
                }: HeaderProps) => {
    const [showFileMenu, setShowFileMenu] = useState(false);
    const [showEditMenu, setShowEditMenu] = useState(false);
    const [showAddMenu, setShowAddMenu] = useState(false);
    const [showRemoveMenu, setShowRemoveMenu] = useState(false);

    return (
        <div className="bg-gray-800 text-white shadow-lg">
            <div className="flex items-center px-4 py-2">
                {/* File Menu */}
                <div className="relative">
                    <button
                        onClick={() => {
                            setShowFileMenu(!showFileMenu);
                            setShowEditMenu(false);
                        }}
                        className="px-4 py-2 hover:bg-gray-700 rounded"
                    >
                        File
                    </button>
                    {showFileMenu && (
                        <div className="absolute left-0 mt-1 w-48 bg-white text-gray-800 rounded shadow-lg z-50">
                            <button
                                onClick={() => {
                                    onNew();
                                    setShowFileMenu(false);
                                }}
                                className="w-full text-left px-4 py-2 hover:bg-gray-100"
                            >
                                New
                            </button>
                            <button
                                onClick={() => {
                                    onOpen();
                                    setShowFileMenu(false);
                                }}
                                className="w-full text-left px-4 py-2 hover:bg-gray-100"
                            >
                                Open
                            </button>
                            <button
                                onClick={() => {
                                    onSave();
                                    setShowFileMenu(false);
                                }}
                                className="w-full text-left px-4 py-2 hover:bg-gray-100"
                            >
                                Save
                            </button>
                            <button
                                onClick={() => {
                                    onSaveAs();
                                    setShowFileMenu(false);
                                }}
                                className="w-full text-left px-4 py-2 hover:bg-gray-100"
                            >
                                Save As
                            </button>
                            <hr className="my-1"/>
                            <button
                                onClick={() => window.close()}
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
                            setShowEditMenu(!showEditMenu);
                            setShowFileMenu(false);
                        }}
                        className="px-4 py-2 hover:bg-gray-700 rounded"
                    >
                        Edit
                    </button>
                    {showEditMenu && (
                        <div className="absolute left-0 mt-1 w-48 bg-white text-gray-800 rounded shadow-lg z-50">
                            {/* Add Submenu */}
                            <div
                                className="relative"
                                onMouseEnter={() => setShowAddMenu(true)}
                                onMouseLeave={() => setShowAddMenu(false)}
                            >
                                <button
                                    className="w-full text-left px-4 py-2 hover:bg-gray-100 flex justify-between items-center">
                                    Add
                                    <span>▶</span>
                                </button>
                                {showAddMenu && (
                                    <div
                                        className="absolute left-full top-0 w-48 bg-white text-gray-800 rounded shadow-lg"
                                        style={{marginLeft: '-4px'}}
                                        onMouseEnter={() => setShowAddMenu(true)}
                                        onMouseLeave={() => setShowAddMenu(false)}
                                    >
                                        <button
                                            onClick={() => {
                                                onAddColumnLeft();
                                                setShowEditMenu(false);
                                                setShowAddMenu(false);
                                            }}
                                            className="w-full text-left px-4 py-2 hover:bg-gray-100"
                                        >
                                            Column to Left
                                        </button>
                                        <button
                                            onClick={() => {
                                                onAddColumnRight();
                                                setShowEditMenu(false);
                                                setShowAddMenu(false);
                                            }}
                                            className="w-full text-left px-4 py-2 hover:bg-gray-100"
                                        >
                                            Column to Right
                                        </button>
                                        <button
                                            onClick={() => {
                                                onAddRowTop();
                                                setShowEditMenu(false);
                                                setShowAddMenu(false);
                                            }}
                                            className="w-full text-left px-4 py-2 hover:bg-gray-100"
                                        >
                                            Row to Top
                                        </button>
                                        <button
                                            onClick={() => {
                                                onAddRowBottom();
                                                setShowEditMenu(false);
                                                setShowAddMenu(false);
                                            }}
                                            className="w-full text-left px-4 py-2 hover:bg-gray-100"
                                        >
                                            Row to Bottom
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Remove Submenu */}
                            <div
                                className="relative"
                                onMouseEnter={() => setShowRemoveMenu(true)}
                                onMouseLeave={() => setShowRemoveMenu(false)}
                            >
                                <button
                                    className="w-full text-left px-4 py-2 hover:bg-gray-100 flex justify-between items-center">
                                    Remove
                                    <span>▶</span>
                                </button>
                                {showRemoveMenu && (
                                    <div
                                        className="absolute left-full top-0 w-48 bg-white text-gray-800 rounded shadow-lg"
                                        style={{marginLeft: '-4px'}}
                                        onMouseEnter={() => setShowRemoveMenu(true)}
                                        onMouseLeave={() => setShowRemoveMenu(false)}
                                    >
                                        <button
                                            onClick={() => {
                                                onRemoveColumnLeft();
                                                setShowEditMenu(false);
                                                setShowRemoveMenu(false);
                                            }}
                                            className="w-full text-left px-4 py-2 hover:bg-gray-100"
                                        >
                                            Column from Left
                                        </button>
                                        <button
                                            onClick={() => {
                                                onRemoveColumnRight();
                                                setShowEditMenu(false);
                                                setShowRemoveMenu(false);
                                            }}
                                            className="w-full text-left px-4 py-2 hover:bg-gray-100"
                                        >
                                            Column from Right
                                        </button>
                                        <button
                                            onClick={() => {
                                                onRemoveRowTop();
                                                setShowEditMenu(false);
                                                setShowRemoveMenu(false);
                                            }}
                                            className="w-full text-left px-4 py-2 hover:bg-gray-100"
                                        >
                                            Row from Top
                                        </button>
                                        <button
                                            onClick={() => {
                                                onRemoveRowBottom();
                                                setShowEditMenu(false);
                                                setShowRemoveMenu(false);
                                            }}
                                            className="w-full text-left px-4 py-2 hover:bg-gray-100"
                                        >
                                            Row from Bottom
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <div className="ml-auto text-sm text-gray-300">
                    Tile Grid Canvas
                </div>
            </div>
        </div>
    );
};

export default Header;