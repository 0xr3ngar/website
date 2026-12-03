import { PageLink } from '../components/PageLink';
import { SEO } from '../components/SEO';
import { Statement } from '../components/Statement';
import { GitHubMark } from '../icons/GitHubMark';
import { BASE_URL } from '../lib/seo';

export default async function HomePage() {
    return (
        <>
            <SEO
                title="Bogdan Nikolov"
                description="Personal website and blog of Bogdan Nikolov. Writings on software, security, and the orthodox faith."
                url={BASE_URL}
                ogType="website"
            />

            <main className="screen">
                <div className="plate" data-haze="home">
                    <Statement />
                    <nav className="plate-links" aria-label="Site">
                        <a
                            href="https://github.com/0xr3ngar"
                            className="plate-icon"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="GitHub"
                        >
                            <GitHubMark />
                        </a>
                        <PageLink to="/blog" className="plate-link">
                            blog <span className="arrow">→</span>
                        </PageLink>
                    </nav>
                </div>
            </main>
        </>
    );
}

export const getConfig = async () => {
    return {
        render: 'static',
    } as const;
};
