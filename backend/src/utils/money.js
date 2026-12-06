// Money math in JavaScript: 0.1 + 0.2 === 0.30000000000000004 (!)
// So we convert prices to whole PIASTRES (cents) before adding or
// multiplying, and convert back only to display or save.
const toCents = (amount) => Math.round(Number(amount) * 100);
const fromCents = (cents) => cents / 100;

module.exports = { toCents, fromCents };
