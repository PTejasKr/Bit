(() => {
  'use strict';
  const { categories, isDate } = window.bitWallet;
  const { normalize } = window.bitAssistant;
  const aliases = { groceries: 'Food', transport: 'Travel', utilities: 'Bills' };
  const spending = /\b(?:how much (?:have i spent|did i spend|spent|did i pay|have i paid)|(?:what|where) did i spend|what (?:was|is) my (?:spending|spend)|(?:my|total) (?:spending|expenses)|(?:show|list)(?: me)? (?:my )?(?:expenses|spending|transactions)|spent on)\b/i;
  const regionalSpending = {
    'hi-IN': /(?:कितन[ाेी].*(?:खर्च|दिए|दिया)|(?:खर्च|दिए|दिया).*कितन[ाेी])/u,
    'mr-IN': /(?:किती.*(?:खर्च|दिले)|(?:खर्च|दिले).*किती)/u,
    'mwr-IN': /(?:कितण|घणो|घणी).*(?:खरच|खर्च)|(?:खरच|खर्च).*(?:कितण|घणो|घणी)/u,
    'bn-IN': /(?:কত.*(?:খরচ|ব্যয়)|(?:খরচ|ব্যয়).*কত)/u,
    'gu-IN': /(?:કેટલ.*(?:ખર્ચ|ચૂકવ)|(?:ખર્ચ|ચૂકવ).*કેટલ)/u,
    'te-IN': /(?:ఎంత.*(?:ఖర్చు|చెల్లిం)|(?:ఖర్చు|చెల్లిం).*ఎంత)/u,
  };
  const dates = {
    today: /\btoday\b|आज|আজ|આજે|ఈ రోజు/u,
    yesterday: /\byesterday\b|काल|कल|গতকাল|ગઈકાલે|నిన్న/u,
    month: /\bthis month\b|इस महीने|या महिन्यात|এই মাসে|આ મહિને|ఈ నెల/u,
    lastMonth: /\b(?:last|previous) month\b|पिछले महीने|गेल्या महिन्यात|গত মাসে|ગયા મહિને|గత నెల/u,
    week: /\bthis week\b|इस हफ्ते|या आठवड्यात|এই সপ্তাহে|આ અઠવાડિયે|ఈ వారం/u,
    lastWeek: /\blast week\b|पिछले हफ्ते|गेल्या आठवड्यात|গত সপ্তাহে|ગયા અઠવાડિયે|గత వారం/u,
    all: /\b(?:all[- ]time|overall|ever)\b/u,
  };
  const unsupportedDate = /\b(?:year|weekly|monthly|week|month|days?|weeks|months|since|until|before|after|between|from \d|last|previous|ago|weekend|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;

  function stem(value) {
    return normalize(value).toLocaleLowerCase('en-IN').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  }

  function shift(day, days, months = 0) {
    const result = new Date(day + 'T00:00:00Z');
    result.setUTCMonth(result.getUTCMonth() + months);
    result.setUTCDate(result.getUTCDate() + days);
    return result.toISOString().slice(0, 10);
  }

  function dateRange(text, today) {
    const dateTokens = [...text.matchAll(/\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/g)];
    const periods = Object.entries(dates).filter(([, pattern]) => pattern.test(text));
    if (dateTokens.length > 1 || periods.length > 1 || (dateTokens.length && periods.length)) return null;
    if (dateTokens.length) {
      const date = dateTokens[0][0];
      return isDate(date) ? { start: date, end: date, timeText: date } : null;
    }
    const month = today.slice(0, 7) + '-01';
    if (!periods.length) {
      return { start: month, end: today, implicit: true, timeText: '' };
    }
    const [[period, pattern]] = periods;
    const timeText = text.match(pattern)[0];
    if (period === 'today') return { start: today, end: today, timeText };
    if (period === 'yesterday') {
      const day = shift(today, -1);
      return { start: day, end: day, timeText };
    }
    if (period === 'all') return { start: '', end: today, timeText };
    if (period === 'lastMonth') return { start: shift(month, 0, -1), end: shift(month, -1), timeText };
    if (period === 'month') return { start: month, end: today, timeText };
    const weekday = new Date(today + 'T00:00:00Z').getUTCDay();
    const monday = shift(today, -((weekday + 6) % 7));
    if (period === 'lastWeek') return { start: shift(monday, -7), end: shift(monday, -1), timeText };
    return { start: monday, end: today, timeText };
  }

  function query(raw, entries, today, language = 'en-IN') {
    const text = normalize(raw).toLocaleLowerCase('en-IN');
    const english = text.match(spending);
    const local = text.match(regionalSpending[language] || regionalSpending['hi-IN']);
    if (!english && !local) return null;
    const range = dateRange(text, today);
    if (!range) return { unsupported: 'time' };
    const subjectText = range.timeText ? text.replace(range.timeText, ' ') : text;
    const remainder = subjectText.replace(spending, ' ');
    if (unsupportedDate.test(remainder)) return { unsupported: 'time' };
    const subject = english && remainder.match(/\b(?:on|at|for|with)\s+(.+?)[?!.]*$/u)?.[1].trim();
    const queryName = stem(subject || (!english ? subjectText : ''));
    const category = categories.find(name => stem(name) === queryName) || aliases[queryName];
    let merchant;
    if (!category && queryName) {
      const names = [...new Set(entries.map(row => stem(row.merchant)).filter(Boolean))];
      if (subject) {
        merchant = queryName;
      } else {
        const matches = names.filter(name => ` ${queryName} `.includes(` ${name} `));
        merchant = matches.length === 1 ? matches[0] : null;
        if (!merchant) return { unsupported: 'subject' };
      }
    }
    if (english && !subject && remainder.replace(/\b(?:in|on|for|during|so far|to date|again|please)\b|[?.!\s]/g, '')) {
      return { unsupported: 'subject' };
    }
    const rows = entries.filter(row => row.date >= range.start && row.date <= range.end && (
      category ? row.category === category : !merchant || stem(row.merchant) === merchant
    )).sort((a, b) => b.date.localeCompare(a.date));
    return {
      label: category || rows[0]?.merchant && merchant && rows[0].merchant || subject || '',
      amountPaise: rows.reduce((sum, row) => sum + row.amountPaise, 0),
      rows, start: range.start, end: range.end,
      list: /\b(?:show|list)\b/i.test(text),
    };
  }

  const words = {
    'en-IN': ['Recorded spending', 'No matching expenses', 'Entries', 'All dates through'],
    'hi-IN': ['दर्ज खर्च', 'कोई खर्च नहीं मिला', 'लेनदेन', 'इस तारीख तक'],
    'mr-IN': ['नोंदवलेला खर्च', 'जुळणारा खर्च सापडला नाही', 'व्यवहार', 'या तारखेपर्यंत'],
    'mwr-IN': ['दरज खरच', 'कोई खरच कोनी मिल्यो', 'लेन-देन', 'इण तारीख तांई'],
    'bn-IN': ['নথিভুক্ত খরচ', 'কোনও খরচ মেলেনি', 'লেনদেন', 'এই তারিখ পর্যন্ত'],
    'gu-IN': ['નોંધાયેલ ખર્ચ', 'મેળ ખાતો ખર્ચ મળ્યો નથી', 'વ્યવહારો', 'આ તારીખ સુધી'],
    'te-IN': ['నమోదైన ఖర్చు', 'సరిపోలే ఖర్చులు లేవు', 'లావాదేవీలు', 'ఈ తేదీ వరకు'],
  };

  function reply(result, language, money) {
    const [spent, empty, entries, through] = words[language] || words['en-IN'];
    const range = !result.start ? `${through} ${result.end}` : result.start === result.end
      ? result.end : `${result.start} – ${result.end}`;
    const label = result.label ? `${result.label} · ` : '';
    const lines = [`${label}${result.rows.length ? spent : empty}: ${money(result.amountPaise)}`,
      `${range} · ${entries}: ${result.rows.length}`];
    if (result.list) {
      lines.push(...result.rows.slice(0, 5).map(row => `${row.date} · ${row.merchant} · ${money(row.amountPaise)}`));
    }
    return lines.join('\n');
  }

  window.bitLedger = { query, reply };
})();
