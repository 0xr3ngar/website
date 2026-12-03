import type { PageProps } from 'waku/router';
import { PageLink } from '../../components/PageLink';
import { PageNav } from '../../components/PageNav';
import { MarkdownContent } from '../../components/MarkdownContent';
import { TableOfContents } from '../../components/TableOfContents';
import { ScrollProgress } from '../../components/ScrollProgress';
import { getPostBySlug, getAllSlugs } from '../../lib/posts';
import { extractHeadings } from '../../lib/headings';
import { SEO } from '../../components/SEO';

export default async function BlogPostPage({ slug }: PageProps<'/blog/[slug]'>) {
    const post = getPostBySlug(slug);

    if (!post) {
        return (
            <>
                <SEO
                    title="Post not found"
                    description="The requested post could not be found."
                    url="/blog"
                    noIndex={true}
                />

                <PageNav>
                    <PageLink to="/" className="masthead-link"><span className="arrow">←</span> home</PageLink>
                    <PageLink to="/blog" className="masthead-link"><span className="arrow">←</span> blog</PageLink>
                </PageNav>
                <main className="page">
                    <h1 className="page-title">Post not found</h1>
                </main>
            </>
        );
    }

    const headings = extractHeadings(post.content);
    const postDateISO = new Date(post.date).toISOString();

    return (
        <>
            <SEO
                title={post.title}
                description={post.excerpt}
                url={`/blog/${slug}`}
                ogType="article"
                publishedTime={postDateISO}
                tags={post.tags}
            />

            <PageNav>
                <PageLink to="/" className="masthead-link"><span className="arrow">←</span> home</PageLink>
                <PageLink to="/blog" className="masthead-link"><span className="arrow">←</span> blog</PageLink>
            </PageNav>
            <ScrollProgress />
            <TableOfContents headings={headings} />
            <main className="page">
                <header className="post-header">
                    <h1 className="page-title">{post.title}</h1>
                    <div className="post-meta">
                        <span>{post.date}</span>
                        <span>·</span>
                        <span>{post.readTime}</span>
                    </div>
                </header>

                <MarkdownContent content={post.content} />

                <nav className="post-end" aria-label="More">
                    <PageLink to="/blog" className="post-end-link"><span className="arrow">←</span> all writings</PageLink>
                </nav>
            </main>
        </>
    );
}

export const getConfig = async () => {
    const staticPaths = getAllSlugs();

    return {
        render: 'static',
        staticPaths,
    } as const;
};
