---
sidebar_position: 1
title: Introduction
---

# Introduction

Alliage is a **minimalist**, **modular** and **unopinionated** Node.js framework.

Those three words are easy to write on a home page. This documentation is here to show what they mean in practice, one idea at a time, until you can look at any Alliage application and know exactly what is going on inside it.

## Alliage in one minute

Most frameworks come with a set of features and let you configure them. Alliage starts from the other end:

- **The framework itself does almost nothing.** It reads a list of modules, loads them in the right order and tells them what is happening: *we are installing*, *we are building*, *we are running*.
- **Every feature is a module.** Dependency injection, configuration files, command-line processes, the web server, the REST layer: each one is a package you choose to add, and could replace.
- **An application is a list of modules, plus your code and your configuration.** Nothing else is hidden anywhere.

*Alliage* is the French word for *alloy*: a material that gets its properties from what you blend into it.

```text
┌──────────────────────────────────────────────────┐
│  YOUR APPLICATION                                │
│  src/      your services, processes, routes      │
│  config/   one YAML file per module              │
├──────────────────────────────────────────────────┤
│  THE MODULES YOU PICKED                          │
│  di · lifecycle · config-loader · process-       │
│  manager · webserver · rest-api · yours …        │
├──────────────────────────────────────────────────┤
│  THE FRAMEWORK                                   │
│  a kernel: loads the modules, sends them events  │
└──────────────────────────────────────────────────┘
```

You will rarely think about the bottom layer. But knowing that it is this thin explains everything above it, which is why the documentation starts there.

## How to read this documentation

The pages are meant to be read in order. Each one relies only on the ones before it, and the **Next** button at the bottom of every page follows the path.

| Stage | What you do | Time |
|---|---|---|
| **1. Start here** | Create an application and run it, to have something real in front of you. | 10 minutes |
| **2. Understand Alliage** | Read the concepts, from the philosophy to the web layer. Each page explains one idea, shows it in the application you created, and tells you what to remember. | About an hour |
| **3. Practice** | Build a complete command-line application, then a REST API, step by step. | A few hours |
| **4. Go further** | Write your own module, and extend the framework like its authors do. | An hour |

In a hurry? Here are the shortcuts:

| You want to… | Go to |
|---|---|
| See some code running right now | [Your first application](./getting-started/first-application.md) |
| Understand the design before writing anything | [The philosophy](./concepts/philosophy.md) |
| Learn by building a command-line tool | [Tutorial: build a CLI application](./tutorial/overview.md) |
| Learn by building a web API | [Tutorial: build a REST API](./tutorial-rest-api/overview.md) |
| Package a feature for other applications | [Tutorial: create a module](./tutorial-module/overview.md) |
| Look up a word | [The glossary](./concepts/big-picture.md#glossary) |

## What you need

- **Node.js 22** or higher, and `git` (the application generator uses it)
- Basic knowledge of **TypeScript** and of classes
- A terminal

No prior experience with dependency injection or event-driven design is needed: both are explained from scratch.

## Where the reference lives

This website is the *narrative*: it explains why things are the way they are and how they fit together. The exhaustive list of options, events and services of each module is in the `README` of its package, in the [repository](https://github.com/alliage-framework/framework/tree/beta/packages). The concept pages link to the relevant ones.

Ready? Let's create an application.
