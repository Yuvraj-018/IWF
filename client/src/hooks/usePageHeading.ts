import { useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useSiteSettings } from "@/hooks/useSiteSettings";

/** A page's top banner text as edited in the CMS (Website Pages › page › Page heading). */
export interface PageHeadingText {
  badge?: string;
  title?: string;
  description?: string;
}

const normalise = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);

/**
 * Returns the banner text for the current page: what the CMS saved under "page_headings" for this
 * address, else the text built into the page. Empty CMS fields keep the built-in text.
 */
export function usePageHeading<T extends string | ReactNode>(defaults: {
  badge?: string;
  title: T;
  description?: T;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { settings } = useSiteSettings();
  const saved: PageHeadingText | undefined = settings.page_headings?.[normalise(pathname)];
  return {
    badge: saved?.badge?.trim() || defaults.badge,
    title: (saved?.title?.trim() || defaults.title) as T | string,
    description: (saved?.description?.trim() || defaults.description) as T | string | undefined,
  };
}
