// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

/**
 * `work`, unless it has not settled within `ms`: then a rejection saying `message`. Its own
 * rejection passes through when it comes first. One that comes after the deadline is handled
 * and dropped: the deadline's has been given by then. `cancel` stops the clock (when the page
 * that waited is gone).
 */
export function deadline<T>(work: Promise<T>, ms: number, message: string): { done: Promise<T>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  const done = Promise.race([work, late]).finally(() => clearTimeout(timer));
  return { done, cancel: () => clearTimeout(timer) };
}
