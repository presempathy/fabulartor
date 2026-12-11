// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// This tree's copies of the licensing kit's audit (scripts/license-audit.sh and
// scripts/license_gaps.py) run on small installed projects, so an edit that stops either from
// failing a dependency it should refuse turns this suite red here, not only in legal-index's CI.
// The whole-audit tests need Trivy (`mise install trivy`) and say when they are skipped.
import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const hasTrivy = spawnSync("trivy", ["--version"], { timeout: 60_000 }).status === 0;

/** A project with a lockfile and one installed package, `foo`, declaring `license` (none if undefined). */
function project(license?: unknown): string {
  const dir = mkdtempSync(join(tmpdir(), "fabulartor-kit-"));
  mkdirSync(join(dir, "node_modules", "foo"), { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "fx", version: "1.0.0", dependencies: { foo: "1.0.0" } }));
  writeFileSync(
    join(dir, "bun.lock"),
    JSON.stringify({ lockfileVersion: 1, workspaces: { "": { name: "fx", dependencies: { foo: "1.0.0" } } }, packages: { foo: ["foo@1.0.0", "", {}, ""] } }),
  );
  const manifest = license === undefined ? { name: "foo", version: "1.0.0" } : { name: "foo", version: "1.0.0", license };
  writeFileSync(join(dir, "node_modules", "foo", "package.json"), JSON.stringify(manifest));
  return dir;
}

/** What a run printed, and why it did not run or was ended (a missing program, the time limit). */
const said = (run: { stdout: string | null; stderr: string | null; error?: Error }) => `${run.stdout ?? ""}${run.stderr ?? ""}${run.error?.message ?? ""}`;

function gaps(dir: string) {
  const run = spawnSync("python3", [join(root, "scripts", "license_gaps.py"), "node", dir, dir], { encoding: "utf8", timeout: 60_000 });
  return { status: run.status, out: said(run) };
}

/** The whole audit, run as a copy at the root of `dir`, the way it runs at this repository's root. */
function audit(dir: string) {
  mkdirSync(join(dir, "scripts"));
  for (const file of ["scripts/license-audit.sh", "scripts/license_gaps.py", ".trivy-license.yaml"]) {
    copyFileSync(join(root, file), join(dir, file));
  }
  // Run from the project's root, as `just license-audit` runs it.
  const run = spawnSync("bash", ["scripts/license-audit.sh"], { cwd: dir, encoding: "utf8", timeout: 120_000 });
  return { status: run.status, out: said(run) };
}

test("license_gaps: an installed package that declares a licence passes", () => {
  const dir = project("MIT");
  try {
    expect(gaps(dir)).toMatchObject({ status: 0 });
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("license_gaps: a package with no licence, UNLICENSED or NONE fails and is named", () => {
  for (const license of [undefined, "UNLICENSED", "NONE", { type: "NOASSERTION" }]) {
    const dir = project(license);
    try {
      const run = gaps(dir);
      expect(run.status).toBe(1);
      expect(run.out).toContain("foo");
    } finally {
      rmSync(dir, { recursive: true });
    }
  }
});

test("license_gaps: a project with nothing installed fails", () => {
  const dir = project("MIT");
  rmSync(join(dir, "node_modules"), { recursive: true });
  mkdirSync(join(dir, "node_modules"));
  try {
    expect(gaps(dir).status).toBe(1);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test.skipIf(!hasTrivy)("the whole audit passes a project whose packages are all permissively licensed", () => {
  const dir = project("MIT");
  try {
    const run = audit(dir);
    expect(run.status, run.out).toBe(0);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test.skipIf(!hasTrivy)("the whole audit fails a forbidden licence and a missing one", () => {
  for (const license of ["GPL-3.0-only", "AGPL-3.0-or-later", undefined]) {
    const dir = project(license);
    try {
      const run = audit(dir);
      expect(run.status, `${String(license)}: ${run.out}`).toBe(1);
    } finally {
      rmSync(dir, { recursive: true });
    }
  }
});

if (!hasTrivy) console.log("license-kit: Trivy is not installed, so the whole-audit tests were skipped");
