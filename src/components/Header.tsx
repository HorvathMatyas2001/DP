import React from "react";

interface HeaderProps {
    onNewFile: () => void;
}

const Header: React.FC<HeaderProps> = ({ onNewFile }) => {
    return (
        <header className="bg-gray-800 text-white flex items-center px-4 h-12">
            <nav className="flex space-x-4">
                <div className="relative group">
                    <button className="hover:bg-gray-700 px-3 py-1 rounded">File</button>
                    <div className="absolute hidden group-hover:block bg-white text-black mt-1 rounded shadow-lg">
                        <button
                            className="block px-4 py-2 hover:bg-gray-200 w-full text-left"
                            onClick={onNewFile}
                        >
                            New
                        </button>
                        <button className="block px-4 py-2 hover:bg-gray-200 w-full text-left">
                            Open
                        </button>
                        <button className="block px-4 py-2 hover:bg-gray-200 w-full text-left">
                            Save
                        </button>
                        <button className="block px-4 py-2 hover:bg-gray-200 w-full text-left">
                            Save As
                        </button>
                        <button className="block px-4 py-2 hover:bg-gray-200 w-full text-left">
                            Exit
                        </button>
                    </div>
                </div>

                <div className="relative group">
                    <button className="hover:bg-gray-700 px-3 py-1 rounded">Edit</button>
                    {/* Empty for now */}
                </div>
            </nav>
        </header>
    );
};

export default Header;