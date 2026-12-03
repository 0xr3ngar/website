import type { ReactNode } from 'react';

interface PageNavProps {
    children: ReactNode;
}

/** The cream bar at the top of the blog pages. The halftone background is solid behind it. */
export function PageNav({ children }: PageNavProps) {
    return (
        <nav className="masthead" data-haze="strip">
            {children}
        </nav>
    );
}
