import type {PrismTheme} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

// The colours of the code blocks. `background` must equal `--al-code-bg` in
// src/css/custom.css, where the rest of the palette lives.
const prismTheme = (c: {
  background: string;
  text: string;
  comment: string;
  punctuation: string;
  keyword: string;
  string: string;
  name: string;
  value: string;
  deleted: string;
}): PrismTheme => ({
  plain: {color: c.text, backgroundColor: c.background},
  styles: [
    {types: ['comment', 'prolog', 'doctype', 'cdata'], style: {color: c.comment, fontStyle: 'italic'}},
    {types: ['punctuation', 'operator'], style: {color: c.punctuation}},
    {types: ['keyword', 'tag', 'atrule', 'boolean', 'important'], style: {color: c.keyword}},
    {types: ['string', 'char', 'attr-value', 'regex', 'inserted'], style: {color: c.string}},
    {types: ['function', 'class-name', 'attr-name', 'selector', 'builtin'], style: {color: c.name}},
    {types: ['number', 'constant', 'symbol', 'variable'], style: {color: c.value}},
    {types: ['deleted'], style: {color: c.deleted}},
  ],
});

const config: Config = {
  title: 'Alliage Framework',
  tagline: 'A minimalist, modular and unopinionated Node.js framework. It does nothing by default, and anything you want.',
  favicon: 'img/favicon.svg',

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: true, // Improve compatibility with the upcoming Docusaurus v4
  },

  // Set the production url of your site here
  url: 'https://alliage-framework.github.io',
  // Set the /<baseUrl>/ pathname under which your site is served
  // For GitHub pages deployment, it is often '/<projectName>/'
  baseUrl: '/',

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  organizationName: 'alliage-framework', // Usually your GitHub org/user name.
  projectName: 'alliage-framework.github.io', // Usually your repo name.

  // A link to a page, a file or a heading that does not exist fails the build
  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',
  markdown: {
    hooks: {
      onBrokenMarkdownLinks: 'throw',
    },
  },

  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  // Inter (text), Space Grotesk (headings) and JetBrains Mono (code, whose
  // box-drawing characters keep the text diagrams aligned).
  headTags: [
    {tagName: 'link', attributes: {rel: 'preconnect', href: 'https://fonts.googleapis.com'}},
    {tagName: 'link', attributes: {rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: 'anonymous'}},
  ],
  stylesheets: [
    {
      href: 'https://fonts.googleapis.com/css2?family=Inter:ital,wght@0,400;0,500;0,600;1,400&family=JetBrains+Mono:wght@400;500&family=Space+Grotesk:wght@500;600;700&display=swap',
      type: 'text/css',
    },
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          // Please change this to your repo.
          // Remove this to remove the "edit this page" links.
          editUrl:
            'https://github.com/alliage-framework/framework/tree/beta/website/',
        },
        blog: {
          showReadingTime: true,
          feedOptions: {
            type: ['rss', 'atom'],
            xslt: true,
          },
          // Please change this to your repo.
          // Remove this to remove the "edit this page" links.
          editUrl:
            'https://github.com/alliage-framework/framework/tree/beta/website/',
          // Useful options to enforce blogging best practices
          onInlineTags: 'warn',
          onInlineAuthors: 'warn',
          onUntruncatedBlogPosts: 'warn',
        },
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    // Replace with your project's social card
    // image: 'img/alliage-social-card.jpg',
    colorMode: {
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'Alliage',
      logo: {
        alt: 'Alliage Framework Logo',
        src: 'img/favicon.svg',
        srcDark: 'img/favicon-dark.svg',
      },
      items: [
        // Plain links with their own "active" pattern: the three sections
        // share one sidebar, so doc-type items would all be active at once.
        {
          to: '/docs/intro',
          activeBaseRegex: '^/docs/(intro|getting-started)',
          position: 'left',
          label: 'Getting started',
        },
        {
          to: '/docs/concepts/philosophy',
          activeBaseRegex: '^/docs/concepts',
          position: 'left',
          label: 'Concepts',
        },
        {
          to: '/docs/tutorial/overview',
          activeBaseRegex: '^/docs/tutorial',
          position: 'left',
          label: 'Tutorials',
        },
        {
          type: 'html',
          position: 'right',
          value: '<span class="navbar-beta" title="The packages are published as betas">beta</span>',
        },
        {
          // An icon in the navbar, a labelled link in the mobile menu
          // (`.navbar-github` in src/css/custom.css).
          href: 'https://github.com/alliage-framework/framework',
          label: 'GitHub',
          position: 'right',
          className: 'navbar-github',
        },
      ],
    },
    footer: {
      links: [
        {
          title: 'Alliage',
          items: [
            {
              html: '<span class="footer-tagline">A minimalist, modular and unopinionated Node.js framework.</span>',
            },
          ],
        },
        {
          title: 'Documentation',
          items: [
            {
              label: 'Getting started',
              to: '/docs/intro',
            },
            {
              label: 'Concepts',
              to: '/docs/concepts/philosophy',
            },
            {
              label: 'Tutorials',
              to: '/docs/tutorial/overview',
            },
            {
              label: 'Glossary',
              to: '/docs/concepts/big-picture#glossary',
            },
          ],
        },
        {
          title: 'Community',
          items: [
            {
              label: 'GitHub Discussions',
              href: 'https://github.com/alliage-framework/framework/discussions',
            },
            {
              label: 'GitHub Issues',
              href: 'https://github.com/alliage-framework/framework/issues',
            },
          ],
        },
        {
          title: 'More',
          items: [
            // {
            //   label: 'Blog',
            //   to: '/blog',
            // },
            {
              label: 'GitHub',
              href: 'https://github.com/alliage-framework/framework',
            },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Alliage Framework.`,
    },
    prism: {
      theme: prismTheme({
        background: '#f8f8f9',
        text: '#16181c',
        comment: '#6b717b',
        punctuation: '#50555e',
        keyword: '#8a5a2b',
        string: '#2f6f4f',
        name: '#2b5c9e',
        value: '#6f4a9e',
        deleted: '#a8322a',
      }),
      darkTheme: prismTheme({
        background: '#131518',
        text: '#eceded',
        comment: '#8d939d',
        punctuation: '#a9aeb7',
        keyword: '#dba978',
        string: '#9ccfa3',
        name: '#8fb8ea',
        value: '#c4a7e7',
        deleted: '#f0a39c',
      }),
      additionalLanguages: ['bash', 'yaml', 'typescript'],
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
