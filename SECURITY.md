# Security and ethical use policy

This repository holds proof-of-concept scripts for an incomplete prototype pollution guard in `nested-property@4.0.0`, along with a defensive patch sketch in `fix-recommendation.js`.

## Intended audience

These scripts are for maintainers, downstream developers, and security engineers checking whether an application using `nested-property` is affected or reproducing the issue during triage and supply-chain audits.

## Boundaries

Run these scripts only locally or against systems you own and have written authorization to test. Do not run prototype pollution payloads against third-party systems without permission.

## Disclosure notes

The issue was reported to the `nested-property` maintainer, Snyk, MITRE CVE Program, and the `webdav` maintainer (a downstream consumer). This repository went public after standard disclosure windows passed without an upstream fix.

## Follow-up

If you find related edge cases or are coordinating an upstream fix, open an issue on this repository.
