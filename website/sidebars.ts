import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

/**
 * One sidebar, read from top to bottom: it is the learning path. The
 * previous/next links at the bottom of each page follow this order, so a page
 * must only rely on what comes before it.
 */
const sidebars: SidebarsConfig = {
  tutorialSidebar: [
    {
      type: 'category',
      label: 'Start here',
      collapsible: false,
      items: ['intro', 'getting-started/first-application'],
    },
    {
      type: 'category',
      label: 'Understand Alliage',
      collapsible: false,
      items: [
        'concepts/philosophy',
        'concepts/modules',
        'concepts/lifecycle',
        'concepts/services',
        'concepts/configuration',
        'concepts/events',
        'concepts/processes',
        'concepts/environments-and-build',
        'concepts/testing',
        'concepts/web',
        'concepts/guards-limits-and-caches',
        'concepts/queues',
        'concepts/logging',
        'concepts/big-picture',
      ],
    },
    {
      type: 'category',
      label: 'Practice: build a CLI application',
      collapsible: true,
      link: {type: 'doc', id: 'tutorial/overview'},
      items: [
        'tutorial/setting-up-foundation',
        'tutorial/meaningful-command-names',
        'tutorial/adding-user-interaction',
        'tutorial/separating-concerns-with-services',
        'tutorial/external-configuration',
        'tutorial/unit-testing',
        'tutorial/integration-testing',
        'tutorial/event-driven-architecture',
        'tutorial/custom-events-for-extensibility',
        'tutorial/writable-events-for-data-transformation',
        'tutorial/conclusion',
      ],
    },
    {
      type: 'category',
      label: 'Practice: build a REST API',
      collapsible: true,
      link: {type: 'doc', id: 'tutorial-rest-api/overview'},
      items: [
        'tutorial-rest-api/setup',
        'tutorial-rest-api/meal-pairing-controller',
        'tutorial-rest-api/meal-service',
        'tutorial-rest-api/cocktail-service',
        'tutorial-rest-api/meal-pairing-service',
        'tutorial-rest-api/integration-tests',
        'tutorial-rest-api/validation',
        'tutorial-rest-api/url-parameters',
        'tutorial-rest-api/post-requests',
        'tutorial-rest-api/production-and-customization',
        'tutorial-rest-api/conclusion',
      ],
    },
    {
      type: 'category',
      label: 'Go further: create a module',
      collapsible: true,
      link: {type: 'doc', id: 'tutorial-module/overview'},
      items: [
        'tutorial-module/setup',
        'tutorial-module/configuration',
        'tutorial-module/mongodb-service',
        'tutorial-module/testing',
        'tutorial-module/distribution',
      ],
    },
  ],
};

export default sidebars;
