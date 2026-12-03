import { PageLink } from '../components/PageLink';
import { SEO } from '../components/SEO';

export default function NotFoundPage() {
    return (
        <>
            <SEO
                title="Page not found"
                description="The page you were looking for does not exist."
                url="/404"
                noIndex={true}
            />
            <main className="screen">
                <div className="plate" data-haze="home">
                    <h1 className="name name-404">404</h1>
                    <p className="tagline">
                        The path you followed does not lead here. Perhaps it never existed, or it has already passed on.
                    </p>
                    <nav className="plate-links" aria-label="Site">
                        <PageLink to="/" className="plate-link">
                            home <span className="arrow">→</span>
                        </PageLink>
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
