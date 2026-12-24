import type {ReactNode} from 'react';
import Heading from '@theme/Heading';
import pageStyles from '@site/src/pages/index.module.css';
import styles from './styles.module.css';

type FeatureItem = {
  title: string;
  // A small, real piece of an Alliage application shown above the text.
  specimen: ReactNode;
  description: ReactNode;
};

const FeatureList: FeatureItem[] = [
  {
    title: 'A kernel that does nothing',
    specimen: (
      <div className={styles.modules}>
        <span>@alliage/di</span>
        <span>@alliage/lifecycle</span>
        <span>@alliage/config-loader</span>
        <span>@alliage/process-manager</span>
        <span className={styles.yours}>your-module</span>
      </div>
    ),
    description: (
      <>
        The framework loads modules and tells them what is happening. Dependency
        injection, configuration, the web server: every feature is a module you
        choose, and could replace. Nothing is hidden, nothing is imposed.
      </>
    ),
  },
  {
    title: 'Testable without effort',
    specimen: (
      <pre>
        <span><b>const</b> mainProcess = <b>new</b> <i>MainProcess</i>();</span>
        <span>{'\u00a0'}</span>
        <span><i>expect</i>(mainProcess.<i>getName</i>()).<i>toBe</i>(<em>"main"</em>);</span>
      </pre>
    ),
    description: (
      <>
        Your classes declare what they need and receive it, so a unit test is a
        simple <code>new</code>. For everything else, the sandbox runs your real
        application in isolation and lets you assert on what a user would see.
      </>
    ),
  },
  {
    title: 'Extended through events',
    specimen: (
      <pre>
        <span>kernel: run</span>
        <span>{'  ├─ RUN_EVENTS.PRE_RUN   '}<b>← step in here</b></span>
        <span>{'  └─ RUN_EVENTS.RUN       '}<small>your process</small></span>
      </pre>
    ),
    description: (
      <>
        Modules announce what they are about to do and let you step in. You add
        logging, validation or a whole REST layer by listening, never by patching
        or subclassing. Your own services can offer the same extension points.
      </>
    ),
  },
];

function Feature({title, specimen, description}: FeatureItem) {
  return (
    <article className={styles.card}>
      <div className={styles.specimen}>{specimen}</div>
      <div className={styles.body}>
        <Heading as="h3">{title}</Heading>
        <p>{description}</p>
      </div>
    </article>
  );
}

export default function HomepageFeatures(): ReactNode {
  return (
    <section className={pageStyles.section}>
      <div className={pageStyles.sectionHead}>
        <span className={pageStyles.eyebrow}>Why Alliage</span>
        <Heading as="h2">Nothing hidden, nothing imposed.</Heading>
      </div>
      <div className={styles.features}>
        {FeatureList.map((props) => (
          <Feature key={props.title} {...props} />
        ))}
      </div>
    </section>
  );
}
