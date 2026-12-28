// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

/**
 * Whether the check digit of a twelve-digit European Vehicle Number is right. It is the last
 * one: multiply the first eleven by 2, 1, 2, 1 and so on, add up the digits of the products,
 * and take what is missing to the next ten.
 */
export function hasValidCheckDigit(number: string): boolean {
  if (!/^\d{12}$/.test(number)) return false;
  let sum = 0;
  for (let i = 0; i < 11; i++) {
    const product = Number(number[i]) * (i % 2 === 0 ? 2 : 1);
    sum += product > 9 ? product - 9 : product;
  }
  return Number(number[11]) === (10 - (sum % 10)) % 10;
}
