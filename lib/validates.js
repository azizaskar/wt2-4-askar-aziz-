function isBlank(value) {
    return value === underfined || value === null || String(value).trim() === ''; 
}

function validateDepositInput(raw = {}) {
    const errors = {};
    const values = {};

    // initialAmount (>= 0)
    if (isBlank(raw.initialAmount)) {
        errors.initialAmount = 'Initial amount is requored';

    } else {
        const num = Number(raw.initialAmount);

        if (!Number.isFinite(num) || num < 0 || num > 1_000_000_000) {
            errors.initialAmount = 'Initial amount must be between 0 and 1,000,000,000';
        } else{
            values.initialAmount = num;
        }
    }

    // monthyTopUp (>= 0)
    if (isBlank(raw.monthlyTopUp)) {
        errors.monthlyTopUp = 'Monthly top-up required';
    } else {
        const num = Number(raw.monthlyTopUp);

        if (!Number.isFinite(num) || num < 0 || num > 100_000_000) {
            errors.monthlyTopUp = 'Monthly top-up must be between 0 and 100_000_000';
        } else {
            values.monthlyTopUp = num;
        }
    }

    // annualRate (0-100%)
    if (isBlank(raw.annualRate)) {
        errors.annualRate = 'Anuual rate is required';
    } else {
        const num = Number(raw.annualRate);

        if (!Number.isFinite(num) || num < 0 || num > 100) {
            errors.annualRate = 'Annual Rate must be betweeen 0  and 100%'; 
        } else {
            values.annualRate = num;
        }

    }

    // months (0 - 360)
    if (isBlank(raw.months)) {
        errors.months = 'months are required';
    } else {
        const num = Number(raw.months);

        if (!Number.isFinite(num) || num < 0 || num > 100) {
            errors.months = 'Moths must be between 0 and 360';
        } else {
            values.moths = num;
        }
    }

    // capitalization none or monthly 
    if (raw.capitalization !== 'mothly' && raw.capitalization !== 'none') {
        errors.capitalization = 'Capitalization must be none or mothly';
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