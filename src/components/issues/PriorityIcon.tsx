import React from 'react';
import { ChevronDown, ChevronsDown, ChevronsUp, ChevronUp, Minus } from 'lucide-react';
import { PRIORITIES, PRIORITY_LABEL, type Priority } from '../../types';

const ICONS = { highest: ChevronsUp, high: ChevronUp, medium: Minus, low: ChevronDown, lowest: ChevronsDown };

export default function PriorityIcon({ priority, size = 14 }: { priority: Priority; size?: number }) {
  const Icon = ICONS[priority] ?? Minus;
  const color = PRIORITIES.find((p) => p.value === priority)?.color ?? 'text-gray-400';
  return (
    <span className={color} title={`Prioridad: ${PRIORITY_LABEL[priority] ?? priority}`}>
      <Icon size={size} aria-hidden="true" />
    </span>
  );
}
