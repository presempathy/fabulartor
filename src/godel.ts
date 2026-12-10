// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// The visitor's number. Every tap, key, scroll and shout is a symbol (1..9); the sequence of
// symbols is folded into one integer the way Godel numbered formulas: the k-th prime raised to
// the k-th symbol, all multiplied together. The number seeds what the site shows next, so the
// picture on screen is a statement about everything the visitor has done here, which the site
// can display but not check. It is kept between visits and never sent anywhere.
import { SITE } from "./site";
import { hash } from "./state";

const MAX_SYMBOLS = 512; // after this many the system starts a new epoch
const KEY = `${SITE.key}.godel`;

function primes(count: number): number[] {
  const out: number[] = [];
  for (let n = 2; out.length < count; n++) {
    if (out.every((p) => p * p > n || n % p !== 0)) out.push(n);
  }
  return out;
}

const PRIMES = primes(MAX_SYMBOLS);

class Godel {
  codes: number[] = [];
  n = 1n;
  epoch = 0;
  visits = 0;
  private text = "";
  private textAt = -1;

  /**
   * Start from the number kept in this browser, or from a link's (link()), which carries its
   * epoch with it. Anything kept that is not a number this page wrote is ignored.
   */
  load(): void {
    this.codes = [];
    this.n = 1n;
    this.epoch = 0;
    this.visits = 1;
    const count = (v: unknown) => (Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : 0);
    let saved: { codes?: unknown; epoch?: unknown; visits?: unknown } = {};
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (parsed && typeof parsed === "object") saved = parsed;
    } catch {
      // No storage here (private mode), or nothing this page wrote: the number starts afresh.
    }
    const link = /^#g=([1-9]{1,512})(?:&e=(\d{1,9}))?$/.exec(location.hash);
    const kept = typeof saved.codes === "string" && /^[1-9]{0,512}$/.test(saved.codes) ? saved.codes : "";
    const codes = link ? link[1] : kept;
    for (const c of codes) this.add(Number(c));
    this.epoch = link ? Number(link[2] ?? 0) : count(saved.epoch);
    this.visits = count(saved.visits) + 1;
    // The last symbols are written when the page is left, not only after the usual pause.
    window.addEventListener("pagehide", () => this.write());
    this.save();
  }

  private add(code: number): void {
    if (this.codes.length >= MAX_SYMBOLS) return;
    this.n *= BigInt(PRIMES[this.codes.length]) ** BigInt(code);
    this.codes.push(code);
  }

  /** Record one symbol (1..9). Returns true when the sequence was full and a new epoch began. */
  push(code: number): boolean {
    if (!Number.isFinite(code)) return false;
    let turned = false;
    if (this.codes.length >= MAX_SYMBOLS) {
      this.codes = [];
      this.n = 1n;
      this.epoch++;
      turned = true;
    }
    this.add(Math.min(9, Math.max(1, Math.round(code))));
    this.save();
    return turned;
  }

  private saveTimer = 0;
  /** Write soon: symbols come in bursts, and one write covers a burst. */
  private save(): void {
    if (this.saveTimer) return;
    this.saveTimer = window.setTimeout(() => this.write(), 800);
  }

  private write(): void {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    try {
      localStorage.setItem(KEY, JSON.stringify({ codes: this.codes.join(""), epoch: this.epoch, visits: this.visits }));
    } catch {
      // storage refused: nothing to keep
    }
  }

  /** A whole number that changes with every symbol; worlds use it to choose. */
  seed(): number {
    let h = 2166136261 ^ this.epoch;
    for (const c of this.codes) h = Math.imul(h ^ c, 16777619);
    return (h >>> 0) % 2147483647;
  }

  /** A repeatable 0..1 value for slot `k` under the current number. */
  pick(k: number): number {
    return hash(this.seed() + k * 7919);
  }

  /** The number as the page shows it: its first and last digits and how long it is. */
  label(): string {
    if (this.textAt !== this.codes.length) {
      const s = this.n.toString();
      this.text = s.length <= 26 ? s : `${s.slice(0, 12)}…${s.slice(-12)} (${s.length.toLocaleString()} digits)`;
      this.textAt = this.codes.length;
    }
    return this.text;
  }

  /** A link that opens the site on this same number, in this same epoch (both feed seed()). */
  link(): string {
    return `${location.origin}${location.pathname}#g=${this.codes.join("")}&e=${this.epoch}`;
  }
}

export const godel = new Godel();
