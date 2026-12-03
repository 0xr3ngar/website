'use client';

import type { MouseEvent, ReactNode } from 'react';
import { Link, useRouter } from 'waku';
import { changePageWithSwallow } from '../lib/swallow';

type Path = Parameters<ReturnType<typeof useRouter>['push']>[0];

interface PageLinkProps {
    to: Path;
    className?: string;
    /** Set on links that open a post. The black hole swallows the screen first. */
    opensPost?: boolean;
    children: ReactNode;
}

/** A link to another page of the site. The black hole in the background plays the transition. */
export function PageLink({ to, className, opensPost = false, children }: PageLinkProps) {
    const router = useRouter();

    const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
        // Leave "open in a new tab" clicks to the browser.
        const opensElsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
        if (opensElsewhere) return;

        // Stops the link from changing the page by itself.
        event.preventDefault();

        // Start loading the next page now, so it is ready when the screen is covered.
        router.prefetch(to);
        changePageWithSwallow(opensPost, () => router.push(to)).catch(() => {
            // The page could not be fetched, offline for example. Let the
            // browser load it the normal way and show its own error.
            window.location.assign(to);
        });
    };

    return (
        <Link to={to} className={className} onClick={onClick}>
            {children}
        </Link>
    );
}
