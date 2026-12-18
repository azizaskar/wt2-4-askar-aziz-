function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === '';
}

function validate(schema) {
  return (req, res, next) => {
    const raw = req.body || {};
    const errors = {};
    const clean = {};

    for (const [field, rules] of Object.entries(schema)) {
      const val = raw[field];

      if (isBlank(val)) {
        if (rules.required) {
          errors[field] = `${field} is required.`;
        } else {
          clean[field] = rules.default !== undefined ? rules.default : '';
        }
        continue;
      }

      const str = String(val).trim();

      if (rules.type === 'number' || rules.type === 'integer') {
        const num = Number(str);
        const validType = rules.type === 'integer' ? Number.isInteger(num) : Number.isFinite(num);
        if (!validType) {
          errors[field] = `${field} must be a valid ${rules.type}.`;
          continue;
        }
        if (rules.min !== undefined && num < rules.min) {
          errors[field] = `${field} must be at least ${rules.min}.`;
          continue;
        }
        if (rules.max !== undefined && num > rules.max) {
          errors[field] = `${field} must be at most ${rules.max}.`;
          continue;
        }
        if (rules.decimals !== undefined) {
          const parts = str.split('.');
          if (parts[1] && parts[1].length > rules.decimals) {
            errors[field] = `${field} can have at most ${rules.decimals} decimal places.`;
            continue;
          }
        }
        clean[field] = num;
      } else if (rules.type === 'date') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(str) || Number.isNaN(Date.parse(str))) {
          errors[field] = `${field} must be a valid YYYY-MM-DD date.`;
          continue;
        }
        clean[field] = str;
      } else if (rules.type === 'enum') {
        if (!rules.values.includes(str)) {
          errors[field] = `${field} must be one of: ${rules.values.join(', ')}.`;
          continue;
        }
        clean[field] = str;
      } else {
        // string
        const normalized = rules.uppercase ? str.toUpperCase() : str;
        if (rules.min !== undefined && normalized.length < rules.min) {
          errors[field] = `${field} must be at least ${rules.min} characters.`;
          continue;
        }
        if (rules.max !== undefined && normalized.length > rules.max) {
          errors[field] = `${field} must be at most ${rules.max} characters.`;
          continue;
        }
        if (rules.pattern && !rules.pattern.test(normalized)) {
          errors[field] = rules.patternMessage || `${field} format is invalid.`;
          continue;
        }
        clean[field] = normalized;
      }
    }

    if (Object.keys(errors).length > 0) {
      const err = new Error('ValidationError');
      err.name = 'ValidationError';
      err.status = 400;
      err.details = errors;
      return next(err);
    }

    req.validated = clean;
    next();
  };
}

module.exports = validate;
