/**
 * BC Mortgage Services Mastery (2026 Edition) — Verified Canadian Mortgage Math Engine
 *
 * Pure IEEE-754 double-precision financial computation library.
 * Explicitly separates nominal rate compounding (cYr: 2 semi-annual Canadian fixed,
 * 12 monthly variable/US) from payment frequency (pYr: 12, 24, 26, 52).
 *
 * Compatible with classic browser scripts (including file://) and Node.js testing.
 */
(function (root) {
  'use strict';

  const EPS = 1e-11;

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  /**
   * Convert nominal annual rate (%) compounded cYr times/year to Effective Annual Rate (decimal).
   */
  function nominalToEar(nominalPct, cYr = 2) {
    const j = nominalPct / 100;
    if (Math.abs(j) < EPS) return 0;
    return Math.pow(1 + j / cYr, cYr) - 1;
  }

  /**
   * Convert Effective Annual Rate (decimal) to nominal annual rate (%) compounded cYr times/year.
   */
  function earToNominal(earDecimal, cYr = 2) {
    if (Math.abs(earDecimal) < EPS) return 0;
    return cYr * (Math.pow(1 + earDecimal, 1 / cYr) - 1) * 100;
  }

  /**
   * Equivalent periodic interest rate (decimal) for pYr payments/year given nominalPct compounded cYr times/year.
   * Formula: i_p = (1 + j_m / m)^(m / p) - 1
   */
  function periodicRate(nominalPct, cYr = 2, pYr = 12) {
    const j = nominalPct / 100;
    if (Math.abs(j) < EPS) return 0;
    return Math.pow(1 + j / cYr, cYr / pYr) - 1;
  }

  /**
   * Convert periodic rate (decimal) for pYr payments/year back to nominal annual rate (%) compounded cYr times/year.
   */
  function periodicToNominal(iPer, pYr = 12, cYr = 2) {
    if (Math.abs(iPer) < EPS) return 0;
    return cYr * (Math.pow(1 + iPer, pYr / cYr) - 1) * 100;
  }

  /**
   * HP 10bII+ TVM residual:
   *   PV + PMT * (1 + i * beg) * ((1 - (1 + i)^(-N)) / i) + FV * (1 + i)^(-N) = 0
   * Cash flow sign convention: inflows positive, outflows negative.
   */
  function tvmResidual(n, iPer, pv, pmt, fv, begMode = false) {
    const b = begMode ? 1 : 0;
    if (Math.abs(iPer) < 1e-12) {
      return pv + pmt * n + fv;
    }
    const factor = Math.pow(1 + iPer, -n);
    const annuity = (1 - factor) / iPer;
    return pv + pmt * (1 + iPer * b) * annuity + fv * factor;
  }

  /**
   * Solve TVM for any one of: 'N', 'IYR', 'PV', 'PMT', 'FV'.
   * Matches HP 10bII+ with independent P/YR and C/YR (default P/YR=12, C/YR=2).
   */
  function solveTVM(target, params) {
    const pYr = params.pYr || 12;
    const cYr = params.cYr || 2;
    const beg = Boolean(params.begMode);
    const b = beg ? 1 : 0;

    let n = Number(params.n || 0);
    let iYr = Number(params.iYr || 0);
    let pv = Number(params.pv || 0);
    let pmt = Number(params.pmt || 0);
    let fv = Number(params.fv || 0);

    const iPer = periodicRate(iYr, cYr, pYr);

    if (target === 'PMT') {
      if (n <= 0) throw new Error('N must be greater than 0');
      if (Math.abs(iPer) < 1e-12) {
        return -(pv + fv) / n;
      }
      const factor = Math.pow(1 + iPer, -n);
      const annuity = ((1 - factor) / iPer) * (1 + iPer * b);
      return -(pv + fv * factor) / annuity;
    }

    if (target === 'PV') {
      if (Math.abs(iPer) < 1e-12) {
        return -(pmt * n + fv);
      }
      const factor = Math.pow(1 + iPer, -n);
      const annuity = ((1 - factor) / iPer) * (1 + iPer * b);
      return -(pmt * annuity + fv * factor);
    }

    if (target === 'FV') {
      if (Math.abs(iPer) < 1e-12) {
        return -(pv + pmt * n);
      }
      const compound = Math.pow(1 + iPer, n);
      const annuity = ((compound - 1) / iPer) * (1 + iPer * b);
      return -(pv * compound + pmt * annuity);
    }

    if (target === 'N') {
      if (Math.abs(iPer) < 1e-12) {
        if (Math.abs(pmt) < EPS) throw new Error('Cannot solve N when I/YR=0 and PMT=0');
        return -(pv + fv) / pmt;
      }
      const pmtAdj = pmt * (1 + iPer * b);
      const num = pmtAdj - fv * iPer;
      const den = pmtAdj + pv * iPer;
      if (num * den <= 0) {
        throw new Error('No real solution for N (check cash-flow signs or payment size)');
      }
      return Math.log(num / den) / Math.log(1 + iPer);
    }

    if (target === 'IYR') {
      if (n <= 0) throw new Error('N must be greater than 0');
      // Check sign change across cash flows
      const f = (r) => tvmResidual(n, r, pv, pmt, fv, beg);

      // Zero rate check
      if (Math.abs(f(0)) < 1e-10) return 0;

      // Bracket search across reasonable periodic rate range [-0.95, 10.0]
      let lo = -0.5;
      let hi = 2.0;
      const grid = [
        -0.5, -0.2, -0.05, -0.01, -0.001, 0,
        0.0001, 0.001, 0.003, 0.005, 0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0
      ];
      let foundBracket = false;
      for (let k = 0; k < grid.length - 1; k++) {
        const a = grid[k];
        const c = grid[k + 1];
        const fa = f(a);
        const fc = f(c);
        if (Number.isFinite(fa) && Number.isFinite(fc) && fa * fc <= 0) {
          lo = a;
          hi = c;
          foundBracket = true;
          break;
        }
      }

      if (!foundBracket) {
        throw new Error('No real interest rate solves these cash flows (verify + / - signs)');
      }

      // Hybrid Newton-Raphson + Bisection for guaranteed accuracy
      let mid = (lo + hi) / 2;
      let fLo = f(lo);
      for (let iter = 0; iter < 120; iter++) {
        const fMid = f(mid);
        if (Math.abs(fMid) < 1e-11 || Math.abs(hi - lo) < 1e-13) {
          break;
        }
        // Numerical derivative
        const h = Math.max(1e-8, Math.abs(mid) * 1e-6);
        const df = (f(mid + h) - f(mid - h)) / (2 * h);
        let next = mid;
        if (Number.isFinite(df) && Math.abs(df) > 1e-14) {
          const newton = mid - fMid / df;
          if (newton > lo && newton < hi) {
            next = newton;
          } else {
            next = (lo + hi) / 2;
          }
        } else {
          next = (lo + hi) / 2;
        }
        if (fLo * fMid <= 0) {
          hi = mid;
        } else {
          lo = mid;
          fLo = fMid;
        }
        mid = next > lo && next < hi ? next : (lo + hi) / 2;
      }

      return periodicToNominal(mid, pYr, cYr);
    }

    throw new Error('Unsupported TVM target: ' + target);
  }

  /**
   * HP 10bII+ AMORT function over payment periods [p1, p2] (1-indexed, inclusive).
   * Accepts positive or signed pv/pmt following HP 10bII+ convention (pv > 0, pmt < 0).
   */
  function calcAmortRange({ pv, pmt, iYr, cYr = 2, pYr = 12, p1 = 1, p2 = 12, begMode = false }) {
    const start = Math.max(1, Math.floor(p1));
    const end = Math.max(start, Math.floor(p2));
    const iPer = periodicRate(iYr, cYr, pYr);

    // Follow HP 10bII+ cash flow signs (pv positive borrower loan, pmt negative outflow)
    let bal = pv;
    let totalPrin = 0;
    let totalInt = 0;

    for (let k = 1; k <= end; k++) {
      let interest;
      let principal;
      if (begMode && k === 1) {
        interest = 0;
        principal = pmt;
      } else {
        interest = -(bal * iPer);
        principal = pmt - interest;
      }
      bal = bal + principal;
      if (k >= start) {
        totalPrin += principal;
        totalInt += interest;
      }
    }

    return {
      p1: start,
      p2: end,
      principal: totalPrin,
      interest: totalInt,
      balance: bal
    };
  }

  /**
   * Standard Canadian mortgage payment & full amortization schedule.
   * Supports frequencies: 'monthly' | 'semi-monthly' | 'bi-weekly' | 'accel-bi-weekly' | 'weekly' | 'accel-weekly'
   */
  function buildMortgageSchedule({
    principal,
    nominalPct,
    cYr = 2,
    amortYears = 25,
    termYears = 5,
    frequency = 'monthly'
  }) {
    const P = Math.max(0, Number(principal));
    const rate = Math.max(0, Number(nominalPct));
    const amort = Math.max(1, Number(amortYears));
    const term = Math.max(1, Math.min(amort, Number(termYears)));

    const freqMap = {
      'monthly': { pYr: 12, accelerated: false, label: 'Monthly (12/yr)' },
      'semi-monthly': { pYr: 24, accelerated: false, label: 'Semi-Monthly (24/yr)' },
      'bi-weekly': { pYr: 26, accelerated: false, label: 'Bi-Weekly (26/yr)' },
      'accel-bi-weekly': { pYr: 26, accelerated: true, label: 'Accelerated Bi-Weekly (26/yr)' },
      'weekly': { pYr: 52, accelerated: false, label: 'Weekly (52/yr)' },
      'accel-weekly': { pYr: 52, accelerated: true, label: 'Accelerated Weekly (52/yr)' }
    };
    const cfg = freqMap[frequency] || freqMap.monthly;
    const pYr = cfg.pYr;

    // Baseline monthly payment (always computed for accelerated calculation & savings comparison)
    const iMo = periodicRate(rate, cYr, 12);
    const nMo = amort * 12;
    const monthlyPayment = P > 0 ? Math.abs(solveTVM('PMT', { n: nMo, iYr: rate, pv: P, fv: 0, cYr, pYr: 12 })) : 0;

    // Baseline monthly total interest over full amortization
    const monthlyTotalInterest = Math.max(0, monthlyPayment * nMo - P);

    const iPer = periodicRate(rate, cYr, pYr);
    let payment;
    if (cfg.accelerated) {
      payment = frequency === 'accel-bi-weekly' ? monthlyPayment / 2 : monthlyPayment / 4;
    } else {
      payment = P > 0 ? Math.abs(solveTVM('PMT', { n: amort * pYr, iYr: rate, pv: P, fv: 0, cYr, pYr })) : 0;
    }

    // Period-by-period simulation
    let bal = P;
    let totalInterest = 0;
    let totalPrincipalPaid = 0;
    let termInterest = 0;
    let termPrincipal = 0;
    let termOsb = P;
    const termPeriods = Math.round(term * pYr);
    const maxPeriods = Math.ceil((amort + 2) * pYr);
    let periodsUsed = 0;

    const yearly = [];
    let yrPrin = 0;
    let yrInt = 0;
    let currentYear = 1;

    for (let k = 1; k <= maxPeriods && bal > 1e-6; k++) {
      const interest = bal * iPer;
      let principalPaid = payment - interest;
      if (principalPaid <= 0 && P > 0) {
        // Negative amortization guard
        break;
      }
      if (principalPaid > bal) {
        principalPaid = bal;
      }
      bal = Math.max(0, bal - principalPaid);
      totalInterest += interest;
      totalPrincipalPaid += principalPaid;
      yrPrin += principalPaid;
      yrInt += interest;
      periodsUsed = k;

      if (k <= termPeriods) {
        termInterest += interest;
        termPrincipal += principalPaid;
        termOsb = bal;
      }

      if (k % pYr === 0 || bal <= 1e-6) {
        yearly.push({
          year: currentYear,
          principal: yrPrin,
          interest: yrInt,
          endingBalance: bal,
          cumulativeInterest: totalInterest,
          cumulativePrincipal: totalPrincipalPaid
        });
        yrPrin = 0;
        yrInt = 0;
        currentYear++;
      }
    }

    // If paid off before term ended
    if (periodsUsed < termPeriods) {
      termOsb = 0;
    }

    const ear = nominalToEar(rate, cYr);
    const j12 = periodicToNominal(iMo, 12, 12);
    const payoffYears = periodsUsed / pYr;
    const interestSavedVsMonthly = Math.max(0, monthlyTotalInterest - totalInterest);

    return {
      principal: P,
      nominalPct: rate,
      cYr,
      pYr,
      frequency,
      frequencyLabel: cfg.label,
      iPeriodic: iPer,
      iMonthly: iMo,
      j12Pct: j12,
      earPct: ear * 100,
      payment,
      monthlyPayment,
      termYears: term,
      termOsb,
      termInterest,
      termPrincipal,
      totalInterest,
      interestSavedVsMonthly,
      periodsUsed,
      payoffYears,
      yearly
    };
  }

  /**
   * Canadian Tiered Minimum Down Payment (effective Dec 15, 2024 – 2026)
   * - < $1,500,000: 5% on first $500K + 10% on remainder up to $1,499,999.99
   * - >= $1,500,000: 20% minimum (high-ratio insurance ineligible)
   */
  function calcMinimumDownPayment(purchasePrice) {
    const price = Math.max(0, Number(purchasePrice));
    if (price >= 1500000) {
      return {
        minDown: price * 0.20,
        insuredEligible: false,
        tier1: 0,
        tier2: 0
      };
    }
    const tier1 = Math.min(price, 500000) * 0.05;
    const tier2 = Math.max(0, price - 500000) * 0.10;
    return {
      minDown: tier1 + tier2,
      insuredEligible: true,
      tier1,
      tier2
    };
  }

  /**
   * CMHC Mortgage Loan Insurance Premium (2025–2026 homeowner schedule)
   * BC charges 0% PST on mortgage default insurance premiums.
   */
  function calcCmhcPremium({
    purchasePrice,
    downPayment,
    amortYears = 25,
    isFthb = false,
    isNewBuild = false,
    nonTraditionalDown = false,
    forceInsuredLowRatio = false
  }) {
    const price = Math.max(0, Number(purchasePrice));
    const down = Math.max(0, Math.min(price, Number(downPayment)));
    const baseLoan = price - down;
    const ltv = price > 0 ? (baseLoan / price) * 100 : 0;

    const isHighRatio = ltv > 80 + 1e-9;
    const highRatioIneligiblePrice = isHighRatio && price >= 1500000;
    const ltvExceeds95 = ltv > 95 + 1e-6;
    const minDownInfo = calcMinimumDownPayment(price);
    const belowMinDown = down + 0.01 < minDownInfo.minDown;

    // 30-yr insured eligibility (Dec 15, 2024 expansion)
    const eligible30YrInsured = isFthb || isNewBuild;

    if (!isHighRatio && !forceInsuredLowRatio) {
      return {
        insured: false,
        ltv,
        baseLoan,
        premiumRatePct: 0,
        surchargePct: 0,
        totalRatePct: 0,
        premiumAmount: 0,
        totalLoan: baseLoan,
        pstAmount: 0,
        eligible: !belowMinDown,
        ineligibleReason: belowMinDown ? 'Down payment is below Canadian tiered minimum.' : null
      };
    }

    if (highRatioIneligiblePrice) {
      return {
        insured: false,
        ltv,
        baseLoan,
        premiumRatePct: 0,
        surchargePct: 0,
        totalRatePct: 0,
        premiumAmount: 0,
        totalLoan: baseLoan,
        pstAmount: 0,
        eligible: false,
        ineligibleReason: 'Properties at or above $1,500,000 require at least 20% down and cannot be high-ratio insured.'
      };
    }

    let baseRate = 0;
    if (ltv <= 65) baseRate = 0.60;
    else if (ltv <= 75) baseRate = 1.70;
    else if (ltv <= 80) baseRate = 2.40;
    else if (ltv <= 85) baseRate = 2.80;
    else if (ltv <= 90) baseRate = 3.10;
    else baseRate = nonTraditionalDown ? 4.50 : 4.00;

    let surcharge = 0;
    let programLabel = 'CMHC Purchase (25-Yr)';
    let ineligibleReason = null;
    if (amortYears > 25) {
      if (isHighRatio && eligible30YrInsured && amortYears <= 30) {
        surcharge = 0.20;
        programLabel = 'CMHC Home Start (30-Yr)';
      } else if (!isHighRatio) {
        ineligibleReason = 'CMHC Home Start 30-year insured amortization applies to high-ratio (>80% LTV) owner-occupied mortgages; low-ratio 30-year portfolio/transactional insurance expansion takes effect Feb 1, 2027.';
      } else {
        ineligibleReason = 'CMHC Home Start 30-year insured amortization requires at least one qualifying first-time homebuyer OR a newly constructed home (otherwise max 25 years).';
      }
    }
    if (ltvExceeds95) {
      ineligibleReason = 'LTV exceeds the 95% maximum for insured mortgages.';
    } else if (belowMinDown) {
      ineligibleReason = 'Down payment is below the Canadian tiered minimum (5% on first $500K + 10% on portion above $500K).';
    }

    const totalRatePct = baseRate + surcharge;
    const premiumAmount = baseLoan * (totalRatePct / 100);

    return {
      insured: true,
      programLabel,
      ltv,
      baseLoan,
      premiumRatePct: baseRate,
      surchargePct: surcharge,
      totalRatePct,
      premiumAmount,
      totalLoan: baseLoan + premiumAmount,
      pstAmount: 0,
      eligible: ineligibleReason === null,
      ineligibleReason
    };
  }

  /**
   * BC Property Transfer Tax (2025–2026 brackets + FTHB & Newly Built Exemptions)
   */
  function calcBcPtt({
    fairMarketValue,
    isResidential = true,
    isFthb = false,
    isNewBuild = false,
    isForeignBuyer = false
  }) {
    const fmv = Math.max(0, Number(fairMarketValue));

    const b1 = Math.min(fmv, 200000) * 0.01;
    const b2 = Math.max(0, Math.min(fmv, 2000000) - 200000) * 0.02;
    const b3 = Math.max(0, fmv - 2000000) * 0.03;
    const b4 = isResidential ? Math.max(0, fmv - 3000000) * 0.02 : 0;
    const grossPtt = b1 + b2 + b3 + b4;

    // FTHB Exemption (post-April 1, 2024): exempt on first $500K ($8,000 max) up to $835K; partial $835K-$860K
    let fthbExemption = 0;
    if (isFthb && isResidential) {
      const taxOnFirst500k = Math.min(grossPtt, 8000);
      if (fmv <= 835000) {
        fthbExemption = taxOnFirst500k;
      } else if (fmv < 860000) {
        fthbExemption = 8000 * ((860000 - fmv) / 25000);
      }
    }

    // Newly Built Home Exemption: full up to $1,100,000; partial $1,100,000-$1,150,000
    let newBuildExemption = 0;
    if (isNewBuild && isResidential) {
      if (fmv <= 1100000) {
        newBuildExemption = grossPtt;
      } else if (fmv < 1150000) {
        newBuildExemption = grossPtt * ((1150000 - fmv) / 50000);
      }
    }

    let appliedExemption = 0;
    let exemptionLabel = 'None';
    if (newBuildExemption >= fthbExemption && newBuildExemption > 0) {
      appliedExemption = newBuildExemption;
      exemptionLabel = fmv <= 1100000 ? 'Newly Built Home (Full)' : 'Newly Built Home (Partial Phase-Out)';
    } else if (fthbExemption > 0) {
      appliedExemption = fthbExemption;
      exemptionLabel = fmv <= 500000 ? 'First Time Home Buyer (Full)' : (fmv <= 835000 ? 'First Time Home Buyer (First $500K)' : 'First Time Home Buyer (Partial Phase-Out)');
    }

    const netPtt = Math.max(0, grossPtt - appliedExemption);
    const foreignBuyerTax = isForeignBuyer && isResidential ? fmv * 0.20 : 0;

    return {
      fmv,
      brackets: { b1, b2, b3, b4 },
      grossPtt,
      fthbExemption,
      newBuildExemption,
      appliedExemption,
      exemptionLabel,
      netPtt,
      foreignBuyerTax,
      totalPtt: netPtt + foreignBuyerTax
    };
  }

  /**
   * Residential Qualification, OSFI Guideline B-20 Stress Test, GDS/TDS, Max Purchase Price, & BC PTT
   */
  function calcResidentialQualification({
    purchasePrice,
    downPayment,
    grossAnnualIncome,
    contractRatePct,
    amortYears = 25,
    monthlyPropertyTax = 350,
    monthlyHeat = 125,
    monthlyStrata = 0,
    monthlyOtherDebts = 0,
    mortgageType = 'new-uninsured', // 'new-uninsured' | 'high-ratio-insured' | 'uninsured-switch'
    isFthb = false,
    assumeCmhcHomeStartFthb = null,
    assumeBcPttFthb = null,
    isNewBuild = false,
    nonTraditionalDown = false,
    cYr = 2,
    gdsLimitPct = 39,
    tdsLimitPct = 44
  }) {
    const cmhcFthb = assumeCmhcHomeStartFthb !== null ? Boolean(assumeCmhcHomeStartFthb) : Boolean(isFthb);
    const pttFthb = assumeBcPttFthb !== null ? Boolean(assumeBcPttFthb) : Boolean(isFthb);

    const price = Math.max(0, Number(purchasePrice));
    const rawDown = Math.max(0, Number(downPayment));
    const isCashPurchase = price > 0 && rawDown >= price;
    const down = isCashPurchase ? price : rawDown;
    const rawBaseLoan = Math.max(0, price - rawDown);
    const rawLtv = price > 0 ? (rawBaseLoan / price) * 100 : 0;
    const incomeMo = Math.max(1, Number(grossAnnualIncome) / 12);
    const contractRate = Math.max(0, Number(contractRatePct));

    const minDown = calcMinimumDownPayment(price);

    let categoryMismatchReason = null;
    if (!isCashPurchase && mortgageType === 'high-ratio-insured' && rawLtv <= 80 + 1e-9) {
      categoryMismatchReason = 'LTV ≤ 80%: high-ratio default insurance is not required — switch category to New Uninsured FRFI or lower down payment.';
    }

    const cmhc = isCashPurchase
      ? {
          insured: false,
          programLabel: 'N/A (Cash Purchase)',
          ltv: 0,
          baseLoan: 0,
          premiumRatePct: 0,
          surchargePct: 0,
          totalRatePct: 0,
          premiumAmount: 0,
          totalLoan: 0,
          pstAmount: 0,
          eligible: true,
          ineligibleReason: null
        }
      : calcCmhcPremium({
          purchasePrice: price,
          downPayment: down,
          amortYears,
          isFthb: cmhcFthb,
          isNewBuild,
          nonTraditionalDown,
          forceInsuredLowRatio: false
        });

    const validationReasons = [];
    if (cmhc.ineligibleReason) validationReasons.push(cmhc.ineligibleReason);
    if (categoryMismatchReason) validationReasons.push(categoryMismatchReason);
    const scenarioBlocked = validationReasons.length > 0;

    // OSFI B-20 Minimum Qualifying Rate
    let qualifyingRatePct;
    let stressTestNote;
    if (isCashPurchase) {
      qualifyingRatePct = 0;
      stressTestNote = 'Cash purchase ($0 mortgage principal): OSFI B-20 stress test and mortgage insurance do not apply.';
    } else if (mortgageType === 'uninsured-switch') {
      qualifyingRatePct = contractRate;
      stressTestNote = 'Exempt from prescribed OSFI B-20 MQR (post-Nov 21, 2024 uninsured straight-switch renewal with no loan or amortization increase).';
    } else {
      qualifyingRatePct = Math.max(contractRate + 2.0, 5.25);
      stressTestNote = qualifyingRatePct === 5.25 && contractRate + 2.0 < 5.25
        ? 'OSFI B-20 floor of 5.25% binds (contract + 2.00% is lower).'
        : 'OSFI B-20 contract + 2.00% binds (exceeds 5.25% floor).';
    }

    const totalLoan = cmhc.totalLoan;
    const nMo = amortYears * 12;
    const contractPI = totalLoan > 0 ? Math.abs(solveTVM('PMT', { n: nMo, iYr: contractRate, pv: totalLoan, fv: 0, cYr, pYr: 12 })) : 0;
    const qualifyingPI = totalLoan > 0 ? Math.abs(solveTVM('PMT', { n: nMo, iYr: qualifyingRatePct, pv: totalLoan, fv: 0, cYr, pYr: 12 })) : 0;

    const strataHalf = 0.5 * Math.max(0, Number(monthlyStrata));
    const housingCosts = qualifyingPI + Math.max(0, Number(monthlyPropertyTax)) + Math.max(0, Number(monthlyHeat)) + strataHalf;
    const totalDebtCosts = housingCosts + Math.max(0, Number(monthlyOtherDebts));

    const gdsPct = (housingCosts / incomeMo) * 100;
    const tdsPct = (totalDebtCosts / incomeMo) * 100;

    const gdsPass = gdsPct <= gdsLimitPct + 1e-6;
    const tdsPass = tdsPct <= tdsLimitPct + 1e-6;

    // Max qualifying loan from GDS & TDS ceilings
    const nonPiHousing = Math.max(0, Number(monthlyPropertyTax)) + Math.max(0, Number(monthlyHeat)) + strataHalf;
    const maxPI_GDS = Math.max(0, (gdsLimitPct / 100) * incomeMo - nonPiHousing);
    const maxPI_TDS = Math.max(0, (tdsLimitPct / 100) * incomeMo - nonPiHousing - Math.max(0, Number(monthlyOtherDebts)));
    const maxQualifyingPI = Math.min(maxPI_GDS, maxPI_TDS);
    const limitingRatio = maxPI_TDS < maxPI_GDS ? 'TDS' : 'GDS';

    const effQualRate = isCashPurchase ? Math.max(contractRate + 2.0, 5.25) : qualifyingRatePct;
    const maxTotalLoan = maxQualifyingPI > 0
      ? Math.abs(solveTVM('PV', { n: nMo, iYr: effQualRate, pmt: -maxQualifyingPI, fv: 0, cYr, pYr: 12 }))
      : 0;

    // Max purchase price supported by borrower's down payment + maxTotalLoan (accounting for min down & CMHC)
    const maxPriceFromDown = rawDown >= 300000
      ? rawDown / 0.20
      : (rawDown <= 25000 ? rawDown / 0.05 : Math.min(1499999.99, 500000 + (rawDown - 25000) / 0.10));

    // Estimate base loan excluding premium if high ratio
    let maxPriceFromIncome = rawDown + maxTotalLoan;
    if (maxPriceFromIncome < 1500000 && rawDown / Math.max(1, maxPriceFromIncome) < 0.20) {
      let estPrice = maxPriceFromIncome;
      for (let i = 0; i < 6; i++) {
        const testCmhc = calcCmhcPremium({ purchasePrice: estPrice, downPayment: rawDown, amortYears, isFthb: cmhcFthb, isNewBuild, nonTraditionalDown });
        const baseLoanCap = maxTotalLoan / (1 + testCmhc.totalRatePct / 100);
        estPrice = rawDown + baseLoanCap;
      }
      maxPriceFromIncome = estPrice;
    }
    const maxQualifyingPurchasePrice = Math.max(0, Math.min(maxPriceFromDown, maxPriceFromIncome));

    const ptt = calcBcPtt({ fairMarketValue: price, isResidential: true, isFthb: pttFthb, isNewBuild });

    return {
      price,
      down: rawDown,
      downPct: price > 0 ? (rawDown / price) * 100 : 0,
      isCashPurchase,
      categoryMismatchReason,
      validationReasons,
      scenarioBlocked,
      minDown,
      cmhc,
      contractRatePct: contractRate,
      qualifyingRatePct,
      stressTestNote,
      contractPI,
      qualifyingPI,
      monthlyIncome: incomeMo,
      housingCosts,
      totalDebtCosts,
      gdsPct,
      tdsPct,
      gdsLimitPct,
      tdsLimitPct,
      gdsPass,
      tdsPass,
      ratiosWithinThresholds: gdsPass && tdsPass,
      overallPass: !isCashPurchase && !scenarioBlocked && gdsPass && tdsPass && cmhc.eligible,
      limitingRatio,
      maxTotalLoan,
      maxQualifyingPurchasePrice,
      ptt
    };
  }

  /**
   * Commercial Underwriting & Direct Capitalization Appraisal
   */
  function calcCommercialUnderwriting({
    pgi,
    vacancyPct,
    otherIncome = 0,
    opEx,
    capRatePct,
    maxLtvPct = 75,
    minDcr = 1.25,
    nominalRatePct = 5.75,
    amortYears = 25,
    cYr = 2
  }) {
    const PGI = Math.max(0, Number(pgi));
    const vacLoss = PGI * (Math.max(0, Number(vacancyPct)) / 100);
    const egi = PGI - vacLoss + Math.max(0, Number(otherIncome));
    const operatingExpenses = Math.max(0, Number(opEx));
    const noi = egi - operatingExpenses;
    const opExRatioPct = egi > 0 ? (operatingExpenses / egi) * 100 : 0;

    const rawCapPct = Number(capRatePct);
    const rawDcr = Number(minDcr);
    const rawAmort = Number(amortYears);

    let error = null;
    if (!Number.isFinite(rawCapPct) || rawCapPct <= 0) {
      error = 'Cap rate must be greater than 0% — Direct Capitalization (V = NOI / R_O) is undefined at 0%.';
    } else if (!Number.isFinite(rawDcr) || rawDcr <= 0) {
      error = 'Minimum DCR must be greater than 0× — maximum allowable debt service (NOI / DCR) is undefined at 0.';
    } else if (!Number.isFinite(rawAmort) || rawAmort <= 0) {
      error = 'Amortization period must be greater than 0 years.';
    }

    if (error) {
      return {
        invalid: true,
        error,
        pgi: PGI,
        vacLoss,
        egi,
        opEx: operatingExpenses,
        opExRatioPct,
        noi,
        directCapValue: null,
        maxLoanByLtv: null,
        maxLoanByDcr: null,
        approvedLoan: null,
        bindingConstraint: null,
        actualMonthlyPmt: null,
        actualAnnualDS: null,
        actualDcr: null,
        actualLtvPct: null,
        debtYieldPct: null,
        breakEvenOccupancyPct: null
      };
    }

    const capRate = rawCapPct / 100;
    const directCapValue = noi > 0 ? noi / capRate : 0;

    const maxLoanByLtv = directCapValue * (Math.max(0, Number(maxLtvPct)) / 100);

    const maxAnnualDS = noi > 0 ? noi / rawDcr : 0;
    const maxMonthlyPmt = maxAnnualDS / 12;
    const nMo = rawAmort * 12;

    const maxLoanByDcr = maxMonthlyPmt > 0
      ? Math.abs(solveTVM('PV', { n: nMo, iYr: nominalRatePct, pmt: -maxMonthlyPmt, fv: 0, cYr, pYr: 12 }))
      : 0;

    const approvedLoan = Math.max(0, Math.min(maxLoanByLtv, maxLoanByDcr));
    const bindingConstraint = maxLoanByDcr < maxLoanByLtv ? 'DCR' : 'LTV';

    const actualMonthlyPmt = approvedLoan > 0
      ? Math.abs(solveTVM('PMT', { n: nMo, iYr: nominalRatePct, pv: approvedLoan, fv: 0, cYr, pYr: 12 }))
      : 0;
    const actualAnnualDS = actualMonthlyPmt * 12;
    const actualDcr = actualAnnualDS > 0 ? noi / actualAnnualDS : 0;
    const actualLtvPct = directCapValue > 0 ? (approvedLoan / directCapValue) * 100 : 0;
    const debtYieldPct = approvedLoan > 0 ? (noi / approvedLoan) * 100 : 0;
    const grossPotentialTotal = PGI + Math.max(0, Number(otherIncome));
    const breakEvenOccupancyPct = grossPotentialTotal > 0
      ? ((operatingExpenses + actualAnnualDS) / grossPotentialTotal) * 100
      : 0;

    return {
      invalid: false,
      error: null,
      pgi: PGI,
      vacLoss,
      egi,
      opEx: operatingExpenses,
      opExRatioPct,
      noi,
      directCapValue,
      maxLoanByLtv,
      maxLoanByDcr,
      approvedLoan,
      bindingConstraint,
      actualMonthlyPmt,
      actualAnnualDS,
      actualDcr,
      actualLtvPct,
      debtYieldPct,
      breakEvenOccupancyPct
    };
  }

  /**
   * Refinancing Penalty (3-Month Interest vs IRD) & PV Break-Even Analysis
   */
  function calcRefinanceBreakEven({
    balance,
    currentRatePct,
    comparisonRatePct,
    remainingMonths,
    newRatePct,
    remainingAmortYears = 20,
    legalFees = 1200,
    cYr = 2
  }) {
    const B = Math.max(0, Number(balance));
    const rCur = Math.max(0, Number(currentRatePct));
    const rComp = Math.max(0, Number(comparisonRatePct));
    const rNew = Math.max(0, Number(newRatePct));
    const remMo = Math.max(1, Math.round(Number(remainingMonths)));
    const remAmortMo = Math.max(remMo, Math.round(Number(remainingAmortYears) * 12));

    const threeMonthInterest = B * (rCur / 100) * (3 / 12);
    const rateDiffPct = Math.max(0, rCur - rComp);
    const irdPenalty = B * (rateDiffPct / 100) * (remMo / 12);
    const penalty = Math.max(threeMonthInterest, irdPenalty);
    const penaltyType = irdPenalty > threeMonthInterest ? 'IRD' : '3-Month Interest';

    const currentPmt = B > 0 ? Math.abs(solveTVM('PMT', { n: remAmortMo, iYr: rCur, pv: B, fv: 0, cYr, pYr: 12 })) : 0;
    const newPmt = B > 0 ? Math.abs(solveTVM('PMT', { n: remAmortMo, iYr: rNew, pv: B, fv: 0, cYr, pYr: 12 })) : 0;
    const monthlySavings = currentPmt - newPmt;

    // PV of monthly payment savings over remaining term discounted at new rate
    const pvOfSavings = monthlySavings > 0
      ? Math.abs(solveTVM('PV', { n: remMo, iYr: rNew, pmt: -monthlySavings, fv: 0, cYr, pYr: 12 }))
      : (monthlySavings < 0 ? -Math.abs(solveTVM('PV', { n: remMo, iYr: rNew, pmt: monthlySavings, fv: 0, cYr, pYr: 12 })) : 0);

    // Also compute OSB difference at end of remaining term (true economic gain including balance reduction)
    const curTermOsb = B > 0 ? Math.abs(solveTVM('FV', { n: remMo, iYr: rCur, pv: B, pmt: -currentPmt, cYr, pYr: 12 })) : 0;
    const newTermOsb = B > 0 ? Math.abs(solveTVM('FV', { n: remMo, iYr: rNew, pv: B, pmt: -newPmt, cYr, pYr: 12 })) : 0;
    const iNewMo = periodicRate(rNew, cYr, 12);
    const pvOsbDiff = (curTermOsb - newTermOsb) / Math.pow(1 + iNewMo, remMo);

    const totalSwitchCost = penalty + Math.max(0, Number(legalFees));
    const netGainPaymentOnly = pvOfSavings - totalSwitchCost;
    const netGainTotalEconomic = pvOfSavings + pvOsbDiff - totalSwitchCost;
    const simpleBreakEvenMonths = monthlySavings > 0 ? totalSwitchCost / monthlySavings : Infinity;

    return {
      threeMonthInterest,
      irdPenalty,
      penalty,
      penaltyType,
      totalSwitchCost,
      currentPmt,
      newPmt,
      monthlySavings,
      pvOfSavings,
      pvOsbDiff,
      netGainPaymentOnly,
      netGainTotalEconomic,
      simpleBreakEvenMonths,
      worthRefinancing: netGainTotalEconomic > 0
    };
  }

  /**
   * Brokerage Fees & Effective Cost of Borrowing (Net Proceeds APR/EAR + Criminal Code s. 347 check)
   */
  function calcEffectiveCostWithFees({
    faceValue,
    feesDeducted,
    contractRatePct,
    amortYears = 25,
    termYears = 1,
    cYr = 2,
    loanCategory = 'consumer' // 'consumer' | 'commercial-small' | 'commercial-mid' | 'commercial-large'
  }) {
    const face = Math.max(1, Number(faceValue));
    const fees = Math.max(0, Math.min(face - 1, Number(feesDeducted)));
    const netProceeds = face - fees;
    const nAmort = Math.max(1, Number(amortYears)) * 12;
    const nTerm = Math.max(1, Math.min(Number(amortYears), Number(termYears))) * 12;

    const contractPmt = Math.abs(solveTVM('PMT', { n: nAmort, iYr: contractRatePct, pv: face, fv: 0, cYr, pYr: 12 }));
    const termOsb = Math.abs(solveTVM('FV', { n: nTerm, iYr: contractRatePct, pv: face, pmt: -contractPmt, cYr, pYr: 12 }));

    // Solve effective nominal rate j2 on netProceeds received by borrower
    const effectiveJ2Pct = solveTVM('IYR', {
      n: nTerm,
      pv: netProceeds,
      pmt: -contractPmt,
      fv: -termOsb,
      cYr: 2,
      pYr: 12
    });
    const effectiveJ12Pct = solveTVM('IYR', {
      n: nTerm,
      pv: netProceeds,
      pmt: -contractPmt,
      fv: -termOsb,
      cYr: 12,
      pYr: 12
    });
    const effectiveEarPct = nominalToEar(effectiveJ2Pct, 2) * 100;

    // Criminal Code s. 347 (eff. Jan 1, 2025: 35% actuarial APR on statutorily defined credit advanced;
    // conditional commercial-loan non-application rules under SOR/2024-114: 48% APR for >$10K-$500K, exempt >$500K).
    // Educational flag only — actual legal compliance depends on statutory exclusions from "interest"
    // (official public fees, permitted insurance charges) and exact actuarial APR computation.
    let s347LimitPct = 35;
    let s347Status = 'Within Illustrative Threshold';
    let s347Flagged = false;
    let s347Note = 'Illustrative educational flag (not legal advice): Criminal Code s. 347 sets a 35% criminal rate defined as APR calculated under generally accepted actuarial practices on statutorily defined credit advanced (excluding official public fees and permitted insurance charges).';

    if (loanCategory === 'commercial-mid') {
      s347LimitPct = 48;
      s347Note = 'Illustrative educational flag (not legal advice): Under SOR/2024-114 conditional commercial-loan rules, non-individual business loans > $10,000 up to $500,000 are subject to a 48% actuarial APR cap on credit advanced.';
    } else if (loanCategory === 'commercial-large') {
      s347LimitPct = null;
      s347Note = 'Illustrative educational flag (not legal advice): Under SOR/2024-114 conditional commercial-loan rules, qualifying commercial loans above $500,000 are exempt from the s. 347 criminal rate cap.';
    } else if (loanCategory === 'commercial-small') {
      s347LimitPct = 35;
      s347Note = 'Illustrative educational flag (not legal advice): Commercial loans of $10,000 or less remain subject to the 35% actuarial APR cap under s. 347 / SOR/2024-114.';
    }

    if (s347LimitPct !== null) {
      if (effectiveJ12Pct > s347LimitPct) {
        s347Status = 'Illustrative Flag: Exceeds ' + s347LimitPct + '% APR Threshold';
        s347Flagged = true;
      } else if (effectiveJ12Pct > s347LimitPct - 5) {
        s347Status = 'Illustrative Caution: Near ' + s347LimitPct + '% APR Threshold';
      }
    } else {
      s347Status = 'Conditional Commercial Exemption (> $500K)';
    }

    return {
      faceValue: face,
      feesDeducted: fees,
      netProceeds,
      contractPmt,
      termOsb,
      effectiveJ2Pct,
      effectiveJ12Pct,
      effectiveEarPct,
      s347LimitPct,
      s347Status,
      s347Flagged,
      s347Note
    };
  }

  /**
   * Vendor Take-Back (VTB) / Assumable Mortgage Market Value Adjustment
   */
  function calcVtbMarketValue({
    nominalPrice,
    downPayment,
    vtbRatePct,
    marketRatePct,
    amortYears = 25,
    termYears = 5,
    cYr = 2
  }) {
    const price = Math.max(0, Number(nominalPrice));
    const down = Math.max(0, Math.min(price, Number(downPayment)));
    const vtbFace = price - down;
    const nAmort = Math.max(1, Number(amortYears)) * 12;
    const nTerm = Math.max(1, Math.min(Number(amortYears), Number(termYears))) * 12;

    const vtbPmt = vtbFace > 0
      ? Math.abs(solveTVM('PMT', { n: nAmort, iYr: vtbRatePct, pv: vtbFace, fv: 0, cYr, pYr: 12 }))
      : 0;
    const vtbTermOsb = vtbFace > 0
      ? Math.abs(solveTVM('FV', { n: nTerm, iYr: vtbRatePct, pv: vtbFace, pmt: -vtbPmt, cYr, pYr: 12 }))
      : 0;

    // Discount contract PMT & OSB at current market rate
    const vtbMarketValue = vtbFace > 0
      ? Math.abs(solveTVM('PV', { n: nTerm, iYr: marketRatePct, pmt: -vtbPmt, fv: -vtbTermOsb, cYr, pYr: 12 }))
      : 0;

    const financingPremium = vtbFace - vtbMarketValue;
    const cashEquivalentPrice = down + vtbMarketValue;

    return {
      nominalPrice: price,
      downPayment: down,
      vtbFace,
      vtbPmt,
      vtbTermOsb,
      vtbMarketValue,
      financingPremium,
      cashEquivalentPrice
    };
  }

  /**
   * BC Land Title Priority Waterfall Calculator
   */
  function calcPriorityWaterfall(saleProceeds, charges) {
    let remaining = Math.max(0, Number(saleProceeds));
    const allocations = charges.map((c) => {
      const claim = Math.max(0, Number(c.amount));
      const paid = Math.min(remaining, claim);
      const shortfall = claim - paid;
      remaining = Math.max(0, remaining - paid);
      return {
        ...c,
        claim,
        paid,
        shortfall,
        status: shortfall <= 0.01 ? 'Paid in Full' : (paid > 0 ? 'Partial Recovery' : 'Wiped Out (Deficiency)')
      };
    });
    return {
      saleProceeds: Math.max(0, Number(saleProceeds)),
      allocations,
      borrowerSurplus: remaining
    };
  }

  const BCMath = {
    round2,
    nominalToEar,
    earToNominal,
    periodicRate,
    periodicToNominal,
    tvmResidual,
    solveTVM,
    calcAmortRange,
    buildMortgageSchedule,
    calcMinimumDownPayment,
    calcCmhcPremium,
    calcBcPtt,
    calcResidentialQualification,
    calcCommercialUnderwriting,
    calcRefinanceBreakEven,
    calcEffectiveCostWithFees,
    calcVtbMarketValue,
    calcPriorityWaterfall
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = BCMath;
  }
  root.BCMath = BCMath;
})(typeof globalThis !== 'undefined' ? globalThis : window);
