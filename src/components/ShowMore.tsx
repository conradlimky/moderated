/** Explore's lists show a page of cards at a time: `usePage` counts how many show (a new search or
 * filter starts again from one page), `ShowMore` adds the next page while there are more. */
import { useEffect, useState } from 'react';
import { Button } from '../ui';

export const EXPLORE_PAGE = 60;

/** How many cards show; back to one page whenever `reset` (the search and filters) changes. */
export const usePage = (reset: string) => {
  const [count, setCount] = useState(EXPLORE_PAGE);
  useEffect(() => setCount(EXPLORE_PAGE), [reset]);
  return [count, () => setCount((c) => c + EXPLORE_PAGE)] as const;
};

export const ShowMore = ({ shown, total, what, onMore }: { shown: number; total: number; what: string; onMore: () => void }) =>
  total > shown ? (
    <div className="explore-more">
      <Button look="line" icon="plus" onClick={onMore}>Show more {what}</Button>
    </div>
  ) : null;
