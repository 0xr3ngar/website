// The page transitions. They are drawn by the black hole in the background
// (Halftone.tsx).
//
// Opening a post is falling into the black hole: the hole grows until it
// covers the screen, and the post appears inside. Closing a post is the way
// back out: the hole shrinks back to its place and uncovers the page.
// Between the one-screen pages the text slides across the screen.

interface PageSwallower {
    /**
     * Starts the transition. `opensPost` says whether the next page is a post.
     * The promise finishes when the text is out of sight and the page can change.
     */
    cover: (opensPost: boolean) => Promise<void>;
    /** Shows the new page. `isPost` says whether the new page is a post. */
    uncover: (isPost: boolean) => void;
}

let swallower: PageSwallower | null = null;

// True from the click until the new page is shown. Clicks in between are ignored.
let isChangingPage = false;

/** Called by the background when it is ready to swallow pages, and with null when it goes away. */
export function setPageSwallower(next: PageSwallower | null) {
    swallower = next;
}

/** Plays the transition and changes the page in the middle of it, while the text is out of sight. */
export async function changePageWithSwallow(opensPost: boolean, changePage: () => Promise<void>) {
    const current = swallower;

    // No background (no WebGL, or it has not started yet): change the page right away.
    if (!current) {
        await changePage();
        return;
    }

    if (isChangingPage) return;
    isChangingPage = true;

    await current.cover(opensPost);
    try {
        await changePage();
    } finally {
        current.uncover(opensPost);
        isChangingPage = false;
    }
}
