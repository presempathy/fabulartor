# SPDX-License-Identifier: MIT OR Apache-2.0
# Copyright 2026 Andrew Briscoe and the fabulartor contributors

set shell := ["bash", "-eu", "-o", "pipefail", "-c"]

default:
	@just --list

toolchain-check:
	@mise exec -- bun --version
	@mise exec -- jj --version
	@mise exec -- just --version
	@mise exec -- lefthook version
	@mise exec -- trivy --version | sed -n '1p'
	@mise exec -- gitleaks version
	@mise exec -- ast-grep --version

# Install the locked dependencies.
install:
	@mise exec -- bun install --frozen-lockfile

typecheck: install
	@mise exec -- bun run typecheck

# The frame-rate watch, the shift limit, the site's settings and their uses, the art build and this tree's
# licence-kit scripts. The whole-build test needs ImageMagick 7 and the whole-audit tests need
# Trivy; each says when it is skipped, as do those that need zip or unzip.
test: install
	@mise exec -- bun test

build: install
	@mise exec -- bun run build

# The dev server, at http://127.0.0.1:3329/
dev: install
	@mise exec -- bun run dev

# Build the site's art from a folder of pictures (needs ImageMagick 7):
#   just art DIR [--force] [--credit TEXT] [--credit-url URL]
[positional-arguments]
art *args: install
	@mise exec -- bun scripts/art.mjs "$@"

# One artist's finished site from a folder of their pictures, as a page that opens by
# double-clicking, a folder to put online, and a .zip of both to send them
# (needs ImageMagick 7 and zip). PACKET is such a folder with the artist's answers in an artist.json,
# or a .zip of one (needs unzip):
#   just site PACKET
#   just site DIR --name "Artist" [--link URL] [--tagline TEXT] [--description TEXT] [--word WORD] [--key KEY] [--out DIR]
[positional-arguments]
site *args: install
	@mise exec -- bun scripts/site.mjs "$@"

# The form an artist fills in, as one page that opens by double-clicking: dist-form/index.html.
form: install
	@mise exec -- bun scripts/form.mjs

gitleaks-check:
	@mise exec -- gitleaks dir --config .gitleaks.toml --no-banner --no-color --redact --exit-code 1 .

ast-grep-check:
	@mise exec -- ast-grep test --skip-snapshot-tests
	@mise exec -- ast-grep scan --error --report-style short .

# Every installed dependency's licence against the policy (the licensing kit's audit).
license-audit: install
	@mise exec -- bash scripts/license-audit.sh

security-check: gitleaks-check ast-grep-check license-audit
	@mise exec -- trivy fs --config trivy.yaml .

check: typecheck test build
