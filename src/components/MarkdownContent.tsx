'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { PrismLight as SyntaxHighlighter } from 'react-syntax-highlighter';
import bash from 'react-syntax-highlighter/dist/esm/languages/prism/bash';
import go from 'react-syntax-highlighter/dist/esm/languages/prism/go';
import javascript from 'react-syntax-highlighter/dist/esm/languages/prism/javascript';
import json from 'react-syntax-highlighter/dist/esm/languages/prism/json';
import python from 'react-syntax-highlighter/dist/esm/languages/prism/python';
import qml from 'react-syntax-highlighter/dist/esm/languages/prism/qml';
import typescript from 'react-syntax-highlighter/dist/esm/languages/prism/typescript';
import { slugify } from '../lib/headings';
import { HeadingAnchor } from './HeadingAnchor';

interface MarkdownContentProps {
    content: string;
}

// Only the languages we actually ship — keeps the bundle tiny.
// Anything not listed here renders as a plain, unhighlighted code block.
const LANGUAGES = {
    bash,
    go,
    javascript,
    json,
    python,
    qml,
    typescript,
} as const;

for (const [name, lang] of Object.entries(LANGUAGES)) {
    SyntaxHighlighter.registerLanguage(name, lang);
}

// Code colours come from the site palette: cream, stone and steel.
const customTheme: { [key: string]: React.CSSProperties } = {
    'code[class*="language-"]': {
        color: '#e2d8c7',
        fontSize: '0.9em',
        lineHeight: '1.7',
        textShadow: 'none',
    },
    'pre[class*="language-"]': {
        color: '#e2d8c7',
        fontSize: '0.9em',
        lineHeight: '1.7',
        textShadow: 'none',
        background: 'transparent',
        padding: '0',
        margin: '0',
        overflow: 'auto',
    },
    comment: { color: '#a19d98', fontStyle: 'italic' },
    prolog: { color: '#747883' },
    doctype: { color: '#747883' },
    cdata: { color: '#747883' },
    punctuation: { color: '#747883' },
    namespace: { opacity: 0.7 },
    property: { color: '#e2d8c7' },
    tag: { color: '#e2d8c7' },
    boolean: { color: '#e2d8c7' },
    number: { color: '#e2d8c7' },
    constant: { color: '#e2d8c7' },
    symbol: { color: '#e2d8c7' },
    deleted: { color: '#e2d8c7' },
    selector: { color: '#e2d8c7' },
    'attr-name': { color: '#a19d98' },
    string: { color: '#a19d98' },
    char: { color: '#a19d98' },
    builtin: { color: '#e2d8c7' },
    inserted: { color: '#e2d8c7' },
    operator: { color: '#a19d98' },
    entity: { color: '#e2d8c7', cursor: 'help' },
    url: { color: '#a19d98' },
    '.language-css .token.string': { color: '#a19d98' },
    '.style .token.string': { color: '#a19d98' },
    atrule: { color: '#e2d8c7' },
    'attr-value': { color: '#a19d98' },
    keyword: { color: '#e2d8c7', fontWeight: 'bold' },
    function: { color: '#e2d8c7' },
    'class-name': { color: '#e2d8c7' },
    regex: { color: '#e2d8c7' },
    important: { color: '#e2d8c7', fontWeight: 'bold' },
    variable: { color: '#e2d8c7' },
    bold: { fontWeight: 'bold' },
    italic: { fontStyle: 'italic' },
};

export function MarkdownContent({ content }: MarkdownContentProps) {
    return (
        <div className="markdown-content">
            <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                    h1: ({ children }) => {
                        const id = slugify(String(children));
                        return <h1 id={id}>{children}<HeadingAnchor id={id} /></h1>;
                    },
                    h2: ({ children }) => {
                        const id = slugify(String(children));
                        return <h2 id={id}>{children}<HeadingAnchor id={id} /></h2>;
                    },
                    h3: ({ children }) => {
                        const id = slugify(String(children));
                        return <h3 id={id}>{children}<HeadingAnchor id={id} /></h3>;
                    },
                    pre({ children }) {
                        const first = React.Children.toArray(children)[0];
                        if (!React.isValidElement<{ className?: string; children?: React.ReactNode }>(first)) {
                            return <pre>{children}</pre>;
                        }

                        const match = /language-(\w+)/.exec(first.props.className ?? '');
                        const codeString = String(first.props.children ?? '').replace(/\n$/, '');

                        if (!match || !(match[1] in LANGUAGES)) {
                            return <pre>{children}</pre>;
                        }

                        return (
                            <div className="code-block">
                                <SyntaxHighlighter
                                    style={customTheme}
                                    language={match[1]}
                                    PreTag="div"
                                    customStyle={{
                                        background: 'transparent',
                                        padding: '0',
                                        margin: '0',
                                    }}
                                >
                                    {codeString}
                                </SyntaxHighlighter>
                            </div>
                        );
                    },
                    code({ className, children, ...props }) {
                        return <code className={className} {...props}>{children}</code>;
                    }
                }}
            >
                {content}
            </ReactMarkdown>
        </div>
    );
}
