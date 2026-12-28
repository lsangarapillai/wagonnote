// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

/** Something in a message that cannot be used. The message of the error says what and why. */
export class Unreadable extends Error {}

/** What was wrong, as text. Any other error is a fault of this program, and is passed on. */
export function reason(e: unknown): string {
  if (e instanceof Unreadable) return e.message;
  throw e;
}
