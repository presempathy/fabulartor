#!/usr/bin/env bash
# SPDX-License-Identifier: MIT OR Apache-2.0
# Copyright 2026 Andrew Briscoe and the fabulartor contributors
# Installs the mise CI uses, from the Gitea package mirror, checked against the same sha256 as
# .gitea/workflows/ci.yml (plus the arm64 build, for a container on an arm64 machine), rather
# than piping an unpinned installer into a shell. mise.lock pins the tools for linux-x64; on
# arm64, `mise install` resolves the versions in .mise.toml without a lock entry.
set -euo pipefail
version=2026.9.10
case "$(uname -m)" in
x86_64) arch=linux-x64 sum=f917e52216924ef0a8b4eca3f7004dfcff3b94665716ac5685fd53006a491eee ;;
aarch64 | arm64) arch=linux-arm64 sum=1b46a14314c18f9bbce4bf6f88cc1fb3b31be8dd2b23327a851555f4e144fc61 ;;
*)
	echo "unsupported architecture: $(uname -m)" >&2
	exit 1
	;;
esac
mkdir -p "${HOME}/.local/bin"
curl -fsSLo "${HOME}/.local/bin/mise" \
	"https://git.telpher.stream/api/packages/mirrors/generic/jdx-mise/v${version}/mise-v${version}-${arch}"
echo "${sum}  ${HOME}/.local/bin/mise" | sha256sum --check --strict
chmod 0755 "${HOME}/.local/bin/mise"
