"use strict";
var assert = require("assert");
var api = require("./calc.js");

function near(a, b, msg) {
  assert.ok(Math.abs(a - b) <= 1, (msg || "") + " " + a + " vs " + b);
}

/* Published knots on the withdrawal table. */
assert.strictEqual(api.tableTax(0, api.WITHDRAWAL), 0);
assert.strictEqual(api.tableTax(27500, api.WITHDRAWAL), 0);
assert.strictEqual(api.tableTax(27501, api.WITHDRAWAL), 0); /* 18 cents rounds away */
assert.strictEqual(api.tableTax(726000, api.WITHDRAWAL), 125730);
assert.strictEqual(api.tableTax(1089000, api.WITHDRAWAL), 223740);
assert.strictEqual(api.tableTax(1089001, api.WITHDRAWAL), 223740);

/* Published knots on the retirement table. The upper threshold is
   R1 155 000, the SARS figure. Not the R1 127 800 that drifted into an
   earlier card. */
assert.strictEqual(api.tableTax(550000, api.RETIREMENT), 0);
assert.strictEqual(api.tableTax(770000, api.RETIREMENT), 39600);
assert.strictEqual(api.tableTax(1155000, api.RETIREMENT), 143550);
assert.strictEqual(api.tableTax(1155001, api.RETIREMENT), 143550); /* 36 cents rounds away */
assert.strictEqual(api.tableTax(1155003, api.RETIREMENT), 143551);

/* A later lump sum does not get the free band twice. */
assert.strictEqual(api.sliceTax(27500, 100000, api.WITHDRAWAL), 18000);
assert.strictEqual(api.sliceTax(1089000, 1000, api.WITHDRAWAL), 360);
assert.strictEqual(api.sliceTax(400000, 200000, api.RETIREMENT), 9000);
assert.strictEqual(api.sliceTax(0, 400000, api.WITHDRAWAL), 67050);

/* Income-tax knots, including the rebates that make the thresholds. */
assert.strictEqual(Math.round(api.bracketCents(245100) / 100), 44118);
assert.strictEqual(Math.round(api.bracketCents(383100) / 100), 79998);
assert.strictEqual(Math.round(api.bracketCents(530200) / 100), 125599);
assert.strictEqual(Math.round(api.bracketCents(695800) / 100), 185215);
assert.strictEqual(Math.round(api.bracketCents(887000) / 100), 259783);
assert.strictEqual(Math.round(api.bracketCents(1878600) / 100), 666339);
assert.strictEqual(api.paye(99000, 0), 0);
assert.strictEqual(api.paye(153250, 1), 0);
assert.strictEqual(api.paye(171300, 2), 0);
assert.strictEqual(api.paye(99001, 0), 0); /* 18 cents rounds away */
assert.strictEqual(api.paye(99003, 0), 1);
assert.strictEqual(api.extraPaye(400000, 18000, 0), 5580);
assert.strictEqual(api.extraPaye(0, 18000, 0), 0);
assert.strictEqual(api.extraPaye(90000, 20000, 0), 1980);

var ex = api.compute(api.example());
assert.strictEqual(ex.error, null);
assert.strictEqual(ex.wTax, 67050);
assert.strictEqual(ex.wCash, 332950);
assert.strictEqual(ex.sTax, 5580);
assert.strictEqual(ex.sCash, 12420);
assert.strictEqual(ex.sBlocked, false);
/* The two-pot guide's own sum: R18 000 at 10% for 20 years. */
assert.strictEqual(ex.savingsGrown, 121095);
assert.strictEqual(ex.grown, 2691000);
assert.strictEqual(ex.lump + ex.rest, ex.grown);
assert.strictEqual(ex.takeAll, false);
assert.strictEqual(ex.lump, 897000);
assert.strictEqual(ex.rest, 1794000);
assert.strictEqual(ex.lumpTax, 73890);
assert.strictEqual(ex.lumpNet, 823110);
assert.strictEqual(ex.roomIfCash, 150000);
assert.strictEqual(ex.roomIfKeep, 550000);
assert.strictEqual(ex.savTaxOnly, 0);
assert.strictEqual(ex.savTaxAfterLump, 32696);
assert.strictEqual(ex.savTaxIfVestedCashed, 0);
assert.strictEqual(ex.lockedGrown, 484380);
/* The retirement pot is not in the payout. */
assert.ok(ex.wCash < ex.vested);
assert.ok(ex.locked > 0);

/* Reinvested dividends are cost, not a second capital gain.
   Yield equal to the return: price is flat, gain is dust, CGT is zero,
   and the pot still grows by the net dividend. */
var flat = api.compute({
  vested: 100000, savings: 0, locked: 0, income: 400000, age: 0, prior: 0,
  years: 10, ret: 10, infl: 0, bank: 0, yieldPct: 10, fullCash: false
});
assert.strictEqual(flat.wTax, 13050); /* (100000-27500)*18% */
assert.ok(flat.equity.gain <= 1, "gain " + flat.equity.gain);
assert.strictEqual(flat.equity.cgt, 0);
near(flat.equity.value, Math.round(86950 * Math.pow(1.08, 10)), "net dividend growth");

/* Under R2 000 the savings pot is not paid out. */
var tiny = api.compute(Object.assign(api.example(), { savings: 1500 }));
assert.strictEqual(tiny.sBlocked, true);
assert.strictEqual(tiny.sTax, 0);

/* A pot that finishes at or under R360 000 can come out in full. */
var small = api.compute({
  vested: 100000, savings: 0, locked: 0, income: 0, age: 0, prior: 0,
  years: 1, ret: 0, infl: 0, bank: 0, yieldPct: 0, fullCash: false
});
assert.strictEqual(small.grown, 100000);
assert.strictEqual(small.takeAll, true);
assert.strictEqual(small.lump, 100000);
assert.strictEqual(small.lumpTax, 0);

/* Provident grandfather: the whole grown pot is the lump, and it is taxed. */
var grand = api.compute(Object.assign(api.example(), { fullCash: true }));
assert.strictEqual(grand.takeAll, true);
assert.strictEqual(grand.lump, grand.grown);
assert.ok(grand.lumpTax > ex.lumpTax);

/* The R360 000 line is the whole fund. A small vested pot beside a
   large retirement pot is still one-third, not a full cash-out. */
var split = api.compute({
  vested: 100000, savings: 0, locked: 300000, income: 0, age: 0, prior: 0,
  years: 1, ret: 0, infl: 0, bank: 0, yieldPct: 0, fullCash: false
});
assert.strictEqual(split.wholeFund, false);
assert.strictEqual(split.takeAll, false);
assert.strictEqual(split.lump, 33333);
assert.strictEqual(split.rest, 66667);

/* Under the line, vested, savings and the retirement pot come out together. */
var tinyFund = api.compute({
  vested: 100000, savings: 20000, locked: 200000, income: 0, age: 0, prior: 0,
  years: 1, ret: 0, infl: 0, bank: 0, yieldPct: 0, fullCash: false
});
assert.strictEqual(tinyFund.fundAtRetire, 320000);
assert.strictEqual(tinyFund.wholeFund, true);
assert.strictEqual(tinyFund.lump, 320000);
assert.strictEqual(tinyFund.lumpTax, 0);
assert.strictEqual(tinyFund.rest, 0);

/* Blank and negative inputs fail closed. */
assert.ok(api.compute(Object.assign(api.example(), { vested: "" })).error);
assert.ok(api.compute(Object.assign(api.example(), { vested: -1 })).error);
assert.ok(api.compute(Object.assign(api.example(), { years: 0 })).error);

/* Same return both sides: the fund's pre-tax pot is ahead of the
   after-tax equity proceeds, and spending the payout leaves only today's cash. */
assert.ok(ex.equity.net > ex.wCash);
assert.ok(ex.grown > ex.equity.net);
assert.ok(ex.today.grown > ex.today.equity);
assert.ok(ex.bankRes.value < ex.equity.net);

console.log(JSON.stringify({
  wTax: ex.wTax,
  wCash: ex.wCash,
  sTax: ex.sTax,
  sCash: ex.sCash,
  grown: ex.grown,
  lump: ex.lump,
  lumpTax: ex.lumpTax,
  lumpNet: ex.lumpNet,
  rest: ex.rest,
  equity: ex.equity,
  bank: ex.bankRes,
  today: ex.today,
  savingsGrown: ex.savingsGrown,
  lockedGrown: ex.lockedGrown,
  savTaxOnly: ex.savTaxOnly,
  savTaxAfterLump: ex.savTaxAfterLump,
  roomIfCash: ex.roomIfCash
}, null, 2));
console.log("ok");
