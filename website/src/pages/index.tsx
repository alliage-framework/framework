import {useState, type ReactNode} from 'react';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import Heading from '@theme/Heading';
import HomepageFeatures from '@site/src/components/HomepageFeatures';

import styles from './index.module.css';

const createCommand = 'npx @alliage/create-app-cli@beta standard my-app';

function Arrow() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function CopyCommand() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(createCommand);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className={styles.command}>
      <span aria-hidden="true" className={styles.prompt}>$</span>
      <code>{createCommand}</code>
      <button type="button" onClick={copy} aria-label={copied ? 'Copied' : 'Copy the command'}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {copied ? (
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          ) : (
            <>
              <rect x="9" y="9" width="11" height="11" rx="2" />
              <path d="M5 15V6a2 2 0 0 1 2-2h9" />
            </>
          )}
        </svg>
      </button>
    </div>
  );
}

// The code window is coloured by hand: it stays dark in both colour modes,
// which the Prism themes of the documentation do not.
const K = ({children}: {children: ReactNode}) => <span className={styles.keyword}>{children}</span>;
const S = ({children}: {children: ReactNode}) => <span className={styles.string}>{children}</span>;
const N = ({children}: {children: ReactNode}) => <span className={styles.name}>{children}</span>;

// src/processes/main.ts of the `standard` template, as shown in
// docs/getting-started/first-application.md: keep the three in sync.
const mainProcess: ReactNode[] = [
  <><K>import</K> {'{ AbstractProcess }'} <K>from</K> <S>"@alliage/process-manager"</S>;</>,
  <><K>import</K> {'{ Service }'} <K>from</K> <S>"@alliage/service-loader"</S>;</>,
  '\u00a0',
  <>@<N>Service</N>(<S>"main_process"</S>)</>,
  <><K>export default class</K> <N>MainProcess</N> <K>extends</K> <N>AbstractProcess</N> {'{'}</>,
  <>{'  '}<N>getName</N>() {'{'}</>,
  <>{'    '}<K>return</K> <S>"main"</S>;</>,
  '  }',
  '\u00a0',
  <>{'  '}<K>async</K> <N>execute</N>() {'{'}</>,
  <>{'    '}process.stdout.<N>write</N>(<S>{'"Hello, Alliage!\\n"'}</S>);</>,
  <>{'    '}<K>return true</K>;</>,
  '  }',
  '}',
];

const terminal: ReactNode[] = [
  <><K>$</K> {createCommand}</>,
  <><K>$</K> cd my-app</>,
  <><K>$</K> yarn alliage:run:dev main</>,
  <><S>Hello, Alliage!</S><span aria-hidden="true" className={styles.caret} /></>,
];

function Lines({lines}: {lines: ReactNode[]}) {
  return (
    <pre>
      <code>
        {lines.map((line, index) => (
          <span key={index} className={styles.line}>{line}</span>
        ))}
      </code>
    </pre>
  );
}

function CodeWindow() {
  return (
    <div className={styles.window}>
      <div className={styles.windowBar}>
        <span aria-hidden="true" className={styles.dots}><i /><i /><i /></span>
        <span className={styles.tab}>main.ts</span>
        <span className={styles.path}>src/processes</span>
      </div>
      <Lines lines={mainProcess} />
      <div className={styles.terminal}>
        <div className={styles.terminalLabel}>Terminal</div>
        <Lines lines={terminal} />
      </div>
    </div>
  );
}

function Hero() {
  return (
    <header className={styles.hero}>
      <div aria-hidden="true" className={styles.heroGrid} />
      <div className={styles.heroInner}>
        <div className={styles.heroText}>
          <span className={styles.pill}><i aria-hidden="true" />Node.js framework, in beta on npm</span>
          <Heading as="h1" className={styles.title}>
            It does nothing by default. <span>And anything you want.</span>
          </Heading>
          <p className={styles.lead}>
            Alliage is a minimalist, modular and unopinionated Node.js framework. Its kernel loads
            modules and tells them what is happening. Every feature is a module you choose.
          </p>
          <div className={styles.buttons}>
            <Link className={styles.primary} to="/docs/intro">Get started<Arrow /></Link>
            <Link className={styles.secondary} to="/docs/concepts/philosophy">Understand the philosophy</Link>
          </div>
          <CopyCommand />
        </div>
        <CodeWindow />
      </div>
    </header>
  );
}

const steps = [
  {
    number: '01',
    title: 'Start here',
    text: 'Create an application and run it. Ten minutes, and you have something real to look at.',
    to: '/docs/getting-started/first-application',
    cta: 'Your first application',
  },
  {
    number: '02',
    title: 'Understand',
    text: 'The kernel, modules, services, configuration, events: one idea per page, each building on the previous one.',
    to: '/docs/concepts/philosophy',
    cta: 'Read the concepts',
  },
  {
    number: '03',
    title: 'Practice',
    text: 'Build a command-line tool, then a REST API, then your own module, step by step.',
    to: '/docs/tutorial/overview',
    cta: 'Follow the tutorials',
  },
];

function LearningPath() {
  return (
    <section className={styles.learningPath}>
      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.eyebrow}>The learning path</span>
          <Heading as="h2">A documentation to read in order</Heading>
          <p>Three stages. Each page only relies on the ones before it.</p>
        </div>
        <ol className={styles.steps}>
          {steps.map((step) => (
            <li key={step.number}>
              <div aria-hidden="true" className={styles.stepNumber}><span>{step.number}</span></div>
              <Heading as="h3">{step.title}</Heading>
              <p>{step.text}</p>
              <Link to={step.to}>{step.cta}<Arrow /></Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section className={styles.section}>
      <div className={styles.closing}>
        <div>
          <Heading as="h2">Ten minutes to a running application.</Heading>
          <p><span aria-hidden="true">$</span> {createCommand}</p>
        </div>
        <Link to="/docs/intro">Get started<Arrow /></Link>
      </div>
    </section>
  );
}

export default function Home(): ReactNode {
  const {siteConfig} = useDocusaurusContext();
  return (
    <Layout
      title={`${siteConfig.title}`}
      description={siteConfig.tagline}>
      <Hero />
      <main>
        <HomepageFeatures />
        <LearningPath />
        <Closing />
      </main>
    </Layout>
  );
}
