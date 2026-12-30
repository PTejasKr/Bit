(() => {
  const languages = [
    ['auto', 'Auto-detect'], ['en-IN', 'English'], ['hi-IN', 'हिन्दी · Hindi'],
    ['mr-IN', 'मराठी · Marathi'], ['mwr-IN', 'मारवाड़ी · Marwari'], ['bn-IN', 'বাংলা · Bengali'],
    ['gu-IN', 'ગુજરાતી · Gujarati'], ['te-IN', 'తెలుగు · Telugu'], ['ta-IN', 'தமிழ் · Tamil'],
    ['kn-IN', 'ಕನ್ನಡ · Kannada'], ['ml-IN', 'മലയാളം · Malayalam'], ['pa-IN', 'ਪੰਜਾਬੀ · Punjabi'],
    ['or-IN', 'ଓଡ଼ିଆ · Odia'], ['as-IN', 'অসমীয়া · Assamese'], ['ur-IN', 'اردو · Urdu'],
    ['ne-IN', 'नेपाली · Nepali'], ['kok-IN', 'कोंकणी · Konkani'], ['ks-IN', 'कॉशुर · Kashmiri'],
    ['sd-IN', 'سنڌي · Sindhi'], ['sa-IN', 'संस्कृतम् · Sanskrit'], ['sat-IN', 'ᱥᱟᱱᱛᱟᱲᱤ · Santali'],
    ['mni-IN', 'Manipuri'], ['brx-IN', 'बड़ो · Bodo'], ['mai-IN', 'मैथिली · Maithili'], ['doi-IN', 'डोगरी · Dogri'],
  ];
  const digitStarts = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6,
    0x0c66, 0x0ce6, 0x0d66, 0x1c50, 0xff10];
  const languageName = code => languages.find(([id]) => id === code)?.[1] || 'Auto-detect';
  const speechLanguage = code => code === 'mwr-IN' || !languages.some(([id]) => id === code) ? 'auto' : code;

  function digits(text) {
    return String(text).replace(/\p{Nd}/gu, digit => {
      const value = digit.codePointAt(0);
      const start = digitStarts.find(zero => value >= zero && value <= zero + 9);
      return start === undefined ? digit : String(value - start);
    });
  }

  function cleanTranscript(text) {
    // Only remove standalone hesitation sounds, never articles, names or negation.
    return text.trim().replace(/^(?:(?:u+h+m*|u+m+|हम्म+|अम्+)[,،…]\s+)+/iu, '');
  }

  function normalize(text) {
    return digits(text).normalize('NFC').trim().replace(/\s+/g, ' ');
  }

  function routeFor(text) {
    const command = normalize(text).replace(/[.।!]+$/, '').toLowerCase();
    const routes = {
      budget: /^(?:open|show) (?:my )?budget$|^(?:बजट खोलो|बजट दिखाओ|बजट दाखवा|বাজেট দেখাও|બજેટ બતાવો|బడ్జెట్ చూపించు)$/u,
      bills: /^(?:open|show) (?:bill check|bills?)$|^(?:बिल जाँच खोलो|बिल दाखवा|বিল দেখাও|બિલ બતાવો|బిల్లు చూపించు)$/u,
      split: /^open (?:split|split a bill)$|^(?:बिल बाँटो|बिल वाटा|বিল ভাগ করো|બિલ વહેંચો|బిల్లు పంచు)$/u,
      settings: /^open settings$|^(?:सेटिंग्स खोलो|सेटिंग्ज उघडा|সেটিংস খোলো|સેટિંગ્સ ખોલો|సెట్టింగ్స్ తెరువు)$/u,
    };
    return Object.keys(routes).find(route => routes[route].test(command));
  }

  const ledgerWords = {
    'en-IN': ['Monthly budget', 'Spent', 'Left to spend', 'Over budget'],
    'hi-IN': ['मासिक बजट', 'खर्च', 'खर्च के लिए बाकी', 'बजट से अधिक'],
    'mr-IN': ['मासिक बजेट', 'खर्च', 'खर्चासाठी उरलेले', 'बजेटपेक्षा जास्त खर्च'],
    'mwr-IN': ['महीने रो बजट', 'खरच', 'बाकी रकम', 'बजट सूं घणो खरच'],
    'bn-IN': ['মাসিক বাজেট', 'খরচ', 'বাকি', 'বাজেটের বেশি'],
    'gu-IN': ['માસિક બજેટ', 'ખર્ચ', 'બાકી', 'બજેટથી વધુ ખર્ચ'],
    'te-IN': ['నెలవారీ బడ్జెట్', 'ఖర్చు', 'మిగిలిన మొత్తం', 'బడ్జెట్‌కు మించి'],
  };

  function languageOf(text, choice, uiLanguage) {
    if (choice !== 'auto') return choice;
    if (/[\u0980-\u09ff]/u.test(text)) return 'bn-IN';
    if (/[\u0a80-\u0aff]/u.test(text)) return 'gu-IN';
    if (/[\u0c00-\u0c7f]/u.test(text)) return 'te-IN';
    if (/[\u0b80-\u0bff]/u.test(text)) return 'ta-IN';
    if (/[\u0c80-\u0cff]/u.test(text)) return 'kn-IN';
    if (/[\u0d00-\u0d7f]/u.test(text)) return 'ml-IN';
    if (/[\u0a00-\u0a7f]/u.test(text)) return 'pa-IN';
    if (/[\u0b00-\u0b7f]/u.test(text)) return 'or-IN';
    if (/[\u0600-\u06ff]/u.test(text)) return 'ur-IN';
    if (/माझ|किती|झाल|उरल|दाखव|उघड/u.test(text)) return 'mr-IN';
    if (/[\u0900-\u097f]/u.test(text)) return 'hi-IN';
    return uiLanguage === 'hi-IN' && !/[a-z]/i.test(text) ? uiLanguage : 'en-IN';
  }

  function isBudgetQuestion(text) {
    return /^(?:briefing|daily briefing|(?:what(?: is|'s)|how much(?: money)? is) left(?: this month| to spend)?|what(?: is|'s) my budget|how much (?:have i spent|did i spend)(?: this month)?)[?.!]?$/i.test(text)
      || /^(?:कितना खर्च हुआ|कितना बाकी है|किती खर्च झाला|किती उरले|কত খরচ হয়েছে|কত বাকি|કેટલો ખર્ચ થયો|કેટલું બાકી છે|ఎంత ఖర్చు చేశాను|ఎంత మిగిలింది)[?।]?$/u.test(text);
  }

  function spendingCategory(text) {
    const match = normalize(text).match(/^(?:how much (?:have i spent|did i spend)|what did i spend) (?:on|for) (.+?)(?: this month)?[?.!]?$/i);
    if (!match) return null;
    const aliases = {
      food: 'Food', groceries: 'Food', travel: 'Travel', transport: 'Travel', bills: 'Bills',
      'auto & home': 'Auto & Home', rent: 'Rent', shopping: 'Shopping', transfers: 'Transfers',
    };
    return aliases[match[1].toLowerCase()] || null;
  }

  function expenseFields(text) {
    const clean = normalize(text);
    if (/[?？]|नहीं|नको|নয়|নয়|नइ|નહીં|లేదు/u.test(clean)) return null;
    const english = clean.match(/^(?:(?:please )?(?:log|record|add)(?: an? expense of)?|(?:i )?(?:spent|paid))\s*(?:₹|inr\s*|rs\.?\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s+(?:on|at|for|to)\s+(.{2,64}?)\.?$/iu);
    if (english && !/\b(?:not|maybe|or)\b/i.test(english[2])) return { merchant: english[2], amount: english[1] };
    const patterns = [
      /^(.{2,64}?)\s+(?:पर|में|वर|मां)\s+₹?\s*(\d[\d,]*(?:\.\d{1,2})?)\s+(?:(?:रुपये|रुपए|रुपया|रुपयांचा)\s+)?(?:खर्च|खरच)\s+(?:किए|किया|केले|कर्या|झाले)[।.!]?$/u,
      /^(.{2,64}?)(?:তে|এ|\s+জন্য)\s+(\d[\d,]*(?:\.\d{1,2})?)\s+রুপি\s+খরচ\s+করেছি[।.!]?$/u,
      /^(.{2,64}?)\s+(?:પર|માટે)\s+(\d[\d,]*(?:\.\d{1,2})?)\s+રૂપિયા\s+ખર્ચ\s+કર્યા[.!]?$/u,
      /^(.{2,64}?)\s+(?:లో|కు|కోసం)\s+(\d[\d,]*(?:\.\d{1,2})?)\s+రూపాయలు\s+ఖర్చు\s+చేశాను[.!]?$/u,
    ];
    for (const pattern of patterns) {
      const match = clean.match(pattern);
      if (match) return { merchant: match[1], amount: match[2] };
    }
    return null;
  }

  function ledgerReply(snapshot, language, formatMoney) {
    const words = ledgerWords[language] || ledgerWords['en-IN'];
    return [
      `${words[0]}: ${formatMoney(snapshot.limit)}`, `${words[1]}: ${formatMoney(snapshot.spent)}`,
      `${words[snapshot.left < 0 ? 3 : 2]}: ${formatMoney(Math.abs(snapshot.left))}`,
    ].join('\n');
  }

  async function readChatStream(response, onText) {
    if (!response.headers.get('content-type')?.includes('text/event-stream') || !response.body) {
      const payload = await response.json();
      return payload.choices?.[0]?.message?.content?.trim() || '';
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    let remaining = '';
    const consume = row => {
      if (!row.startsWith('data:')) return;
      const data = row.slice(5).trim();
      if (data === '[DONE]') return true;
      if (!data) return;
      const event = JSON.parse(data);
      if (event.error) throw new Error('Chat stream failed');
      const fragment = event.choices?.[0]?.delta?.content;
      if (typeof fragment === 'string' && fragment) {
        text += fragment;
        onText(text);
      }
    };
    try {
      while (true) {
        const { value, done } = await reader.read();
        remaining += decoder.decode(value, { stream: !done });
        const lines = remaining.split(/\r?\n/);
        remaining = lines.pop();
        for (const line of lines) if (consume(line)) return text.trim();
        if (done) {
          consume(remaining);
          return text.trim();
        }
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  window.bitAssistant = { languages, languageName, speechLanguage, digits, cleanTranscript, normalize,
    routeFor, languageOf, isBudgetQuestion, spendingCategory, expenseFields, ledgerReply, readChatStream };
})();
