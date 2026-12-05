# Security policy

## Reporting a vulnerability

Do not open a public issue for a security problem. Report it privately to security@fairaccessshield.com.
Say which version is affected, how to reproduce the problem, and what impact you see; a proof
of concept helps. No encryption key is published; ask for one by email first if the report
needs it.

## What to expect

- An acknowledgement as soon as a maintainer reads the report, and a first assessment of
  severity and scope after it is reproduced.
- Coordinated disclosure: we ask that details stay private until a fix is released or 90 days
  have passed since the report, whichever comes first, and we credit the reporter in the
  release notes unless they prefer otherwise.
- Fixes go into a new release of the latest version; older versions are not patched unless a
  release note says so.

## Scope

The code in this repository and the release artefacts built from it. Vulnerabilities in a
dependency are reported upstream; tell us as well so the dependency can be updated or
replaced. Hosted services run by Andrew Briscoe have their own contact if one is published.

## Security boundaries

- Pictures a visitor adds are made into art in their own browser and kept in that browser's
  IndexedDB; the page sends them nowhere. A change that would send them anywhere must say so
  in the page before the visitor adds them, and in this file.
- The art index (`public/art/index.json`), the pictures, and what IndexedDB holds are
  untrusted input, read only as data (JSON and pictures). `sgconfig.yml`'s rules refuse direct
  `eval` and `new Function` in the TypeScript and TSX as a backstop; it does not prove that no other
  path could run code, so a change that hands any of that input to a script sink is refused in
  review. The credit's link is used only when it is an `http:` or `https:` address.
- No secrets in Vite variables, the bundle, built art, or the repository: everything the page
  is built from is visible to whoever loads it.
- Third-party packages are supply-chain inputs: keep lockfile changes reviewable and run
  `just security-check` (pinned Gitleaks, tested ast-grep rules, the licence audit, Trivy) before merging.
