import type { ReactNode } from 'react';
import { EmptyState } from '../ui';

/** The note an empty semester or an empty Waived area shows. */
export const EmptyHint = ({ layout, children }: { layout: 'columns' | 'rows'; children: ReactNode }) => (
  <EmptyState look={layout === 'rows' ? 'row' : 'quiet'}>{children}</EmptyState>
);
