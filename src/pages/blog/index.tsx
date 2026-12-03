import { PageLink } from '../../components/PageLink';
import { getAllPosts } from '../../lib/posts';
import { SEO } from '../../components/SEO';

function fmt(date: string) {
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return date;
    return d.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });
}

export default async function BlogPage() {
    const posts = getAllPosts();

    return (
        <>
            <SEO
                title="Blog"
                description="Writings on software, security, and the orthodox faith. Personal essays by Bogdan Nikolov."
                url="/blog"
                ogType="website"
            />

            {/* Same screen as the home page: the black hole stays where it is
                and the list of writings scrolls inside the plate. */}
            <main className="screen">
                <div className="plate plate-list" data-haze="home">
                    <header className="list-header">
                        <h1 className="list-title">Writings</h1>
                        <PageLink to="/" className="plate-link list-back">
                            <span className="arrow">←</span> home
                        </PageLink>
                    </header>

                    <ol className="entries">
                        {posts.map((post, i) => (
                            <li key={post.slug} className="entries-item" style={{ animationDelay: `${150 + i * 90}ms` }}>
                                <PageLink to={`/blog/${post.slug}`} className="entry" opensPost>
                                    <span className="entry-date">{fmt(post.date)}</span>
                                    <h2 className="entry-title">
                                        {post.title} <span className="arrow">→</span>
                                    </h2>
                                    <p className="entry-excerpt">{post.excerpt}</p>
                                </PageLink>
                            </li>
                        ))}
                    </ol>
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
