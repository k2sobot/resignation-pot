(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.TBIResign = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* SARS, 2027 year of assessment (1 March 2026 – 28 February 2027).
     Income brackets and rebates: rates of tax for individuals, no invented bands.
     Withdrawal and retirement lump-sum tables: retirement lump sum benefits page,
     both marked "no changes" for 2027. */
  var BRACKETS = [
    [0, 245100, 0, 18],
    [245100, 383100, 44118, 26],
    [383100, 530200, 79998, 31],
    [530200, 695800, 125599, 36],
    [695800, 887000, 185215, 39],
    [887000, 1878600, 259783, 41],
    [1878600, Infinity, 666339, 45]
  ];
  /* Cumulative rebates: primary, primary+secondary, plus tertiary. */
  var REBATES = [17820, 27585, 30834];
  var INTEREST_EXCL = [23800, 34500, 34500];

  var WITHDRAWAL = [
    [0, 27500, 0, 0],
    [27500, 726000, 0, 18],
    [726000, 1089000, 125730, 27],
    [1089000, Infinity, 223740, 36]
  ];
  var RETIREMENT = [
    [0, 550000, 0, 0],
    [550000, 770000, 0, 18],
    [770000, 1155000, 39600, 27],
    [1155000, Infinity, 143550, 36]
  ];

  var FREE_WITHDRAWAL = 27500;
  var FREE_RETIREMENT = 550000;
  var FULL_CASH = 360000;
  var CGT_EXCL = 50000;
  var CGT_INCL = 0.40;
  var DIV_TAX = 0.20;
  var SAVINGS_MIN = 2000;
  var MONEY_CAP = 1000000000;

  function example() {
    return {
      vested: 400000,
      savings: 18000,
      locked: 72000,
      income: 400000,
      age: 0,
      prior: 0,
      years: 20,
      ret: 10,
      infl: 5,
      bank: 6,
      yieldPct: 2.5,
      fullCash: false
    };
  }

  function tableCents(x, table) {
    x = Math.round(x);
    if (x <= 0) return 0;
    for (var i = 0; i < table.length; i++) {
      var lo = table[i][0], hi = table[i][1], base = table[i][2], rate = table[i][3];
      if (x > lo && x <= hi) return base * 100 + rate * (x - lo);
    }
    return 0;
  }

  function tableTax(x, table) {
    return Math.round(tableCents(x, table) / 100);
  }

  function sliceTax(prior, amount, table) {
    prior = Math.max(0, Math.round(prior));
    amount = Math.max(0, Math.round(amount));
    if (amount <= 0) return 0;
    var cents = tableCents(prior + amount, table) - tableCents(prior, table);
    return Math.round(cents / 100);
  }

  function bands(prior, amount, table) {
    prior = Math.max(0, Math.round(prior));
    amount = Math.max(0, Math.round(amount));
    var rows = [];
    if (amount <= 0) return rows;
    var start = prior;
    var end = prior + amount;
    for (var i = 0; i < table.length; i++) {
      var lo = table[i][0], hi = table[i][1], rate = table[i][3];
      var a = Math.max(start, lo);
      var b = Math.min(end, hi);
      if (b > a) {
        var slice = b - a;
        var cents = rate * slice;
        rows.push({ from: a, to: b, slice: slice, rate: rate, tax: Math.round(cents / 100) });
      }
    }
    return rows;
  }

  function bracketCents(x) {
    return tableCents(x, BRACKETS);
  }

  function paye(x, age) {
    var a = age === 1 || age === 2 ? age : 0;
    var cents = bracketCents(x) - REBATES[a] * 100;
    return Math.max(0, Math.round(cents / 100));
  }

  function extraPaye(income, extra, age) {
    income = Math.max(0, Math.round(income));
    extra = Math.max(0, Math.round(extra));
    return paye(income + extra, age) - paye(income, age);
  }

  function marginal(x) {
    x = Math.round(x);
    if (x <= 0) return 18;
    for (var i = 0; i < BRACKETS.length; i++) {
      if (x > BRACKETS[i][0] && x <= BRACKETS[i][1]) return BRACKETS[i][3];
    }
    return 45;
  }

  function grow(amount, ratePct, years) {
    return amount * Math.pow(1 + ratePct / 100, years);
  }

  function equityPath(principal, years, retPct, yieldPct, income, age) {
    var price = principal;
    var basis = principal;
    var y = Math.min(Math.max(yieldPct, 0), Math.max(retPct, 0)) / 100;
    var priceRate = retPct / 100 - y;
    for (var k = 0; k < years; k++) {
      var netDiv = price * y * (1 - DIV_TAX);
      price = price * (1 + priceRate) + netDiv;
      basis += netDiv;
    }
    var gain = Math.max(0, price - basis);
    var above = Math.max(0, gain - CGT_EXCL);
    var inclusion = Math.round(above * CGT_INCL);
    var cgt = extraPaye(income, inclusion, age);
    var value = Math.round(price);
    return {
      value: value,
      gain: Math.round(gain),
      inclusion: inclusion,
      cgt: cgt,
      net: value - cgt,
      basis: Math.round(basis)
    };
  }

  function bankPath(principal, years, ratePct, income, age) {
    var bal = principal;
    var taxPaid = 0;
    var exemption = INTEREST_EXCL[age === 1 || age === 2 ? age : 0];
    var rate = ratePct / 100;
    for (var k = 0; k < years; k++) {
      var interest = bal * rate;
      if (!(interest > 0)) continue;
      var taxable = Math.max(0, interest - exemption);
      var tax = extraPaye(income, Math.round(taxable), age);
      if (tax > interest) tax = Math.round(interest);
      bal = bal + interest - tax;
      taxPaid += tax;
    }
    return { value: Math.round(bal), taxPaid: taxPaid };
  }

  function bad(name) {
    return { error: "Fill in " + name + " with a number." };
  }

  function readMoney(v, name) {
    if (v === "" || v === null || v === undefined) return bad(name);
    var n = typeof v === "number" ? v : parseFloat(v);
    if (!isFinite(n)) return bad(name);
    if (n < 0) return { error: name.charAt(0).toUpperCase() + name.slice(1) + " cannot be negative." };
    if (n > MONEY_CAP) return { error: "That number is beyond the calculator. It stops at R1 000 000 000." };
    return { value: Math.round(n) };
  }

  function compute(o) {
    o = o || {};
    var fields = [
      ["vested", "the vested pot"],
      ["savings", "the savings pot"],
      ["locked", "the retirement pot"],
      ["income", "the taxable income"],
      ["prior", "the lump sums already taken"]
    ];
    var got = {};
    for (var i = 0; i < fields.length; i++) {
      var r = readMoney(o[fields[i][0]], fields[i][1]);
      if (r.error) return r;
      got[fields[i][0]] = r.value;
    }
    var years = typeof o.years === "number" ? o.years : parseFloat(o.years);
    if (o.years === "" || o.years === null || o.years === undefined || !isFinite(years)) return bad("the years");
    years = Math.round(years);
    if (years < 1 || years > 50) return { error: "Years have to be from 1 to 50. This card prices a resignation before retirement, not the retirement day itself." };

    function readRate(v, name, lo, hi) {
      if (v === "" || v === null || v === undefined) return bad(name);
      var n = typeof v === "number" ? v : parseFloat(v);
      if (!isFinite(n)) return bad(name);
      if (n < lo || n > hi) return { error: name.charAt(0).toUpperCase() + name.slice(1) + " has to be between " + lo + "% and " + hi + "%." };
      return { value: n };
    }
    var ret = readRate(o.ret, "the return", -20, 30);
    if (ret.error) return ret;
    var infl = readRate(o.infl, "inflation", 0, 25);
    if (infl.error) return infl;
    var bank = readRate(o.bank, "the savings rate", 0, 20);
    if (bank.error) return bank;
    var yld = readRate(o.yieldPct, "the dividend yield", 0, 20);
    if (yld.error) return yld;

    var age = o.age === 1 || o.age === 2 || o.age === "1" || o.age === "2" ? Number(o.age) : 0;
    var fullCash = o.fullCash === true || o.fullCash === "true" || o.fullCash === 1;

    var vested = got.vested;
    var savings = got.savings;
    var locked = got.locked;
    var income = got.income;
    var prior = got.prior;

    var wTax = sliceTax(prior, vested, WITHDRAWAL);
    if (wTax > vested) wTax = vested;
    var wCash = vested - wTax;

    var sBlocked = savings > 0 && savings < SAVINGS_MIN;
    var sTax = 0;
    var sCash = 0;
    if (!sBlocked && savings >= SAVINGS_MIN) {
      sTax = extraPaye(income, savings, age);
      if (sTax > savings) sTax = savings;
      sCash = savings - sTax;
    }

    var grownF = grow(vested, ret.value, years);
    var lockedF = grow(locked, ret.value, years);
    var savingsF = grow(savings, ret.value, years);
    if (!isFinite(grownF) || !isFinite(lockedF) || !isFinite(savingsF) ||
        grownF > 1e15 || lockedF > 1e15 || savingsF > 1e15) {
      return { error: "That number is beyond the calculator." };
    }
    var grown = Math.round(grownF);
    var lockedGrown = Math.round(lockedF);
    var savingsGrown = Math.round(savingsF);
    /* R360 000 is the whole fund at retirement, the 2026 annuitisation
       threshold. The vested pot alone being small is not enough. */
    var fundAtRetire = grown + lockedGrown + savingsGrown;
    var wholeFund = fundAtRetire <= FULL_CASH;
    var takeAll = fullCash || wholeFund;
    var lump = wholeFund ? fundAtRetire : (fullCash ? grown : Math.round(grown / 3));
    var rest = wholeFund || fullCash ? 0 : grown - lump;
    var lumpTax = sliceTax(prior, lump, RETIREMENT);
    if (lumpTax > lump) lumpTax = lump;
    var lumpNet = lump - lumpTax;

    var roomIfCash = Math.max(0, FREE_RETIREMENT - (prior + vested));
    var roomIfKeep = Math.max(0, FREE_RETIREMENT - prior);

    var equity = equityPath(wCash, years, ret.value, yld.value, income, age);
    var bankRes = bankPath(wCash, years, bank.value, income, age);


    /* Savings pot taken as cash at retirement sits on the retirement table.
       Once, if it is the only lump. Again, if the vested one-third (or the
       whole pot) is taken as well and counted first. */
    var savTaxOnly = sliceTax(prior, savingsGrown, RETIREMENT);
    var savTaxAfterLump = sliceTax(prior + lump, savingsGrown, RETIREMENT);
    /* If the vested pot was cashed, that withdrawal is already in the
       lifetime aggregate when the savings pot is later taken at retirement. */
    var savTaxIfVestedCashed = sliceTax(prior + vested, savingsGrown, RETIREMENT);

    var inflFactor = Math.pow(1 + infl.value / 100, years);
    function today(n) {
      if (!isFinite(inflFactor) || inflFactor <= 0) return n;
      return Math.round(n / inflFactor);
    }

    return {
      error: null,
      vested: vested,
      savings: savings,
      locked: locked,
      income: income,
      age: age,
      prior: prior,
      years: years,
      ret: ret.value,
      infl: infl.value,
      bank: bank.value,
      yieldPct: yld.value,
      fullCash: fullCash,
      takeAll: takeAll,
      wholeFund: wholeFund,
      fundAtRetire: fundAtRetire,
      wTax: wTax,
      wCash: wCash,
      wBands: bands(prior, vested, WITHDRAWAL),
      marginal: marginal(income),
      sBlocked: sBlocked,
      sTax: sTax,
      sCash: sCash,
      grown: grown,
      lump: lump,
      rest: rest,
      lumpTax: lumpTax,
      lumpNet: lumpNet,
      roomIfCash: roomIfCash,
      roomIfKeep: roomIfKeep,
      equity: equity,
      bankRes: bankRes,
      lockedGrown: lockedGrown,
      savingsGrown: savingsGrown,
      savTaxOnly: savTaxOnly,
      savTaxAfterLump: savTaxAfterLump,
      savTaxIfVestedCashed: savTaxIfVestedCashed,
      today: {
        grown: today(grown),
        lumpNet: today(lumpNet),
        rest: today(rest),
        equity: today(equity.net),
        bank: today(bankRes.value),
        savingsGrown: today(savingsGrown),
        lockedGrown: today(lockedGrown)
      }
    };
  }

  return {
    example: example,
    compute: compute,
    tableTax: tableTax,
    sliceTax: sliceTax,
    paye: paye,
    extraPaye: extraPaye,
    marginal: marginal,
    bracketCents: bracketCents,
    WITHDRAWAL: WITHDRAWAL,
    RETIREMENT: RETIREMENT,
    BRACKETS: BRACKETS,
    REBATES: REBATES,
    FREE_WITHDRAWAL: FREE_WITHDRAWAL,
    FREE_RETIREMENT: FREE_RETIREMENT,
    FULL_CASH: FULL_CASH,
    CGT_EXCL: CGT_EXCL,
    SAVINGS_MIN: SAVINGS_MIN
  };
});
