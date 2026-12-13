function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === '';
}

function validateDepositInput(raw = {}) {
  const errors = {};
  const values = {};

  // 1. initialAmount (>= 0)
  if (isBlank(raw.initialAmount)) {
    errors.initialAmount = 'Initial amount is required.';
  } else {
    const num = Number(raw.initialAmount);
    if (!Number.isFinite(num) || num < 0 || num > 1_000_000_000) {
      errors.initialAmount = 'Initial amount must be between 0 and 1,000,000,000.';
    } else {
      values.initialAmount = num;
    }
  }

  // 2. monthlyTopUp (>= 0)
  if (isBlank(raw.monthlyTopUp)) {
    errors.monthlyTopUp = 'Monthly top-up is required.';
  } else {
    const num = Number(raw.monthlyTopUp);
    if (!Number.isFinite(num) || num < 0 || num > 100_000_000) {
      errors.monthlyTopUp = 'Monthly top-up must be between 0 and 100,000,000.';
    } else {
      values.monthlyTopUp = num;
    }
  }

  // 3. annualRate (0 - 100%)
  if (isBlank(raw.annualRate)) {
    errors.annualRate = 'Annual rate is required.';
  } else {
    const num = Number(raw.annualRate);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      errors.annualRate = 'Annual rate must be between 0 and 100%.';
    } else {
      values.annualRate = num;
    }
  }

  // 4. months (integer 1 - 360)
  if (isBlank(raw.months)) {
    errors.months = 'Months is required.';
  } else {
    const num = Number(raw.months);
    if (!Number.isInteger(num) || num < 1 || num > 360) {
      errors.months = 'Months must be a whole number between 1 and 360.';
    } else {
      values.months = num;
    }
  }

  // 5. capitalization ('monthly' or 'none')
  if (raw.capitalization !== 'monthly' && raw.capitalization !== 'none') {
    errors.capitalization = 'Capitalization must be "monthly" or "none".';
  } else {
    values.capitalization = raw.capitalization;
  }

  return {
    ok: Object.keys(errors).length === 0,
    values,
    errors
  };
}

module.exports = { validateDepositInput };