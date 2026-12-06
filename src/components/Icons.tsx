import { Icon } from '../ui/Icon';

// the planner's names for icons in the one icon set (src/ui/Icon.tsx)
export const PlusIcon = ({ className = 'h-3.5 w-3.5' }: { className?: string }) => <Icon name="plus" className={className} />;
export const EditIcon = ({ className = 'h-3.5 w-3.5' }: { className?: string }) => <Icon name="edit" className={className} />;
export const XIcon = ({ className = 'h-3.5 w-3.5' }: { className?: string }) => <Icon name="x" className={className} />;
