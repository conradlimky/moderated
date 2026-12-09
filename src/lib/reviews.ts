import { useEffect, useState } from 'react';
import { isSectionCode } from './variants';

/** A scale out of 5 and why. */
export interface Scale { score: number; note?: string }
/** Where a summary came from: shown as a link under it. */
export interface ReviewSource { label: string; url: string }

/** Students' reviews of one module, summarised from its newest reviews (shared/data/reviews.json). */
export interface ModuleReview {
  about?: string;
  assessment?: string;
  workload?: Scale;
  difficulty?: Scale;
  /** the usual letter grade; none for a CS/CU module */
  grade?: string | null;
  tips?: string;
  /** the newest term reviewed, "AY2025/26 Sem 2" */
  latest?: string;
  reviews?: number;
  sources: ReviewSource[];
}

type Reviews = Record<string, ModuleReview>;
/** A module's reviews; a section (ACC1701A) has its module's (ACC1701). */
export const reviewIn = (all: Reviews, code: string): ModuleReview | null => {
  const c = code.toUpperCase();
  return all[c] ?? (isSectionCode(c) ? all[c.replace(/[A-Z]+$/, '')] ?? null : null);
};
let loaded: Promise<Reviews> | null = null;
/** The reviews file is large, so it loads the first time a module's details open. */
export const loadReviews = (): Promise<Reviews> =>
  (loaded ??= import('@shared/data/reviews.json').then((m) => (m.default ?? m) as unknown as Reviews));

/** A module's review summary; undefined while loading, null when it has none. */
export const useReview = (code: string): ModuleReview | null | undefined => {
  const [review, setReview] = useState<ModuleReview | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setReview(undefined);
    loadReviews().then((all) => { if (live) setReview(reviewIn(all, code)); }, () => { if (live) setReview(null); });
    return () => { live = false; };
  }, [code]);
  return review;
};
