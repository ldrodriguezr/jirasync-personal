import React from 'react';
import { Link } from 'react-router-dom';
import { FolderOpen } from 'lucide-react';

export default function NoProject() {
  return (
    <div className="flex flex-col items-center justify-center py-24 px-6 text-center">
      <FolderOpen size={44} className="text-gray-300 dark:text-gray-700 mb-3" />
      <p className="text-sm text-gray-600 dark:text-gray-300 mb-2">Todavía no hay ningún proyecto.</p>
      <Link to="/proyectos" className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline">Crear un proyecto</Link>
    </div>
  );
}
