import test from "node:test";
import assert from "node:assert/strict";

function formatMoney(amount, currency = "USD") {
  const num = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  if (Number.isNaN(num)) return `${currency} 0.00`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

test("formatMoney formats USD strings cleanly", () => {
  assert.equal(formatMoney("2200.0000", "USD"), "$2,200.00");
});

test("formatMoney handles invalid input safely", () => {
  assert.equal(formatMoney("not-a-number", "USD"), "USD 0.00");
});
