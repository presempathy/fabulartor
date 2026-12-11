#!/usr/bin/env bash
# SPDX-License-Identifier: MIT OR Apache-2.0
# Copyright 2026 Andrew Briscoe and the fabulartor contributors
# Installs mise and the tools the way CI does (.gitea/workflows/ci.yml): mise from the Gitea
# package mirror, checked against the same sha256, then every tool from mise.lock
# (MISE_LOCKED=1), each checked against its own sha256 there. mise.lock covers linux-x64 only,
# so the container is x64 (devcontainer.json runs it as linux/amd64, emulated on an arm64
# machine) and this stops on any other architecture, as CI does.
set -euo pipefail
version=2026.9.10
sum=f917e52216924ef0a8b4eca3f7004dfcff3b94665716ac5685fd53006a491eee
if [ "$(uname -m)" != x86_64 ]; then
	echo "unsupported architecture: $(uname -m) (mise.lock covers linux-x64 only)" >&2
	exit 1
fi
mkdir -p "${HOME}/.local/bin"
# Neither the download nor the installs wait on a mirror that has stopped answering. The
# download goes to a name of its own and takes mise's place only once it is whole and checked,
# so one cut short never leaves a broken mise where a working one was.
fresh="$(mktemp "${HOME}/.local/bin/mise.XXXXXX")"
trap 'rm -f "${fresh}"' EXIT
curl -fsSLo "${fresh}" --max-time 300 \
	"https://git.telpher.stream/api/packages/mirrors/generic/jdx-mise/v${version}/mise-v${version}-linux-x64"
echo "${sum}  ${fresh}" | sha256sum --check --strict
chmod 0755 "${fresh}"
mv -f "${fresh}" "${HOME}/.local/bin/mise"
# The same settings as CI's: locked installs only, no GitHub attestation calls (the gate is
# each tool's sha256 in mise.lock), and nothing installed outside the lock.
export MISE_LOCKED=1 MISE_YES=1 MISE_GITHUB_ATTESTATIONS=false MISE_AQUA_GITHUB_ATTESTATIONS=false \
	MISE_LOCKED_VERIFY_PROVENANCE=false MISE_EXEC_AUTO_INSTALL=false MISE_NOT_FOUND_AUTO_INSTALL=false \
	MISE_TASK_RUN_AUTO_INSTALL=false
"${HOME}/.local/bin/mise" trust .mise.toml
# Thirty minutes at most: asked to stop then, and ended half a minute later if it has not.
status=0
timeout -k 30 1800 "${HOME}/.local/bin/mise" install || status=$?
if [ "${status}" -eq 124 ] || [ "${status}" -eq 137 ]; then
	echo "mise install was stopped: it took more than 30 minutes" >&2
fi
exit "${status}"
