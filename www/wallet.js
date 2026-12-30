(() => {
  'use strict';

  const categories = ['Food', 'Travel', 'Bills', 'Auto & Home', 'Rent', 'Shopping', 'Transfers'];
  const maxAmount = 10 ** 12;
  const maxFileSize = 5 * 1024 * 1024;
  const marker = 'bit-wallet';
  const isAmount = value => Number.isSafeInteger(value) && value > 0 && value <= maxAmount;
  const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

  function withoutSamples(entries) {
    return entries.filter(entry => !['seed-1', 'seed-2'].includes(entry.id));
  }

  function validate(data) {
    if (!data || !isAmount(data.monthlyBudgetPaise) || !Array.isArray(data.entries)) {
      throw new Error('Invalid Bit wallet');
    }
    const ids = new Set();
    const entries = withoutSamples(data.entries.map(row => {
      if (!row || typeof row.id !== 'string' || !row.id.trim() || row.id.length > 100 || ids.has(row.id)
        || typeof row.merchant !== 'string' || !row.merchant.trim() || row.merchant.length > 80
        || !categories.includes(row.category) || !isAmount(row.amountPaise) || !isDate(row.date)) {
        throw new Error('Invalid transaction in Bit wallet');
      }
      ids.add(row.id);
      const { id, merchant, category, amountPaise, date } = row;
      return { id, merchant, category, amountPaise, date };
    }));
    return { monthlyBudgetPaise: data.monthlyBudgetPaise, entries };
  }

  function backup(data) {
    const text = JSON.stringify({ format: marker, version: 1, ...validate(data) }, null, 2);
    if (new TextEncoder().encode(text).length > maxFileSize) throw new Error('Bit backup is too large');
    return text;
  }

  function restore(text) {
    if (new TextEncoder().encode(text).length > maxFileSize) throw new Error('Bit backup is too large');
    const data = JSON.parse(text);
    if (data?.format !== marker || data.version !== 1) throw new Error('Unsupported Bit backup');
    return validate(data);
  }

  const api = { categories, isDate, maxFileSize, withoutSamples, backup, restore };
  if (typeof module !== 'undefined') module.exports = api;
  else window.bitWallet = api;
})();
