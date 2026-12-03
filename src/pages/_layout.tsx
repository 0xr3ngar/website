import '../styles.css';
import { ConsoleEgg } from '../components/ConsoleEgg';
import { Halftone } from '../components/Halftone';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
            <link
                rel="preload"
                href="/fonts/sofia-sans-extra-condensed-latin.woff2"
                as="font"
                type="font/woff2"
                crossOrigin="anonymous"
            />
            <link
                rel="preload"
                href="/fonts/sofia-sans-latin.woff2"
                as="font"
                type="font/woff2"
                crossOrigin="anonymous"
            />
            <link
                rel="preload"
                href="/fonts/newsreader-latin.woff2?v=2"
                as="font"
                type="font/woff2"
                crossOrigin="anonymous"
            />

            {/* Global head elements. Per-page title, description, OG, Twitter, and JSON-LD
                are rendered via the <SEO /> component in individual pages for reliable hoisting. */}
            <meta name="author" content="Bogdan Nikolov" />

            <Halftone />
            <ConsoleEgg />
            <div className="content">{children}</div>
        </>
    );
}

export const getConfig = async () => {
    return {
        render: 'static',
    } as const;
};
