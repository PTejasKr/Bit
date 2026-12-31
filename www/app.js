/* bit — Complete offline-first money AI assistant for Android (integer paise math). */
(function () {
  "use strict";

  const STORE_KEY = "bit.wallet.v1";
  const assistant = window.bitAssistant;
  const wallet = window.bitWallet;
  const ledger = window.bitLedger;
  const SARVAM_BASE = "https://api.sarvam.ai";
  const CATEGORIES = wallet.categories;
  const capacitor = window.Capacitor;
  const nativeData = capacitor?.isPluginAvailable?.("BitData") ? capacitor.Plugins.BitData : null;
  let secureKeyLoaded = false;

  const FONT_KEY = "bit.font.v1";
  const defaultState = () => ({
    lang: "en-IN",
    assistantLanguage: "auto",
    persona: "calm",
    monthlyBudgetPaise: 3000000,
    apiKey: "",
    entries: [],
    splits: [],
    splitMembers: [],
    alternatives: [],
    whatsappGroup: "",
    keepLastSynced: "",
    googleAccount: null,
    googleClientId: "",
    bankNumbers: "",
    bankAutoLog: true,
    messages: [],
  });

  function todayISO() {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
  }

  function loadState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (!parsed) return defaultState();
      return { ...defaultState(), ...parsed, entries: wallet.withoutSamples(parsed.entries || []) };
    } catch {
      return defaultState();
    }
  }

  function saveState(next = state) {
    const { apiKey, ...data } = next;
    const messages = data.messages
      .filter(message => !message.pending)
      .map(({ imageUrl, logExpenseAction, ...rest }) => rest);
    localStorage.setItem(STORE_KEY, JSON.stringify({ ...data, messages, ...(!secureKeyLoaded && { apiKey }) }));
  }

  let state = loadState();
  let viewingChat = state.messages.length > 0;
  let activeVoice = null;
  let pendingAttachment = null;
  let lastReplyLanguage = state.messages.slice().reverse().find(message => message.replyLanguage)?.replyLanguage || state.lang;
  let lastBotText = state.messages.slice().reverse().find(message => message.role === "bot" && !message.error)?.text || "";
  let lastRemovedExpense = null;
  let historyOffset = 0;

  const $ = (id) => document.getElementById(id);
  const t = (en, hi) => (state.lang === "hi-IN" ? hi : en);

  function updateState(next) {
    try {
      saveState(next);
      state = next;
      return true;
    } catch {
      toast(t("Bit could not save on this device. Your records are unchanged.", "Bit सहेज नहीं सका। आपके रिकॉर्ड पहले जैसे हैं।"));
      return false;
    }
  }

  const nativeKeyReady = nativeData ? (async () => {
    try {
      const { value } = await nativeData.readKey();
      if (!value && state.apiKey) await nativeData.storeKey({ value: state.apiKey });
      if (!state.apiKey || value) state.apiKey = value;
      secureKeyLoaded = true;
      saveState();
      renderHeaderAndHero();
    } catch {
      // A key read failure must leave the user's records available offline.
    }
  })() : Promise.resolve();

  async function changeKey(value) {
    await nativeKeyReady;
    if (nativeData) {
      try {
        await nativeData.storeKey({ value });
        secureKeyLoaded = true;
      } catch {
        toast(t("Could not save the key on this device.", "इस डिवाइस पर कुंजी सहेजी नहीं जा सकी।"));
        return false;
      }
    }
    return updateState({ ...state, apiKey: value });
  }

  function toPaise(raw) {
    const input = assistant.digits(raw ?? "").trim();
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(input)) return null;
    const clean = input.replace(/,/g, "");
    const [whole, frac = ""] = clean.split(".");
    const val = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
    return Number.isSafeInteger(val) && val <= 10 ** 12 ? val : null;
  }

  function money(paise) {
    const neg = paise < 0;
    const abs = Math.abs(paise);
    const whole = Math.floor(abs / 100);
    const frac = abs % 100;
    return `${neg ? "−" : ""}₹${whole.toLocaleString("en-IN")}${frac ? "." + String(frac).padStart(2, "0") : ""}`;
  }

  function spentThisMonth() {
    const month = todayISO().slice(0, 7);
    return state.entries
      .filter((row) => String(row.date || "").startsWith(month))
      .reduce((sum, row) => sum + row.amountPaise, 0);
  }

  function budgetSnapshot() {
    const limit = state.monthlyBudgetPaise;
    const spent = spentThisMonth();
    const used = spent / Math.max(1, limit) * 100;
    return { limit, spent, left: limit - spent, used, fill: Math.min(100, used) };
  }

  function summarizeUsage(used) {
    const percent = new Intl.NumberFormat(state.lang, { maximumFractionDigits: 1 }).format(used);
    return `${percent}% ${t("used", "खर्च")}`;
  }

  function setMeter(meter, fill, used) {
    meter.setAttribute("aria-label", t("Budget used", "बजट खर्च"));
    meter.setAttribute("aria-valuenow", String(fill));
    meter.setAttribute("aria-valuetext", summarizeUsage(used));
    meter.firstElementChild.style.width = `${fill}%`;
  }

  function toast(msg) {
    const el = $("toast");
    const sheet = $("sheet");
    const host = sheet.open ? $("sheet") : document.body;
    if (el.parentElement !== host) host.append(el);
    el.classList.toggle("sheet-toast", sheet.open);
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => {
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, String(v));
    });
    children.forEach((child) => {
      if (child != null) node.append(typeof child === "string" ? document.createTextNode(child) : child);
    });
    return node;
  }

  function categorize(merchant) {
    const m = merchant.toLowerCase();
    if (/swiggy|zomato|cafe|coffee|tea|lunch|dinner|food|blinkit|zepto/.test(m)) return "Food";
    if (/uber|ola|rapido|metro|bus|petrol|fuel|train/.test(m)) return "Travel";
    if (/jio|airtel|bescom|electric|wifi|broadband|netflix|hotstar|bill/.test(m)) return "Bills";
    if (/rent|\bpg\b|hostel/.test(m)) return "Rent";
    if (/service|activa|repair|hardware|mechanic/.test(m)) return "Auto & Home";
    if (/amazon|flipkart|myntra|shop|mall/.test(m)) return "Shopping";
    return "Transfers";
  }

  function splitEvenly(total, count) {
    if (!total || !Number.isInteger(count) || count < 2 || count > 50) return null;
    const base = Math.floor(total / count);
    const remainder = total % count;
    return Array.from({ length: count }, (_, index) => base + (index < remainder ? 1 : 0));
  }

  function parseSmsText(text) {
    const clean = text.replace(/\s+/g, " ").trim();
    if (!/\b(debited|spent|paid|sent|withdrawn)\b/i.test(clean)) return null;
    if (/\b(credited|received|pending|failed|declined|refund(?:ed)?|revers(?:ed|al)|otp|will\s+be)\b/i.test(clean)) {
      return null;
    }
    const beforeBal = clean.split(/\b(?:avl|avail(?:able)?|closing|bal(?:ance)?)\b/i)[0];
    const amounts = beforeBal.match(/(?:INR|Rs\.?|₹)\s*([\d,]+(?:\.\d+)?)/gi) || [];
    if (amounts.length !== 1) return null;
    const num = amounts[0].replace(/(?:INR|Rs\.?|₹|\s)/gi, "");
    const amountPaise = toPaise(num);
    if (!amountPaise) return null;
    const m = beforeBal.match(/\b(?:to(?:\s+(?:VPA|UPI ID))?|at|towards)\s+(.+?)(?=\s+(?:on|via|ref|UPI|avl|bal|txn|dated)\b|[;,]|$)/i);
    if (!m) return null;
    const merchant = m[1].trim().replace(/[.:-]+$/, "").slice(0, 80);
    return { merchant, amountPaise, category: categorize(merchant) };
  }

  function parseNaturalExpense(text) {
    text = assistant.normalize(text);
    if (assistant.notCompletedPayment(text) || /[?？]|\b(?:did i|could i|how much)\b/i.test(text)) return null;
    const sms = parseSmsText(text);
    if (sms) return sms;
    const match = text.match(/^(?:i\s+)?(?:spent|paid|bought|added)\s+(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)(?:\s+(?:on|for|at|to)\s+(.{2,80}?))?[.!]?$/iu);
    if (!match) return null;
    const amountPaise = toPaise(match[1]);
    if (!amountPaise) return null;
    const merchant = (match[2] || "Expense").trim();
    return { merchant, amountPaise, category: categorize(merchant) };
  }

  function renderWidgets() {
    const { spent, limit, left, fill } = budgetSnapshot();
    const activeSplits = (state.splits || []).filter((s) => !s?.settled);
    const splitsTotal = activeSplits.reduce((sum, s) => sum + Number(s?.totalPaise || 0), 0);
    const alts = state.alternatives || [];
    const altSaved = alts.reduce((sum, a) => sum + Math.max(0, Number(a?.savedPaise || 0)), 0);

    const budgetVal = left < 0 ? `${money(Math.abs(left))} over` : money(left);
    const budgetSub = `${money(spent)} of ${money(limit)}`;
    const splitsVal = splitsTotal > 0 ? money(splitsTotal) : String(activeSplits.length);
    const splitsSub = activeSplits.length === 1 ? t("1 active split", "1 सक्रिय बँटवारा") : `${activeSplits.length} ${t("active splits", "सक्रिय बँटवारे")}`;
    const altVal = altSaved > 0 ? money(altSaved) : String(alts.length);
    const altSub = alts.length === 1 ? t("1 comparison", "1 तुलना") : `${alts.length} ${t("comparisons", "तुलनाएँ")}`;

    if ($("widget-budget-label")) $("widget-budget-label").textContent = left < 0 ? t("Over Budget", "बजट से अधिक") : t("Budget Left", "बाकी बजट");
    if ($("widget-budget-val")) $("widget-budget-val").textContent = budgetVal;
    if ($("widget-budget-sub")) $("widget-budget-sub").textContent = budgetSub;
    if ($("widget-splits-val")) $("widget-splits-val").textContent = splitsVal;
    if ($("widget-splits-sub")) $("widget-splits-sub").textContent = splitsSub;
    if ($("widget-alt-val")) $("widget-alt-val").textContent = altVal;
    if ($("widget-alt-sub")) $("widget-alt-sub").textContent = altSub;

    const chrome = window.Capacitor?.Plugins?.BitChrome;
    if (chrome?.syncWidgets) {
      chrome.syncWidgets({
        budgetLeft: budgetVal,
        budgetSub,
        budgetPct: Math.max(0, Math.min(100, Math.round(fill))),
        splitsValue: splitsVal,
        splitsSub,
        alternativesValue: altVal,
        alternativesSub: altSub,
      }).catch(() => {});
    }
  }

  function formatSummaryNote() {
    const { spent, limit, left } = budgetSnapshot();
    const lines = [
      `${state.whatsappGroup ? `[${state.whatsappGroup}] ` : ""}bit · ${todayISO().slice(0, 7)}`,
      `${t("Spent", "खर्च")}: ${money(spent)} / ${money(limit)} (${left < 0 ? `${money(Math.abs(left))} over` : `${money(left)} left`})`,
    ];
    const recent = state.entries.slice(0, 5);
    if (recent.length) {
      lines.push("", t("Recent entries:", "हाल के खर्च:"));
      recent.forEach((row) => lines.push(`- ${row.date} · ${row.merchant}: ${money(row.amountPaise)}`));
    }
    const alts = state.alternatives || [];
    if (alts.length) {
      const saved = alts.reduce((s, a) => s + Math.max(0, a.savedPaise || 0), 0);
      lines.push("", `${t("Quote comparisons", "कीमत की तुलना")}: ${alts.length} (${money(saved)} quoted above reference)`);
    }
    return lines.join("\n");
  }

  async function shareTextToWhatsApp(text) {
    const chrome = window.Capacitor?.Plugins?.BitChrome;
    if (chrome?.shareToWhatsApp) {
      try {
        await chrome.shareToWhatsApp({ text });
        return true;
      } catch {
        // fall through to browser share / wa.me
      }
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: "bit", text });
        return true;
      } catch (err) {
        if (err?.name === "AbortError") return false;
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
    return true;
  }

  function normalizePhoneDigits(raw) {
    const digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return "";
    return digits.length === 10 ? `91${digits}` : digits;
  }

  async function shareTextToWhatsAppNumber(phone, text) {
    const digits = normalizePhoneDigits(phone);
    if (!digits) {
      return shareTextToWhatsApp(text);
    }
    const chrome = window.Capacitor?.Plugins?.BitChrome;
    if (chrome?.shareToWhatsAppNumber) {
      try {
        await chrome.shareToWhatsAppNumber({ phone: digits, text });
        return true;
      } catch {
        // fall through to wa.me URL
      }
    }
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
    return true;
  }

  async function pickSplitContact() {
    const chrome = window.Capacitor?.Plugins?.BitChrome;
    if (chrome?.pickContact) {
      try {
        const res = await chrome.pickContact();
        if (!res || res.cancelled) return null;
        return { name: String(res.name || "").trim(), phone: String(res.phone || "").trim() };
      } catch {
        toast(t("Could not open contacts picker", "संपर्क सूची नहीं खुल सकी"));
        return null;
      }
    }
    return undefined; // signals web fallback
  }

  function clearPendingAttachment() {
    if (pendingAttachment?.objectUrl) URL.revokeObjectURL(pendingAttachment.objectUrl);
    pendingAttachment = null;
    const chip = $("composer-attach");
    const thumb = $("attach-thumb");
    if (chip) chip.hidden = true;
    if (thumb) { thumb.hidden = true; thumb.removeAttribute("src"); }
    if ($("inp-camera")) $("inp-camera").value = "";
    if ($("inp-gallery")) $("inp-gallery").value = "";
    syncSendIcon();
  }

  function setPendingAttachment(file) {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      toast(t("File is too large (max 15 MB)", "फ़ाइल बहुत बड़ी है (अधिकतम 15 MB)"));
      return;
    }
    clearPendingAttachment();
    const isImage = /^image\//i.test(file.type || "");
    const objectUrl = isImage ? URL.createObjectURL(file) : "";
    pendingAttachment = {
      name: file.name || (isImage ? "invoice.jpg" : "document"),
      type: file.type || "",
      size: file.size,
      isImage,
      objectUrl,
    };
    const chip = $("composer-attach");
    const thumb = $("attach-thumb");
    if (thumb) {
      if (isImage && objectUrl) {
        thumb.src = objectUrl;
        thumb.hidden = false;
      } else {
        thumb.hidden = true;
      }
    }
    if ($("attach-name")) $("attach-name").textContent = pendingAttachment.name;
    if (chip) chip.hidden = false;
    $("composer-menu").hidden = true;
    $("btn-plus").setAttribute("aria-expanded", "false");
    syncSendIcon();
  }

  async function syncBankConfig() {
    const chrome = window.Capacitor?.Plugins?.BitChrome;
    if (!chrome?.setBankConfig) return;
    try {
      await chrome.setBankConfig({ numbers: state.bankNumbers || "", autoLog: state.bankAutoLog !== false });
    } catch {
      // keep local config intact
    }
  }

  function mergeIncomingDebits(incoming) {
    if (!Array.isArray(incoming) || !incoming.length) return 0;
    const seen = new Set(state.entries.map((row) => row.dedupeKey || `${row.date}|${row.amountPaise}|${String(row.merchant || "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 24)}`));
    const added = [];
    for (const item of incoming) {
      const amountPaise = Number(item?.amountPaise);
      if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) continue;
      const date = wallet.isDate(item?.date) ? item.date : todayISO();
      const merchant = String(item?.merchant || "Bank debit").trim().slice(0, 80);
      const acct = String(item?.accountLast4 || "").replace(/\D/g, "").slice(-4);
      const key = item?.dedupeKey || `${date}|${amountPaise}|${acct}|${merchant.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 24)}`;
      const looseKey = `${date}|${amountPaise}|${merchant.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 24)}`;
      if (seen.has(key) || seen.has(looseKey)) continue;
      seen.add(key);
      seen.add(looseKey);
      added.push({
        id: item?.id || newExpenseId(),
        merchant,
        amountPaise,
        category: CATEGORIES.includes(item?.category) ? item.category : categorize(merchant),
        date,
        accountLast4: acct,
        source: item?.source || "bank",
        dedupeKey: key,
      });
    }
    if (!added.length) return 0;
    if (!updateState({ ...state, entries: [...added, ...state.entries] })) return 0;
    renderHeaderAndHero();
    return added.length;
  }

  function matchBankSuffix(rawText) {
    const tokens = String(state.bankNumbers || "")
      .split(/[,\s;|]+/)
      .map((s) => s.replace(/\D/g, ""))
      .filter((s) => s.length >= 3 && s.length <= 18);
    if (!tokens.length) return null;
    for (const num of tokens) {
      if (new RegExp(`(?<!\\d)${num}(?!\\d)`).test(rawText)) return num.slice(-4);
      if (num.length > 4) {
        const last4 = num.slice(-4);
        if (new RegExp(`(?:a/c|ac|acct|account|card|ending|no\\.?|x{2,}|\\*{2,})\\s*[^0-9]{0,8}(?<!\\d)${last4}(?!\\d)`, "i").test(rawText)) return last4;
      }
    }
    return null;
  }

  async function pasteAndLogBankSms() {
    let text = "";
    try {
      text = await navigator.clipboard.readText();
    } catch {
      toast(t("Copy a bank debit SMS first, or share it directly to bit.", "पहले बैंक डेबिट SMS कॉपी करें, या सीधे bit पर शेयर करें।"));
      return;
    }
    if (!text || !text.trim()) {
      toast(t("Clipboard is empty — copy a bank debit SMS first.", "क्लिपबोर्ड खाली है — पहले बैंक SMS कॉपी करें।"));
      return;
    }
    const chrome = window.Capacitor?.Plugins?.BitChrome;
    if (chrome?.parseBankText) {
      try {
        const res = await chrome.parseBankText({ text });
        if (res?.matched && res.entry) {
          const added = mergeIncomingDebits([res.entry]);
          toast(added ? t("Logged bank debit", "बैंक डेबिट दर्ज हुआ") : t("Already logged", "पहले से दर्ज है"));
          return;
        }
        toast(t("No completed debit matching your bank number found.", "आपके बैंक नंबर से मेल खाता पूरा डेबिट नहीं मिला।"));
        return;
      } catch (err) {
        toast(String(err?.message || t("Save your bank number first", "पहले अपना बैंक नंबर सहेजें")));
        return;
      }
    }
    const clean = assistant.normalize(text);
    const last4 = matchBankSuffix(clean);
    if (!last4) {
      toast(t("Save your bank number / last 4 digits first (or message did not match).", "पहले बैंक नंबर सहेजें (या संदेश मेल नहीं खाया)।"));
      return;
    }
    const parsed = parseSmsText(clean);
    if (!parsed) {
      toast(t("No completed debit found in clipboard text.", "कॉपी किए गए संदेश में पूरा डेबिट नहीं मिला।"));
      return;
    }
    const added = mergeIncomingDebits([{ ...parsed, date: todayISO(), accountLast4: last4, source: "sms" }]);
    toast(added ? t("Logged bank debit", "बैंक डेबिट दर्ज हुआ") : t("Already logged", "पहले से दर्ज है"));
  }

  async function drainBankDebits(silent = false) {
    return 0;
  }

  async function signInWithGoogle() {
    const clientId = String(state.googleClientId || "").trim();
    const auth = window.Capacitor?.Plugins?.BitAuth;
    if (!auth?.signInGoogle) {
      toast(t("Google Sign-In runs inside the Android APK", "Google लॉगिन Android APK में चलता है"));
      return false;
    }
    if (!clientId || !clientId.endsWith(".apps.googleusercontent.com")) {
      toast(t("Enter your Google OAuth Web Client ID first", "पहले Google OAuth Web Client ID डालें"));
      $("inp-google-cid")?.focus();
      return false;
    }
    try {
      const profile = await auth.signInGoogle({ webClientId: clientId });
      state.googleAccount = {
        email: String(profile?.email || ""),
        displayName: String(profile?.displayName || profile?.givenName || ""),
        picture: String(profile?.picture || ""),
        signedInAt: new Date().toISOString(),
      };
      saveState();
      renderHeaderAndHero();
      toast(t("Signed in with Google", "Google से लॉगिन हुआ"));
      return true;
    } catch (err) {
      toast(String(err?.message || t("Google sign-in cancelled", "Google लॉगिन रद्द हुआ")));
      return false;
    }
  }

  async function signOutGoogle() {
    const auth = window.Capacitor?.Plugins?.BitAuth;
    if (auth?.signOutGoogle) {
      try { await auth.signOutGoogle(); } catch {}
    }
    state.googleAccount = null;
    saveState();
    toast(t("Signed out", "लॉग आउट हुआ"));
  }

  async function syncToKeepNotes() {
    const text = formatSummaryNote();
    if (navigator.share) {
      try {
        await navigator.share({ title: `bit · ${todayISO().slice(0, 7)}`, text });
        state.keepLastSynced = new Date().toISOString();
        saveState();
        toast(t("Shared to notes app", "नोट्स ऐप में साझा हुआ"));
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      state.keepLastSynced = new Date().toISOString();
      saveState();
      toast(t("Copied for Google Keep", "Google Keep के लिए कॉपी हुआ"));
    } catch {
      toast(t("Copy blocked — use WhatsApp or copy manually", "कॉपी नहीं हो सका"));
    }
  }

  function activeLangBadge() {
    const chosen = state.assistantLanguage || "auto";
    if (chosen === "auto") return state.lang === "hi-IN" ? "हिन्दी" : "English";
    const full = assistant.languageName(chosen);
    return full.split(" · ")[0] || full;
  }

  async function applySavedFont() {
    let pref = { preset: "jakarta", name: "", dataUrl: "" };
    try {
      pref = { ...pref, ...JSON.parse(localStorage.getItem(FONT_KEY) || "{}") };
    } catch { }
    if (pref.preset === "system") {
      document.documentElement.style.setProperty("--font-ui", 'system-ui, -apple-system, "Segoe UI", sans-serif');
      return pref;
    }
    if (pref.preset === "mono") {
      document.documentElement.style.setProperty("--font-ui", '"JetBrains Mono", ui-monospace, monospace');
      return pref;
    }
    if (pref.preset === "custom" && pref.dataUrl) {
      try {
        const face = new FontFace("BitCustomFont", `url(${pref.dataUrl})`);
        await face.load();
        document.fonts.add(face);
        document.documentElement.style.setProperty("--font-ui", '"BitCustomFont", system-ui, sans-serif');
        return pref;
      } catch {
        // fall through to default
      }
    }
    document.documentElement.style.setProperty("--font-ui", '"Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif');
    return pref;
  }

  function saveFontPref(pref) {
    try {
      localStorage.setItem(FONT_KEY, JSON.stringify(pref));
      return true;
    } catch {
      toast(t("Font file is too large to save on this device.", "यह फ़ॉन्ट फ़ाइल सहेजने के लिए बहुत बड़ी है।"));
      return false;
    }
  }

  function renderPixelSplash() {
    const splash = $("pixel-splash");
    const grid = $("pixel-grid");
    if (!splash || !grid) return;
    if (sessionStorage.getItem("bit.splash.seen") === "1") return;
    grid.replaceChildren();
    const cols = 16;
    const rows = 24;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const dx = (c - (cols - 1) / 2) / (cols / 2);
        const dy = (r - rows * 0.44) / (rows / 2);
        const dist = Math.hypot(dx, dy);
        const cell = document.createElement("span");
        cell.className = "pixel-cell";
        cell.style.animationDelay = `${Math.round(dist * 340 + ((r * 13 + c * 7) % 160))}ms`;
        cell.style.setProperty("--px-peak", String(Math.max(0.12, 0.58 - dist * 0.34).toFixed(2)));
        cell.style.setProperty("--px-rest", String(Math.max(0.03, 0.14 - dist * 0.08).toFixed(2)));
        grid.append(cell);
      }
    }
    splash.hidden = false;
    const hideSplash = () => {
      sessionStorage.setItem("bit.splash.seen", "1");
      splash.classList.add("is-leaving");
      setTimeout(() => { splash.hidden = true; splash.classList.remove("is-leaving"); }, 260);
    };
    $("splash-continue")?.addEventListener("click", hideSplash, { once: true });
    $("splash-google")?.addEventListener("click", async () => {
      hideSplash();
      if (!state.googleClientId) {
        openSheet("settings");
        toast(t("Enter your Google OAuth Web Client ID to sign in", "लॉगिन के लिए Google OAuth Web Client ID डालें"));
        return;
      }
      await signInWithGoogle();
    }, { once: true });
    // If already signed in, auto-dismiss after crisp pixel animation finishes
    if (state.googleAccount?.email) {
      setTimeout(hideSplash, 1400);
    }
  }

  function renderHeaderAndHero() {
    const { spent, limit, left, used, fill } = budgetSnapshot();
    $("balance-amount").textContent = money(Math.abs(left));
    $("balance-label").textContent = left < 0 ? t("over budget", "बजट से अधिक") : t("left to spend", "खर्च के लिए बाकी");
    $("budget-card").classList.toggle("is-over", left < 0);
    $("budget-detail").textContent = money(spent) + t(" spent of ", " खर्च, कुल ") + money(limit);
    setMeter($("budget-meter"), fill, used);
    $("budget-ring").style.setProperty("--spent", `${fill}%`);
    $("budget-ring-text").textContent = used > 999 ? "999%+" : `${Math.round(used)}%`;
    document.documentElement.lang = state.lang;
    $("btn-lang").textContent = activeLangBadge();
    $("connect-ai").hidden = Boolean(state.apiKey.trim());
    $("btn-lang").setAttribute("aria-label", t("Assistant language", "सहायक की भाषा"));
    $("api-status-text").textContent = state.apiKey.trim() ? t("AI key saved", "AI कुंजी सहेजी गई") : t("Local mode", "स्थानीय मोड");
    document.querySelectorAll("[data-en]").forEach((node) => {
      node.textContent = state.lang === "hi-IN" ? node.dataset.hi : node.dataset.en;
    });
    document.querySelectorAll(".persona-pill").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.persona === state.persona));
    });
    $("composer-input").placeholder = t("Message bit", "bit को संदेश लिखें");
    $("composer-input").setAttribute("aria-label", $("composer-input").placeholder);
    $("btn-chat").hidden = viewingChat || state.messages.length === 0;
    $("home").hidden = viewingChat;
    $("messages").hidden = !viewingChat;
    $("chat-tools").hidden = !viewingChat;
    renderWidgets();
  }

  function renderMessages() {
    const container = $("messages");
    container.replaceChildren();
    state.messages.forEach((m) => {
      const bubble = el("div", { class: `msg ${m.role}${m.error ? " error" : ""}` }, [
        m.imageUrl ? el("img", { class: "msg-attach-img", src: m.imageUrl, alt: m.attachmentName || "Invoice" }) : null,
        m.text,
        m.logExpenseAction ? el("button", {
          type: "button",
          class: "btn-secondary msg-action-btn",
          text: t("Log expense", "खर्च दर्ज करें"),
          onclick: () => confirmExpense({ merchant: m.attachmentName ? m.attachmentName.replace(/\.[^.]+$/, "").slice(0, 40) : "", amountPaise: 0, category: "Bills", date: todayISO() }),
        }) : null,
        m.meta ? el("small", { text: m.meta }) : null,
      ]);
      container.append(bubble);
    });
    const feed = $("chat-feed");
    if (viewingChat) feed.scrollTop = feed.scrollHeight;
  }

  function pushMessage(role, text, meta = "", pending = false, replyLanguage, extra = {}) {
    const message = { role, text, meta, pending, replyLanguage, ...extra };
    state.messages.push(message);
    if (state.messages.length > 60) state.messages = state.messages.slice(-60);
    if (role === "bot" && !pending) lastBotText = text;
    saveState();
    renderHeaderAndHero();
    renderMessages();
    return message;
  }

  function localReply(prompt) {
    const spent = spentThisMonth();
    const left = state.monthlyBudgetPaise - spent;
    const p = assistant.normalize(prompt).toLowerCase();

    const expense = parseNaturalExpense(prompt);
    if (expense) {
      state.entries.unshift({
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        ...expense,
        date: todayISO(),
      });
      saveState();
      renderHeaderAndHero();
      const newLeft = state.monthlyBudgetPaise - spentThisMonth();
      return {
        text: t(
          `Saved ${money(expense.amountPaise)} for ${expense.merchant} (${expense.category}).\nYou have ${money(newLeft)} left this month.`,
          `${expense.merchant} (${expense.category}) के लिए ${money(expense.amountPaise)} दर्ज हो गए।\nइस महीने ${money(newLeft)} बाकी हैं।`
        ),
        meta: t("Saved locally · integer paise", "लोकल सेव"),
      };
    }

    const splitMatch = p.match(/split\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:between|among|in|by)\s*(\d{1,2})(?!\d|\.\d)/i);
    if (splitMatch) {
      const total = toPaise(splitMatch[1]);
      const shares = splitEvenly(total, Number(splitMatch[2]));
      if (shares) {
        const lines = shares.map((share, i) =>
          `${t("Person", "व्यक्ति")} ${i + 1}: ${money(share)}`
        );
        return {
          text: `${t("Exact split for", "सही हिस्सा")} ${money(total)}:\n${lines.join("\n")}`,
          meta: t("Exact integer paise", "सटीक गणना"),
        };
      }
    }

    if (p === "briefing" || /brief|summary|left|balance|budget|सार|बाकी/.test(p)) {
      const styleLine = state.persona === "funny"
        ? t("Watch out for surprise Swiggy orders.", "अचानक Swiggy ऑर्डर से बचें।")
        : state.persona === "friendly"
          ? t("You’re doing great keeping track!", "आप बहुत अच्छा हिसाब रख रहे हैं!")
          : t("Status: exact browser-local ledger.", "स्थिति: लोकल बहीखाता।");
      return {
        text: t(
          `Monthly budget: ${money(state.monthlyBudgetPaise)}\nSpent so far: ${money(spent)}\nRemaining: ${money(left)}\n${styleLine}`,
          `मासिक बजट: ${money(state.monthlyBudgetPaise)}\nअब तक खर्च: ${money(spent)}\nबाकी: ${money(left)}\n${styleLine}`
        ),
        meta: t("Offline briefing · add Sarvam key for AI chat", "ऑफ़लाइन सार"),
      };
    }

    return {
      text: t(
        `You have ${money(left)} left of ${money(state.monthlyBudgetPaise)} this month.\nTry “Spent ₹240 on Swiggy”, “Split ₹1200 between 3”, or add your Sarvam API key in Settings for full AI replies.`,
        `इस महीने ${money(state.monthlyBudgetPaise)} में से ${money(left)} बाकी हैं।\n“Paid ₹240 to Swiggy” लिखें या पूरी AI चैट के लिए सेटिंग्स में Sarvam कुंजी जोड़ें।`
      ),
      meta: t("bit local mode", "लोकल मोड"),
    };
  }

  async function callSarvamChat(text, previous, language, onText) {
    const { spent, limit, left } = budgetSnapshot();
    const languageRule = language === "auto"
      ? "Reply in the language and script of the latest message, including Indian dialects and code-switching."
      : "Reply in " + assistant.languageName(language) + ".";
    const prompt = "You are Bit, a money assistant for older adults in India. " + languageRule +
      " Be clear and concise. Answer the question directly. Preserve amounts and names. Ask when unsure." +
      " Never invent a balance, due date, payment, or saved entry. Amounts are in INR. Monthly budget " +
      money(limit) + ", spent " + money(spent) + ", remaining " + money(left) + ".";
    const res = await fetch(SARVAM_BASE + "/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-subscription-key": state.apiKey.trim() },
      body: JSON.stringify({
        model: "sarvam-105b", stream: true, max_tokens: 360,
        messages: [
          { role: "system", content: prompt },
          ...previous.map(message => ({ role: message.role === "bot" ? "assistant" : "user", content: message.text })),
          { role: "user", content: text },
        ],
      }),
      signal: AbortSignal.timeout?.(18000),
    });
    if (!res.ok) throw new Error(res.status === 401 || res.status === 403
      ? t("Check your Sarvam key in Settings.", "सेटिंग्स में Sarvam कुंजी जाँचें।")
      : t("The assistant could not connect. Try again.", "सहायक जुड़ नहीं पाया। फिर कोशिश करें।"));
    const reply = await assistant.readChatStream(res, onText);
    if (!reply) throw new Error(t("No reply arrived. Try again.", "जवाब नहीं मिला। फिर कोशिश करें।"));
    return reply;
  }

  async function handlePrompt(raw, detectedLanguage) {
    const text = assistant.normalize(raw || "");
    const attached = pendingAttachment;
    if (!text && !attached) return;
    if (attached) {
      viewingChat = true;
      $("composer-input").value = "";
      $("composer-input").style.height = "";
      $("composer-menu").hidden = true;
      $("btn-plus").setAttribute("aria-expanded", "false");
      const caption = text || t(`Attached invoice: ${attached.name}`, `संलग्न बिल: ${attached.name}`);
      pushMessage("user", caption, attached.isImage ? t("Photo attached", "फ़ोटो संलग्न") : attached.name, false, undefined, {
        imageUrl: attached.isImage ? attached.objectUrl : "",
        attachmentName: attached.name,
      });
      // Clear preview chip without revoking the imageUrl still shown in chat
      pendingAttachment = null;
      const chip = $("composer-attach");
      const thumb = $("attach-thumb");
      if (chip) chip.hidden = true;
      if (thumb) { thumb.hidden = true; thumb.removeAttribute("src"); }
      if ($("inp-camera")) $("inp-camera").value = "";
      if ($("inp-gallery")) $("inp-gallery").value = "";
      syncSendIcon();

      if (!text) {
        pushMessage(
          "bot",
          t(
            `Saved "${attached.name}" in this chat. Tap Log expense below to enter the amount (or type e.g. "Spent ₹420 on electricity bill").`,
            `"${attached.name}" इस चैट में जोड़ा गया। रकम दर्ज करने के लिए नीचे खर्च दर्ज करें दबाएँ (या लिखें "₹420 बिजली बिल")।`
          ),
          t("Invoice attachment · local preview", "बिल संलग्न"),
          false,
          state.lang,
          { logExpenseAction: true, attachmentName: attached.name }
        );
        return;
      }
    }
    const route = assistant.routeFor(text);
    if (route) {
      $("composer-input").value = "";
      syncSendIcon();
      openSheet(route);
      return;
    }
    const previous = state.messages.filter(message => !message.pending).slice(-6);
    const choice = state.assistantLanguage || "auto";
    const replyLanguage = choice === "auto" && detectedLanguage && detectedLanguage !== "auto"
      ? detectedLanguage : assistant.languageOf(text, choice, state.lang);
    viewingChat = true;
    $("composer-input").value = "";
    $("composer-input").style.height = "";
    syncSendIcon();
    $("composer-menu").hidden = true;
    $("btn-plus").setAttribute("aria-expanded", "false");
    pushMessage("user", text === "briefing" ? t("Daily briefing", "दैनिक सार") : text);

    if (assistant.isBudgetQuestion(text)) {
      lastReplyLanguage = replyLanguage;
      pushMessage("bot", assistant.ledgerReply(budgetSnapshot(), replyLanguage, money), t("From your records", "आपके रिकॉर्ड से"), false, replyLanguage);
      return;
    }
    const lookup = ledger.query(text, state.entries, todayISO(), replyLanguage);
    if (lookup) {
      const clarification = lookup.unsupported === "time"
        ? t("Try today, yesterday, this week, last week, this month, last month, all time, or a date like 2026-12-28.",
            "आज, कल, इस हफ्ते, पिछले हफ्ते, इस महीने, पिछले महीने, या 2026-12-28 जैसी तारीख पूछें।")
        : t("Name one shop or category, or ask “How much did I spend this month?”",
            "एक दुकान या श्रेणी बताएँ, या पूछें “इस महीने कितना खर्च हुआ?”");
      lastReplyLanguage = lookup.unsupported ? state.lang : replyLanguage;
      pushMessage("bot", lookup.unsupported ? clarification : ledger.reply(lookup, replyLanguage, money),
        t("From your records", "आपके रिकॉर्ड से"), false, lastReplyLanguage);
      return;
    }
    if (assistant.notCompletedPayment(text) && /\b(?:paid|spent|sent|debited|payment|refund|expense)\b|₹/iu.test(text)) {
      pushMessage("bot", t("This payment may be incomplete or reversed. No expense was recorded.",
        "यह भुगतान अधूरा या वापस हुआ हो सकता है। कोई खर्च दर्ज नहीं किया गया।"),
        t("On-device tools", "फ़ोन पर उपलब्ध"), false, state.lang);
      return;
    }
    const expense = assistant.expenseFields(text);
    const englishExpense = /^(?:i\s+)?(?:log|record|add|spent|paid)\b|\bdebited\b/i.test(text) && parseNaturalExpense(text);
    const expensePaise = expense ? toPaise(expense.amount) : englishExpense?.amountPaise;
    if (expensePaise) {
      confirmExpense({ ...(expense || englishExpense), amountPaise: expensePaise });
      return;
    }
    if (/^split\s+\S.*\s(?:between|among|in|by)\s+\d/i.test(text)) {
      const reply = localReply(text);
      lastReplyLanguage = state.lang;
      pushMessage("bot", reply.text, reply.meta, false, state.lang);
      return;
    }
    await nativeKeyReady;
    if (!state.apiKey.trim()) {
      pushMessage("bot", t("Add your Sarvam key in Settings for general questions. I can still show your budget, log an expense, split a bill, or open a tool.",
        "सामान्य प्रश्नों के लिए सेटिंग्स में अपनी Sarvam कुंजी जोड़ें। मैं अभी भी बजट दिखा सकता हूँ, खर्च जोड़ सकता हूँ या बिल बाँट सकता हूँ।"),
        t("On-device tools", "फ़ोन पर उपलब्ध"), false, state.lang);
      return;
    }

    const thinking = t("Thinking…", "सोच रहा हूँ…");
    const pending = pushMessage("bot", thinking, "", true);
    let paint = 0;
    try {
      const selected = choice === "auto" && (!detectedLanguage || detectedLanguage === "auto") ? "auto" : replyLanguage;
      const reply = await callSarvamChat(text, previous, selected, partial => {
        if (!state.messages.includes(pending)) return;
        pending.text = partial;
        if (!paint) paint = requestAnimationFrame(() => { paint = 0; renderMessages(); });
      });
      if (!state.messages.includes(pending)) return;
      lastReplyLanguage = selected === "auto" ? assistant.languageOf(reply, "auto", state.lang) : replyLanguage;
      Object.assign(pending, { text: reply, meta: "Sarvam AI", pending: false, replyLanguage: lastReplyLanguage });
      lastBotText = reply;
    } catch (error) {
      if (!state.messages.includes(pending)) return;
      const message = error instanceof TypeError ? t("Connection interrupted. Try again.", "कनेक्शन टूट गया। फिर कोशिश करें।") : error.message;
      Object.assign(pending, { text: pending.text === thinking ? message : pending.text + "\n\n" + message,
        pending: false, error: true });
    } finally {
      if (paint) cancelAnimationFrame(paint);
      saveState();
      renderMessages();
    }
  }

  async function speakText(text) {
    const content = (text || lastBotText || localReply("briefing").text).trim();
    if (!content) return;
    const speechCodes = ["hi-IN", "en-IN", "mr-IN", "bn-IN", "gu-IN", "te-IN", "ta-IN", "kn-IN", "ml-IN", "pa-IN", "or-IN"];
    if (state.apiKey.trim() && speechCodes.includes(lastReplyLanguage)) {
      const speaker = state.persona === "funny"
        ? "shubh_enhi_ads"
        : state.persona === "friendly"
          ? "ishita_enhi_customer"
          : "simran_enhi_banking_expressive";
      try {
        const res = await fetch(`${SARVAM_BASE}/text-to-speech`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "api-subscription-key": state.apiKey.trim(),
          },
          body: JSON.stringify({
            text: content.slice(0, 500),
            target_language_code: lastReplyLanguage,
            model: "bulbul:v4-flash",
            speaker,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const b64 = data?.audios?.[0];
          if (b64) {
            const audio = new Audio(`data:audio/wav;base64,${b64}`);
            await audio.play();
            return;
          }
        }
      } catch {
        // Fall through to device voice
      }
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(content);
      u.lang = lastReplyLanguage;
      u.rate = 0.92;
      window.speechSynthesis.speak(u);
      toast(t("Reading aloud", "बोलकर सुना रहे हैं"));
    } else {
      toast(t("Voice playback unavailable", "आवाज़ उपलब्ध नहीं"));
    }
  }

  function closeVoice() {
    activeVoice?.cancel();
    activeVoice = null;
  }

  function showVoice(body) {
    const notice = el("p", { class: "voice-notice", role: "status", text: t("Opening microphone…", "माइक खोल रहे हैं…") });
    const draft = el("textarea", { rows: 3, maxlength: 1500, "aria-label": t("What bit heard", "bit ने क्या सुना") });
    const field = el("label", { class: "field" }, [t("What bit heard", "bit ने क्या सुना"), draft]);
    field.hidden = true;
    let language;
    const send = el("button", { type: "button", class: "btn-primary", text: t("Send to bit", "bit को भेजें"), onclick: () => {
      if (!draft.value.trim()) return;
      const text = draft.value;
      closeSheet();
      handlePrompt(text, language);
    } });
    send.hidden = true;
    const stop = el("button", { type: "button", class: "btn-primary", text: t("Finish speaking", "बोलना पूरा हुआ"), onclick: finish });
    stop.disabled = true;
    body.append(notice, field, stop, send);

    if (!state.apiKey.trim() || !navigator.mediaDevices?.getUserMedia) {
      notice.textContent = state.apiKey.trim() ? t("The microphone is unavailable. You can type instead.", "माइक उपलब्ध नहीं है। आप लिख सकते हैं।") :
        t("Add your Sarvam key in Settings to use voice input.", "आवाज़ इस्तेमाल करने के लिए सेटिंग्स में Sarvam कुंजी जोड़ें।");
      stop.hidden = true;
      if (!state.apiKey.trim()) body.append(el("button", { type: "button", class: "btn-secondary", text: t("Open settings", "सेटिंग्स खोलें"), onclick: () => openSheet("settings") }));
      return;
    }

    const capture = new window.BitVoiceCapture({
      key: state.apiKey.trim(), language: assistant.speechLanguage(state.assistantLanguage),
      onPartial: text => {
        if (activeVoice !== capture) return;
        field.hidden = false;
        draft.readOnly = true;
        draft.value = text;
      },
      onLimit: finish,
    });
    activeVoice = capture;
    capture.start().then(() => {
      if (activeVoice !== capture) return;
      stop.disabled = false;
      notice.textContent = t("Listening. Tap Finish speaking when you’re ready.", "सुन रहे हैं। बोलना पूरा हो जाए तो बटन दबाएँ।");
    }).catch(() => {
      if (activeVoice !== capture) return;
      notice.textContent = t("Could not start recording. Check microphone permission and try again.", "रिकॉर्डिंग शुरू नहीं हुई। माइक की अनुमति जाँचें और फिर कोशिश करें।");
      stop.hidden = true;
    });

    async function finish() {
      if (activeVoice !== capture || stop.disabled) return;
      stop.disabled = true;
      notice.textContent = t("Finishing the transcript…", "आपकी बात लिख रहे हैं…");
      try {
        const result = await capture.stop();
        if (activeVoice !== capture) return;
        language = result.language;
        draft.value = assistant.cleanTranscript(result.text).slice(0, 1500);
        notice.textContent = draft.value ? t("Check names and amounts, then send.", "नाम और रकम जाँचें, फिर भेजें।") :
          t("No speech was captured. Close this and try again.", "आवाज़ नहीं मिली। इसे बंद करके फिर कोशिश करें।");
      } catch {
        if (activeVoice !== capture) return;
        notice.textContent = t("The transcript was interrupted. Review any captured text or try again.", "लिखना रुक गया। दिखाई दे रहा टेक्स्ट जाँचें या फिर कोशिश करें।");
      }
      draft.readOnly = false;
      field.hidden = !draft.value;
      stop.hidden = true;
      send.hidden = !draft.value;
    }
  }

  function languageSettings() {
    const note = el("p", { class: "muted-note" });
    const choice = el("select", { onchange: () => {
      state.assistantLanguage = choice.value;
      saveState();
      renderHeaderAndHero();
      describe();
    } }, assistant.languages.map(([value, text]) => el("option", { value, text })));
    choice.value = state.assistantLanguage || "auto";
    const ui = el("select", { onchange: () => {
      state.lang = ui.value;
      saveState();
      renderHeaderAndHero();
      syncSendIcon();
      openSheet($("sheet").dataset.view);
    } }, [el("option", { value: "en-IN", text: "English" }), el("option", { value: "hi-IN", text: "हिन्दी" })]);
    ui.value = state.lang;
    function describe() {
      note.textContent = choice.value === "mwr-IN"
        ? t("Marwari is available for typed chat. Speech uses automatic detection and may need corrections.", "मारवाड़ी में लिख सकते हैं। आवाज़ अपने आप पहचानी जाती है, इसलिए सुधार करना पड़ सकता है।")
        : t("This sets the language for voice and replies.", "यह आवाज़ और जवाब की भाषा तय करता है।");
    }
    describe();
    return el("div", { class: "card" }, [
      el("label", { class: "field" }, [t("Voice and replies", "आवाज़ और जवाब"), choice]),
      note,
      el("label", { class: "field" }, [t("App menus", "ऐप मेनू"), ui]),
    ]);
  }

  function confirmExpense(expense) {
    const editing = Boolean(expense.id);
    openSheet(editing ? "edit-expense" : "review-expense");
    const body = $("sheet-body");
    const merchant = el("input", { value: expense.merchant, maxlength: 80 });
    const amount = el("input", { type: "text", inputmode: "decimal", value: expense.amountPaise ? (expense.amountPaise / 100).toFixed(2) : "" });
    const category = el("select", {}, CATEGORIES.map(value => el("option", { value, text: value })));
    const date = el("input", { type: "date", value: expense.date || todayISO(), max: todayISO() });
    category.value = expense.category || categorize(expense.merchant);
    body.append(el("div", { class: "card" }, [
      el("label", { class: "field" }, [t("Shop or person", "दुकान या व्यक्ति"), merchant]),
      el("label", { class: "field" }, [t("Amount (₹)", "रकम (₹)"), amount]),
      el("label", { class: "field" }, [t("Category", "श्रेणी"), category]),
      el("label", { class: "field" }, [t("Expense date", "खर्च की तारीख"), date]),
      el("button", { type: "button", class: "btn-primary", text: t("Save expense", "खर्च सहेजें"), onclick: () => {
        const name = merchant.value.trim();
        const amountPaise = toPaise(amount.value);
        if (!name || !amountPaise || !wallet.isDate(date.value) || date.value > todayISO()) {
          toast(t("Enter a name, a valid amount, and a date up to today.", "नाम, सही रकम और आज तक की तारीख डालें।"));
          return;
        }
        const row = { id: expense.id || newExpenseId(), merchant: name, amountPaise, category: category.value, date: date.value };
        const entries = editing ? state.entries.map(item => item.id === row.id ? row : item) : [row, ...state.entries];
        if (!updateState({ ...state, entries })) return;
        renderHeaderAndHero();
        if (editing) {
          openSheet("budget");
          toast(t("Expense updated", "खर्च अपडेट हुआ"));
          return;
        }
        closeSheet();
        pushMessage("bot", t("Saved", "सहेजा गया") + " " + money(amountPaise) + " · " + name,
          t("From your records", "आपके रिकॉर्ड से"), false, state.lang);
        lastReplyLanguage = state.lang;
      } }),
      editing ? el("button", {
        type: "button", class: "btn-danger", text: t("Remove expense", "खर्च हटाएँ"),
        onclick: () => confirmAction(t("Remove this expense?", "यह खर्च हटाएँ?"),
          t("You can undo this from the expense list.", "खर्च सूची से इसे वापस ला सकते हैं।"),
          t("Remove expense", "खर्च हटाएँ"), () => {
            if (!updateState({ ...state, entries: state.entries.filter(row => row.id !== expense.id) })) return;
            lastRemovedExpense = expense;
            renderHeaderAndHero();
            openSheet("budget");
          }, () => confirmExpense(expense)),
      }) : null,
    ]));
  }

  function newExpenseId() {
    return crypto.randomUUID?.() || "expense-" + Date.now() + "-" + crypto.getRandomValues(new Uint32Array(1))[0];
  }

  function confirmAction(title, detail, label, action, cancel, destructive = true) {
    const body = $("sheet-body");
    $("sheet-title").textContent = title;
    $("sheet").dataset.view = "confirm";
    body.replaceChildren(el("div", { class: "card" }, [
      el("p", { class: "muted-note", text: detail }),
      el("button", { type: "button", class: destructive ? "btn-danger" : "btn-primary", text: label, onclick: action }),
      el("button", { type: "button", class: "btn-secondary", text: t("Cancel", "रद्द करें"), onclick: cancel }),
    ]));
    body.scrollTop = 0;
    $("sheet-title").focus();
  }

  async function exportBackup() {
    try {
      const text = wallet.backup(state);
      const name = "bit-backup-" + todayISO() + ".json";
      if (nativeData) {
        const { saved } = await nativeData.saveBackup({ name, text });
        if (saved) toast(t("Backup saved", "बैकअप सहेजा गया"));
        return;
      }
      const download = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const link = el("a", { href: download, download: name });
      $("sheet-body").append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(download), 1500);
    } catch {
      toast(t("Could not save the backup.", "बैकअप सहेजा नहीं जा सका।"));
    }
  }

  async function previewBackup(file) {
    if (!file) return;
    let recovered;
    try {
      if (file.size > wallet.maxFileSize) throw new Error("Backup too large");
      recovered = wallet.restore(await file.text());
    } catch {
      toast(t("This file is not a valid Bit backup.", "यह मान्य Bit बैकअप फ़ाइल नहीं है।"));
      return;
    }
    if (!$("sheet").open || $("sheet").dataset.view !== "settings") return;
    const count = recovered.entries.length;
    confirmAction(t("Restore Bit backup?", "Bit बैकअप से वापस लाएँ?"),
      t("Expenses in backup: " + count + ". Bit will add missing entries and keep your current entries. An empty ledger uses the backup budget.",
        "बैकअप में " + count + " खर्च हैं। छूटे खर्च जुड़ेंगे और मौजूदा खर्च रहेंगे। खाली खाते में बैकअप का बजट लगेगा।"),
      t("Restore backup", "बैकअप वापस लाएँ"), () => {
        const ids = new Set(state.entries.map(row => row.id));
        const missing = recovered.entries.filter(row => !ids.has(row.id));
        const monthlyBudgetPaise = state.entries.length ? state.monthlyBudgetPaise : recovered.monthlyBudgetPaise;
        if (!updateState({ ...state, monthlyBudgetPaise, entries: [...state.entries, ...missing] })) return;
        historyOffset = 0;
        renderHeaderAndHero();
        openSheet("budget");
        toast(t("Restored " + missing.length + " expenses", missing.length + " खर्च वापस आए"));
      }, () => openSheet("settings"), false);
  }

  function syncSendIcon() {
    const hasContent = Boolean($("composer-input").value.trim() || pendingAttachment);
    $("icon-mic").hidden = hasContent;
    $("icon-send").hidden = !hasContent;
    $("btn-send-mic").setAttribute("aria-label", hasContent ? t("Send message", "संदेश भेजें") : t("Speak to bit", "bit से बोलें"));
  }

  /* ---- Slide-up sheets ---- */
  function openSheet(kind) {
    const titles = {
      budget: t("Budget & expenses", "बजट और खर्च"),
      bills: t("Bill check & autopay guard", "बिल जाँच और ऑटोपे सुरक्षा"),
      split: t("Split a bill", "बिल बाँटें"),
      settings: t("Settings", "सेटिंग्स"),
      language: t("Assistant language", "सहायक की भाषा"),
      voice: t("Talk to bit", "bit से बोलें"),
      "review-expense": t("Review expense", "खर्च की पुष्टि करें"),
      "edit-expense": t("Edit expense", "खर्च बदलें"),
    };
    closeVoice();
    $("sheet").dataset.view = kind;
    $("sheet-title").textContent = titles[kind];
    const body = $("sheet-body");
    body.replaceChildren();
    const sheet = $("sheet");
    if (!sheet.open) sheet.showModal();
    body.scrollTop = 0;
    $("sheet-title").focus();

    if (kind === "voice") { showVoice(body); return; }
    if (kind === "language") { body.append(languageSettings()); return; }
    if (kind === "budget") {
      const { spent, limit, left, used, fill } = budgetSnapshot();
      const meter = el("div", {
        class: left < 0 ? "meter is-over" : "meter",
        role: "meter", "aria-valuemin": 0, "aria-valuemax": 100,
      }, [el("span")]);
      setMeter(meter, fill, used);

      const ordered = state.entries.slice().sort((a, b) => b.date.localeCompare(a.date));
      historyOffset = Math.min(historyOffset, Math.max(0, Math.floor((ordered.length - 1) / 10) * 10));
      const showing = ordered.slice(historyOffset, historyOffset + 10);
      body.append(
        el("div", { class: "card" }, [
          el("div", { class: "stat-row" }, [
            el("span", { class: "muted-note", text: left < 0 ? t("Over budget", "बजट से अधिक") : t("Available to spend", "खर्च के लिए बाकी") }),
            el("span", { class: "muted-note", text: summarizeUsage(used) }),
          ]),
          el("div", { class: left < 0 ? "big-money is-over" : "big-money", text: money(Math.abs(left)) }),
          meter,
          el("p", { class: "muted-note", text: money(spent) + t(" spent of ", " खर्च, कुल ") + money(limit) }),
          el("label", { class: "field" }, [
            t("Monthly budget (₹)", "मासिक बजट (₹)"),
            el("input", { id: "inp-budget", type: "number", inputmode: "decimal", value: String(state.monthlyBudgetPaise / 100) }),
          ]),
          el("button", {
            type: "button",
            class: "btn-secondary",
            text: t("Update monthly limit", "मासिक सीमा बदलें"),
            onclick: () => {
              const val = toPaise($("inp-budget").value);
              if (!val) { toast(t("Enter a valid amount", "सही राशि लिखें")); return; }
              if (!updateState({ ...state, monthlyBudgetPaise: val })) return;
              renderHeaderAndHero(); openSheet("budget");
              toast(t("Budget updated", "बजट अपडेट हुआ"));
            },
          }),
        ]),
        el("div", { class: "card" }, [
          el("h3", { text: t("Log expense or paste bank SMS", "खर्च लिखें या बैंक SMS पेस्ट करें") }),
          el("label", { class: "field" }, [
            t("Shop / SMS text", "दुकान या SMS"),
            el("input", { id: "inp-exp-name", placeholder: "Swiggy or INR 245 paid to Swiggy" }),
          ]),
          el("div", { class: "pair" }, [
            el("label", { class: "field" }, [
              t("Amount (₹)", "राशि (₹)"),
              el("input", { id: "inp-exp-amt", type: "number", inputmode: "decimal", step: "0.01", placeholder: "245" }),
            ]),
            el("label", { class: "field" }, [
              t("Category", "श्रेणी"),
              el("select", { id: "inp-exp-cat" }, CATEGORIES.map((c) => el("option", { value: c, text: c }))),
            ]),
          ]),
          el("button", {
            type: "button",
            class: "btn-primary",
            text: t("Save expense", "खर्च सहेजें"),
            onclick: () => {
              const rawName = $("inp-exp-name").value.trim();
              const isBankMessage = /\b(?:debited|credited|paid|pending|failed|declined|withdrawn|refund(?:ed)?|reversed)\b/i.test(rawName)
                && /\d/u.test(assistant.normalize(rawName));
              const parsed = isBankMessage && parseSmsText(assistant.normalize(rawName));
              if (isBankMessage && !parsed) {
                toast(t("Could not verify a completed debit in this message. No expense was saved.",
                  "इस संदेश में पूरा भुगतान नहीं मिला। कोई खर्च सहेजा नहीं गया।"));
                return;
              }
              const merchant = parsed ? parsed.merchant : rawName;
              const amountPaise = parsed ? parsed.amountPaise : toPaise($("inp-exp-amt").value);
              const category = parsed ? parsed.category : $("inp-exp-cat").value;
              if (!merchant || merchant.length > 80 || !amountPaise) {
                toast(t("Enter a shop name and a valid amount.", "दुकान का नाम और सही रकम डालें।"));
                return;
              }
              const row = { id: newExpenseId(), merchant, amountPaise, category, date: todayISO() };
              if (!updateState({ ...state, entries: [row, ...state.entries] })) return;
              historyOffset = 0;
              renderHeaderAndHero(); openSheet("budget");
              toast(t("Expense saved", "खर्च सहेजा गया"));
            },
          }),
        ]),
        el("div", { class: "card" }, [
          el("h3", { text: t("Expenses", "खर्च") }),
          lastRemovedExpense ? el("button", {
            type: "button", class: "btn-secondary", text: t("Undo last removal", "पिछला हटाया खर्च वापस लाएँ"),
            onclick: () => {
              const row = lastRemovedExpense;
              if (!row) return;
              const entries = state.entries.some(item => item.id === row.id) ? state.entries : [...state.entries, row];
              if (!updateState({ ...state, entries })) return;
              lastRemovedExpense = null;
              renderHeaderAndHero(); openSheet("budget");
              toast(t("Expense restored", "खर्च वापस आया"));
            },
          }) : null,
          showing.length ? null : el("p", { class: "muted-note", text: t("No expenses yet.", "अभी कोई खर्च नहीं है।") }),
          ...showing.map(row => el("div", { class: "list-item" }, [
            el("div", {}, [
              el("strong", { text: row.merchant }),
              el("small", { text: row.category + " · " + row.date + (row.accountLast4 ? ` · XX${row.accountLast4}` : "") + (row.source === "sms" || row.source === "notif" ? " · bank" : "") }),
            ]),
            el("button", {
              type: "button", class: "btn-secondary", text: money(row.amountPaise) + " · " + t("Edit", "बदलें"),
              "aria-label": t("Edit expense for ", "खर्च बदलें ") + row.merchant,
              onclick: () => confirmExpense(row),
            }),
          ])),
          ordered.length > 10 ? el("div", { class: "pair" }, [
            historyOffset > 0 ? el("button", { type: "button", class: "btn-secondary", text: t("Newer", "नए खर्च"),
              onclick: () => { historyOffset -= 10; openSheet("budget"); } }) : null,
            historyOffset + 10 < ordered.length ? el("button", { type: "button", class: "btn-secondary", text: t("Older", "पुराने खर्च"),
              onclick: () => { historyOffset += 10; openSheet("budget"); } }) : null,
          ]) : null,
        ])
      );
      return;
    }

    if (kind === "bills") {
      body.append(
        el("div", { class: "card" }, [
          el("h3", { text: t("Quick quote check", "तुरंत बिल जाँच") }),
          el("label", { class: "field" }, [
            t("Item / service name", "काम या सामान"),
            el("input", { id: "inp-q-name", placeholder: "Activa grip cover" }),
          ]),
          el("div", { class: "pair" }, [
            el("label", { class: "field" }, [
              t("Quoted (₹)", "माँगी गई कीमत (₹)"),
              el("input", { id: "inp-q-quoted", type: "number", inputmode: "decimal", step: "0.01", placeholder: "154" }),
            ]),
            el("label", { class: "field" }, [
              t("Your reference price (₹)", "आपकी संदर्भ कीमत (₹)"),
              el("input", { id: "inp-q-fair", type: "number", inputmode: "decimal", step: "0.01", placeholder: "54" }),
            ]),
          ]),
          el("div", { id: "bill-check-out", class: "muted-note tool-result", role: "status" }),
          el("button", {
            type: "button",
            class: "btn-primary",
            text: t("Check difference", "अंतर जाँचें"),
            onclick: () => {
              const quoted = toPaise($("inp-q-quoted").value);
              const reference = toPaise($("inp-q-fair").value);
              if (quoted === null || reference === null) {
                $("bill-check-out").textContent = "";
                toast(t("Enter both amounts", "दोनों रकम डालें"));
                return;
              }
              const diff = quoted - reference;
              if (diff > 0) {
                const name = $("inp-q-name").value.trim() || t("Item", "मद");
                const comparison = { name, savedPaise: diff, quotedPaise: quoted, fairPaise: reference, date: todayISO() };
                if (updateState({ ...state, alternatives: [comparison, ...state.alternatives].slice(0, 50) })) renderWidgets();
              }
              const comparison = diff === 0 ? t("The quote matches your reference price.", "कोटेशन और आपकी संदर्भ कीमत बराबर हैं।")
                : diff > 0 ? t("The quote is " + money(diff) + " above your reference price.",
                    "कोटेशन आपकी संदर्भ कीमत से " + money(diff) + " अधिक है।")
                  : t("The quote is " + money(-diff) + " below your reference price.",
                    "कोटेशन आपकी संदर्भ कीमत से " + money(-diff) + " कम है।");
              const message = comparison + " " + t("Based on the prices you entered.", "यह तुलना आपकी दर्ज कीमतों पर आधारित है।");
              $("bill-check-out").textContent = message;
              lastBotText = message;
            },
          }),
        ]),
        el("div", { class: "card" }, [
          el("h3", { text: t("Check autopay before entering PIN", "UPI पिन से पहले ऑटोपे जाँचें") }),
          el("div", { class: "pair" }, [
            el("label", { class: "field" }, [
              t("Today (₹)", "आज की राशि (₹)"),
              el("input", { id: "inp-m-now", type: "number", inputmode: "decimal", step: "0.01", placeholder: "1" }),
            ]),
            el("label", { class: "field" }, [
              t("Max allowed (₹)", "अधिकतम राशि (₹)"),
              el("input", { id: "inp-m-cap", type: "number", inputmode: "decimal", step: "0.01", placeholder: "4999" }),
            ]),
          ]),
          el("div", { id: "mandate-out", class: "muted-note tool-result", role: "status" }),
          el("button", {
            type: "button",
            class: "btn-secondary",
            text: t("Check safety", "सुरक्षा जाँचें"),
            onclick: () => {
              const now = toPaise($("inp-m-now").value);
              const cap = toPaise($("inp-m-cap").value);
              if (now == null || !cap) { toast(t("Enter both amounts", "दोनों राशियाँ भरें")); return; }
              $("mandate-out").textContent = now <= 1000 && cap >= 50000
                ? t(
                    `High risk: ${money(now)} trial authorizes up to ${money(cap)} in auto-debits. Pause before entering your UPI PIN.`,
                    `उच्च जोखिम: ${money(now)} के बदले ${money(cap)} तक ऑटोपे की अनुमति माँगी जा रही है। पिन डालने से पहले रुकें।`
                  )
                : t(`Review carefully: max auto-debit allowed is ${money(cap)}.`, `ध्यान दें: अधिकतम कटौती ${money(cap)} तक हो सकती है।`);
            },
          }),
        ])
      );
      return;
    }

    if (kind === "split") {
      const members = Array.isArray(state.splitMembers) ? state.splitMembers : [];
      const chipsWrap = el("div", { class: "friend-chips", id: "split-friends" });
      const manualRow = el("div", { class: "manual-friend-row", hidden: "hidden" });
      const manualName = el("input", { type: "text", placeholder: t("Name", "नाम"), maxlength: 40 });
      const manualPhone = el("input", { type: "tel", inputmode: "tel", placeholder: t("Phone", "फ़ोन"), maxlength: 20 });
      manualRow.hidden = true;

      function syncPeopleCount() {
        const inpN = $("inp-sp-n");
        if (inpN && members.length > 0) inpN.value = String(Math.min(50, members.length + 1));
      }

      function renderFriendChips() {
        chipsWrap.replaceChildren();
        members.forEach((member, idx) => {
          const label = member.phone ? `${member.name} · ${member.phone.replace(/\s+/g, "").slice(-4)}` : member.name;
          chipsWrap.append(el("span", { class: "friend-chip" }, [
            el("span", { text: label }),
            el("button", {
              type: "button",
              "aria-label": t("Remove ", "हटाएँ ") + member.name,
              text: "×",
              onclick: () => {
                members.splice(idx, 1);
                state.splitMembers = [...members];
                saveState();
                renderFriendChips();
                syncPeopleCount();
              },
            }),
          ]));
        });
        chipsWrap.hidden = members.length === 0;
      }

      function addFriend(friend) {
        const name = String(friend?.name || "").trim();
        const phone = String(friend?.phone || "").trim();
        if (!name && !phone) return;
        const clean = { name: name || phone, phone };
        const dup = members.some((m) => (phone && normalizePhoneDigits(m.phone) === normalizePhoneDigits(phone)) || (!phone && m.name.toLowerCase() === clean.name.toLowerCase()));
        if (dup) { toast(t("Friend already added", "यह दोस्त पहले से जुड़ा है")); return; }
        members.push(clean);
        state.splitMembers = [...members];
        saveState();
        renderFriendChips();
        syncPeopleCount();
      }

      manualRow.append(
        manualName,
        manualPhone,
        el("button", {
          type: "button",
          class: "btn-secondary",
          text: t("Add", "जोड़ें"),
          onclick: () => {
            if (!manualName.value.trim()) { toast(t("Enter a name", "नाम डालें")); return; }
            addFriend({ name: manualName.value, phone: manualPhone.value });
            manualName.value = "";
            manualPhone.value = "";
            manualRow.hidden = true;
          },
        })
      );

      renderFriendChips();
      const initialPeople = members.length > 0 ? Math.min(50, members.length + 1) : 2;

      body.append(
        el("div", { class: "card" }, [
          el("div", { class: "pair" }, [
            el("label", { class: "field" }, [
              t("Total bill (₹)", "कुल बिल (₹)"),
              el("input", { id: "inp-sp-total", type: "number", inputmode: "decimal", step: "0.01", placeholder: "1200" }),
            ]),
            el("label", { class: "field" }, [
              members.length > 0 ? t("People (You + friends)", "लोग (आप + दोस्त)") : t("People", "लोग"),
              el("input", { id: "inp-sp-n", type: "number", inputmode: "numeric", min: "2", max: "50", step: "1", value: String(initialPeople) }),
            ]),
          ]),
          el("div", { class: "btn-row" }, [
            el("button", {
              type: "button",
              class: "btn-secondary",
              text: t("+ Contact", "+ संपर्क"),
              onclick: async () => {
                const picked = await pickSplitContact();
                if (picked === undefined) {
                  manualRow.hidden = !manualRow.hidden;
                  if (!manualRow.hidden) manualName.focus();
                } else if (picked) {
                  addFriend(picked);
                }
              },
            }),
            el("button", {
              type: "button",
              class: "btn-secondary",
              text: t("+ Add friend", "+ दोस्त"),
              onclick: () => {
                manualRow.hidden = !manualRow.hidden;
                if (!manualRow.hidden) manualName.focus();
              },
            }),
          ]),
          chipsWrap,
          manualRow,
          el("label", { class: "field" }, [
            t("Your UPI ID (optional)", "आपकी UPI ID (वैकल्पिक)"),
            el("input", { id: "inp-sp-vpa", placeholder: "name@bank" }),
          ]),
          el("div", { id: "split-out", class: "muted-note tool-result", role: "status" }),
          el("button", {
            type: "button",
            class: "btn-primary",
            text: t("Calculate shares", "हिस्सा निकालें"),
            onclick: () => {
              const total = toPaise($("inp-sp-total").value);
              const n = Number($("inp-sp-n").value);
              const vpa = $("inp-sp-vpa").value.trim();
              const shares = splitEvenly(total, n);
              const out = $("split-out");
              out.replaceChildren();
              if (!shares) {
                toast(t("Enter a bill total and 2–50 whole people.", "कुल राशि और 2–50 लोगों की सही संख्या लिखें।"));
                return;
              }
              const names = members.length > 0
                ? [t("You", "आप"), ...members.map((m) => m.name)]
                : [];
              const labelFor = (i) => names[i] || `${t("Person", "व्यक्ति")} ${i + 1}`;
              const rows = shares.map((share, i) => `${labelFor(i)}: ${money(share)}`);
              const shareText = `${t("Bill split", "बिल विभाजन")} (${money(total)}):\n${rows.join("\n")}`;
              state.splits = state.splits || [];
              state.splits.unshift({ id: String(Date.now()), totalPaise: total, people: n, settled: false, date: todayISO() });
              state.splits = state.splits.slice(0, 30);
              saveState();
              renderWidgets();
              out.append(el("div", { text: shareText, class: "split-result" }));

              const validVpa = vpa && /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(vpa);
              if (members.length > 0) {
                const sendList = el("div", { class: "split-send-list" });
                members.forEach((member, idx) => {
                  const share = shares[idx + 1];
                  if (share == null) return;
                  const am = (share / 100).toFixed(2);
                  const upiNote = validVpa ? `\nUPI: ${vpa}\nupi://pay?pa=${encodeURIComponent(vpa)}&pn=bit&am=${am}&cu=INR` : "";
                  const msg = `${t("Hi", "नमस्ते")} ${member.name}, ${t("your share is", "आपका हिस्सा है")} ${money(share)} (${t("total bill", "कुल बिल")} ${money(total)}).${upiNote}`;
                  sendList.append(el("div", { class: "split-send-row" }, [
                    el("span", { text: `${member.name} · ${money(share)}` }),
                    el("button", {
                      type: "button",
                      class: "btn-secondary",
                      text: "WhatsApp",
                      onclick: () => shareTextToWhatsAppNumber(member.phone, msg),
                    }),
                  ]));
                });
                out.append(sendList);
                out.append(el("small", {
                  class: "muted-note",
                  text: t("WhatsApp opens each chat pre-filled — tap send to confirm.", "WhatsApp चैट पहले से भरकर खुलेगी — भेजने के लिए टैप करें।"),
                }));
              }

              const actions = el("div", { class: "btn-row", style: "margin-top:8px" });
              actions.append(el("button", {
                type: "button",
                class: "btn-secondary",
                text: t("Copy split", "कॉपी करें"),
                onclick: async () => {
                  try {
                    await navigator.clipboard.writeText(shareText);
                    toast(t("Split copied", "हिस्से कॉपी हो गए"));
                  } catch {
                    toast(t("Could not copy. Select the split text to copy it.", "कॉपी नहीं हो सका। हिस्सों का टेक्स्ट चुनकर कॉपी करें।"));
                  }
                },
              }));
              actions.append(el("button", {
                type: "button",
                class: "btn-secondary",
                text: t("WhatsApp group", "WhatsApp ग्रुप"),
                onclick: () => {
                  const prefix = state.whatsappGroup ? `[${state.whatsappGroup}]\n` : "";
                  shareTextToWhatsApp(prefix + shareText);
                },
              }));
              out.append(actions);
              const share = shares.at(-1);
              if (share > 0 && validVpa) {
                const am = (share / 100).toFixed(2);
                out.append(el("a", {
                  href: `upi://pay?pa=${encodeURIComponent(vpa)}&pn=bit&am=${am}&cu=INR`,
                  class: "btn-secondary",
                  style: "margin-top:8px",
                  text: `${t("Open UPI link for", "UPI लिंक खोलें")} ${money(share)}`,
                }));
              }
            },
          }),
        ])
      );
      return;
    }

    if (kind === "settings") {
      const acct = state.googleAccount;
      const bankStatusEl = el("small", { class: "muted-note" });
      const refreshBankStatus = async () => {
        bankStatusEl.textContent = state.bankNumbers
          ? t(`Active filter: ${state.bankNumbers} · Zero sensitive permissions`, `सक्रिय फ़िल्टर: ${state.bankNumbers} · कोई संवेदनशील अनुमति नहीं`)
          : t("Add your bank last 4 digits to filter shared or pasted SMS.", "शेयर या पेस्ट किए गए SMS के लिए बैंक के आख़िरी 4 अंक जोड़ें।");
      };

      const autoLogCheckbox = el("input", {
        type: "checkbox",
        onchange: async (e) => {
          state.bankAutoLog = Boolean(e.target.checked);
          saveState();
          await syncBankConfig();
        },
      });
      autoLogCheckbox.checked = state.bankAutoLog !== false;

      body.append(
        el("div", { class: "card" }, [
          el("h3", { text: t("Google Account", "Google खाता") }),
          acct?.email
            ? el("div", { class: "account-row" }, [
                acct.picture ? el("img", { class: "account-avatar", src: acct.picture, alt: "" }) : null,
                el("div", { class: "account-info" }, [
                  el("strong", { text: acct.displayName || acct.email }),
                  el("small", { text: acct.email }),
                ]),
                el("button", {
                  type: "button",
                  class: "btn-secondary",
                  text: t("Sign out", "लॉग आउट"),
                  onclick: async () => {
                    await signOutGoogle();
                    openSheet("settings");
                  },
                }),
              ])
            : el("div", { class: "pair" }, [
                el("p", {
                  class: "muted-note",
                  text: t(
                    "Connect your Google account for profile info on this device. Uses Android Credential Manager with your OAuth Web Client ID.",
                    "इस फ़ोन पर प्रोफ़ाइल जानकारी के लिए Google खाता जोड़ें (Android Credential Manager)।"
                  ),
                }),
                el("label", { class: "field" }, [
                  "OAuth Web Client ID",
                  el("input", {
                    id: "inp-google-cid",
                    type: "text",
                    autocomplete: "off",
                    value: state.googleClientId || "",
                    placeholder: "123456-abc.apps.googleusercontent.com",
                    oninput: (e) => { state.googleClientId = e.target.value.trim(); saveState(); },
                  }),
                ]),
                el("div", { class: "btn-row" }, [
                  el("button", {
                    type: "button",
                    class: "btn-primary",
                    text: t("Sign in with Google", "Google से लॉगिन"),
                    onclick: async (event) => {
                      const btn = event.currentTarget;
                      btn.disabled = true;
                      try {
                        const ok = await signInWithGoogle();
                        if (ok) openSheet("settings");
                      } finally {
                        btn.disabled = false;
                      }
                    },
                  }),
                ]),
              ]),
        ]),
        el("div", { class: "card" }, [
          el("h3", { text: t("Bank debit import", "बैंक डेबिट इम्पोर्ट") }),
          bankStatusEl,
          el("label", { class: "field" }, [
            t("Your bank number or last 4 digits", "आपका बैंक नंबर या आख़िरी 4 अंक"),
            el("input", {
              id: "inp-bank-nums",
              type: "text",
              inputmode: "numeric",
              value: state.bankNumbers || "",
              placeholder: "4321, 8890",
            }),
          ]),
          el("div", { class: "btn-row" }, [
            el("button", {
              type: "button",
              class: "btn-primary",
              text: t("Save", "सहेजें"),
              onclick: async () => {
                state.bankNumbers = $("inp-bank-nums")?.value.trim() || "";
                saveState();
                await syncBankConfig();
                await refreshBankStatus();
                toast(state.bankNumbers ? t("Bank number saved", "बैंक नंबर सहेजा गया") : t("Bank filter cleared", "बैंक फ़िल्टर हटाया गया"));
              },
            }),
            el("button", {
              type: "button",
              class: "btn-secondary",
              text: t("Paste SMS", "SMS पेस्ट करें"),
              onclick: async () => {
                const nums = $("inp-bank-nums")?.value.trim() || "";
                if (nums !== (state.bankNumbers || "")) {
                  state.bankNumbers = nums;
                  saveState();
                  await syncBankConfig();
                }
                await pasteAndLogBankSms();
                await refreshBankStatus();
              },
            }),
          ]),
          el("small", {
            class: "muted-note",
            text: t(
              "No SMS or notification permission requested — avoids Android’s sensitive-data warning. Share any bank SMS to bit or tap Paste SMS.",
              "कोई SMS या नोटिफ़िकेशन अनुमति नहीं माँगी जाती — Android की संवेदनशील-डेटा चेतावनी नहीं आएगी। कोई भी बैंक SMS सीधे bit पर शेयर करें या Paste SMS दबाएँ।"
            ),
          }),
        ]),
        languageSettings(),
        el("div", { class: "card" }, [
          el("fieldset", { class: "theme-options" }, [
            el("legend", { text: t("Appearance", "दिखावट") }),
            ...[
              ["system", t("System", "सिस्टम")],
              ["light", t("Light · PULSE", "हल्का · PULSE")],
              ["dark", t("Dark · Liquid Glass", "गहरा · Liquid Glass")],
            ].map(([value, label]) => {
              const radio = el("input", {
                type: "radio", name: "appearance", value,
                onchange: () => window.bitAppearance.setPreference(value),
              });
              radio.checked = window.bitAppearance.preference === value;
              return el("label", { class: "theme-option" }, [radio, label]);
            }),
          ]),
        ]),
        el("div", { class: "card" }, [
          el("h3", { text: t("Tone", "शैली") }),
          el("div", { class: "btn-row", role: "group", "aria-label": t("AI tone", "AI शैली") }, [
            ["calm", t("Calm", "शांत")],
            ["friendly", t("Friendly", "मिलनसार")],
            ["funny", t("Funny", "मज़ेदार")],
          ].map(([persona, label]) => el("button", {
            type: "button",
            class: "persona-pill",
            "data-persona": persona,
            "aria-pressed": String(state.persona === persona),
            text: label,
            onclick: () => {
              state.persona = persona;
              saveState();
              renderHeaderAndHero();
            },
          }))),
        ]),
        el("div", { class: "card" }, [
          el("h3", { text: t("Assistant & Sharing", "असिस्टेंट और शेयर") }),
          el("p", {
            class: "muted-note",
            text: t(
              "Use bit as your default Android assistant, receive shared bills/SMS, and share splits to WhatsApp. Home widgets are available directly from your Android home screen.",
              "Android में bit को डिफ़ॉल्ट असिस्टेंट बनाएँ, शेयर बिल यहाँ खोलें और WhatsApp पर भेजें। होम विजेट सीधे Android होम स्क्रीन से जोड़ें।"
            ),
          }),
          el("label", { class: "field" }, [
            t("WhatsApp group label", "WhatsApp समूह नाम"),
            el("input", {
              id: "inp-wa-group",
              value: state.whatsappGroup || "",
              placeholder: t("e.g. Flatmates", "उदा. रूममेट्स"),
              oninput: (e) => { state.whatsappGroup = e.target.value; saveState(); },
            }),
          ]),
          el("div", { class: "btn-row" }, [
            el("button", {
              type: "button",
              class: "btn-secondary",
              text: t("Set default", "डिफ़ॉल्ट"),
              onclick: async () => {
                const chrome = window.Capacitor?.Plugins?.BitChrome;
                if (chrome?.openAssistantSettings) {
                  await chrome.openAssistantSettings().catch(() => {});
                } else {
                  toast(t("Available inside the Android APK", "यह Android APK में उपलब्ध है"));
                }
              },
            }),
            el("button", {
              type: "button",
              class: "btn-secondary",
              text: "WhatsApp",
              onclick: () => shareTextToWhatsApp(formatSummaryNote()),
            }),
            el("button", {
              type: "button",
              class: "btn-secondary",
              text: "Keep",
              onclick: () => syncToKeepNotes(),
            }),
          ]),
          state.keepLastSynced ? el("small", { class: "muted-note", text: `${t("Last Keep sync", "आख़िरी सिंक")}: ${new Date(state.keepLastSynced).toLocaleString("en-IN")}` }) : null,
        ]),
        el("div", { class: "card" }, [
          el("h3", { text: t("Backup & recovery", "बैकअप और रिकवरी") }),
          el("p", { class: "muted-note", text: t(
            "Save your budget and expenses or upload a backup file.",
            "बजट और खर्च सहेजें या बैकअप फ़ाइल अपलोड करें।") }),
          (() => {
            const fileInput = el("input", {
              type: "file",
              accept: ".json,application/json",
              hidden: "hidden",
              onchange: (event) => previewBackup(event.target.files?.[0]),
            });
            fileInput.hidden = true;
            return el("div", { class: "btn-row" }, [
              el("button", { type: "button", class: "btn-secondary", text: t("Save backup", "बैकअप सहेजें"), onclick: exportBackup }),
              el("button", {
                type: "button",
                class: "btn-primary circle-upload-btn",
                "aria-label": t("Upload backup", "बैकअप अपलोड करें"),
                title: t("Upload backup", "बैकअप अपलोड करें"),
                text: "+",
                onclick: () => fileInput.click(),
              }),
              fileInput,
            ]);
          })(),
        ]),
        el("div", { class: "card" }, [
          el("h3", { text: t("Font", "फ़ॉन्ट") }),
          (() => {
            let currentPreset = "jakarta";
            try { currentPreset = JSON.parse(localStorage.getItem(FONT_KEY) || "{}").preset || "jakarta"; } catch {}
            return el("div", { class: "btn-row", role: "group", "aria-label": t("App font", "ऐप फ़ॉन्ट") }, [
              ["jakarta", "Jakarta"],
              ["system", "System"],
              ["mono", "Mono"],
            ].map(([preset, label]) => el("button", {
              type: "button",
              class: "btn-secondary",
              "aria-pressed": String(currentPreset === preset),
              text: label,
              onclick: async (event) => {
                saveFontPref({ preset, name: "", dataUrl: "" });
                await applySavedFont();
                event.currentTarget.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
                event.currentTarget.setAttribute("aria-pressed", "true");
                toast(t(`Font set to ${label}`, `फ़ॉन्ट ${label} सेट हुआ`));
              },
            })));
          })(),
          (() => {
            const fontInput = el("input", {
              type: "file",
              accept: ".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2",
              hidden: "hidden",
              onchange: (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                if (file.size > 2 * 1024 * 1024) {
                  toast(t("Font file too large (max 2 MB)", "फ़ॉन्ट फ़ाइल बड़ी है (अधिकतम 2 MB)"));
                  return;
                }
                const reader = new FileReader();
                reader.onload = async () => {
                  const dataUrl = String(reader.result || "");
                  if (!saveFontPref({ preset: "custom", name: file.name, dataUrl })) return;
                  await applySavedFont();
                  toast(t(`Installed ${file.name}`, `${file.name} इंस्टॉल हुआ`));
                  openSheet("settings");
                };
                reader.readAsDataURL(file);
              },
            });
            fontInput.hidden = true;
            return el("div", { class: "btn-row" }, [
              el("button", {
                type: "button",
                class: "btn-secondary",
                text: t("+ Install font", "+ फ़ॉन्ट जोड़ें"),
                onclick: () => fontInput.click(),
              }),
              el("button", {
                type: "button",
                class: "btn-secondary",
                text: t("Reset", "रीसेट"),
                onclick: async () => {
                  saveFontPref({ preset: "jakarta", name: "", dataUrl: "" });
                  await applySavedFont();
                  toast(t("Font reset", "फ़ॉन्ट रीसेट हुआ"));
                },
              }),
              fontInput,
            ]);
          })(),
        ]),
        el("div", { class: "card" }, [
          el("h3", { text: t("Sarvam AI key", "Sarvam AI कुंजी") }),
          el("p", {
            class: "muted-note",
            text: t(
              "Your key is never bundled inside this APK or pushed to GitHub. Paste it once here to enable live Sarvam chat, voice transcription, and TTS.",
              "आपकी कुंजी इस APK या GitHub में नहीं डाली गई है। लाइव चैट और आवाज़ के लिए इसे यहाँ एक बार डालें।"
            ),
          }),
          el("label", { class: "field" }, [
            "SARVAM_API_KEY",
            el("input", { id: "inp-api-key", type: "password", autocomplete: "off", value: state.apiKey, placeholder: "sk_..." }),
          ]),
          el("div", { class: "btn-row" }, [
            el("button", {
              type: "button",
              class: "btn-primary",
              text: t("Save", "सहेजें"),
              onclick: async event => {
                const button = event.currentTarget;
                button.disabled = true;
                try {
                  if (!await changeKey($("inp-api-key").value.trim())) return;
                  renderHeaderAndHero();
                  closeSheet();
                  toast(state.apiKey ? t("Sarvam key saved", "Sarvam कुंजी सहेजी गई") : t("Key cleared", "कुंजी हट गई"));
                } finally {
                  button.disabled = false;
                }
              },
            }),
            el("button", {
              type: "button",
              class: "btn-danger",
              text: t("Clear", "हटाएँ"),
              onclick: async event => {
                const button = event.currentTarget;
                button.disabled = true;
                try {
                  if (!await changeKey("")) return;
                  const field = $("inp-api-key");
                  if (field) field.value = "";
                  renderHeaderAndHero();
                  toast(t("Key cleared", "कुंजी हट गई"));
                } finally {
                  button.disabled = false;
                }
              },
            }),
          ]),
        ]),
        el("div", { class: "card" }, [
          el("h3", { text: t("Conversation", "बातचीत") }),
          el("div", { class: "btn-row" }, [
            el("button", {
              type: "button",
              class: "btn-secondary",
              text: t("Clear history", "इतिहास साफ़"),
              onclick: () => confirmAction(t("Clear chat history?", "चैट इतिहास साफ़ करें?"),
                t("Your expense records are kept.", "आपके खर्च रिकॉर्ड रहेंगे।"),
                t("Clear history", "इतिहास साफ़"), () => {
                  if (!updateState({ ...state, messages: [] })) return;
                  viewingChat = false;
                  lastBotText = "";
                  renderHeaderAndHero(); renderMessages(); closeSheet();
                }, () => openSheet("settings")),
            }),
            el("button", {
              type: "button",
              class: "btn-danger",
              text: t("Reset", "रीसेट"),
              onclick: () => confirmAction(t("Reset all Bit data?", "Bit का सारा डेटा रीसेट करें?"),
                t("This removes your budget, expenses, chat and Sarvam key. Save a backup first if you need your records later.",
                  "बजट, खर्च, चैट और Sarvam कुंजी हटेंगी। रिकॉर्ड रखने के लिए पहले बैकअप सहेजें।"),
                t("Reset", "रीसेट"), async event => {
                  const button = event.currentTarget;
                  button.disabled = true;
                  try {
                    if (!await changeKey("") || !updateState(defaultState())) return;
                    historyOffset = 0;
                    lastRemovedExpense = null;
                    viewingChat = false;
                    lastBotText = "";
                    lastReplyLanguage = state.lang;
                    window.bitAppearance.setPreference("system");
                    renderHeaderAndHero(); renderMessages(); closeSheet();
                    toast(t("App data reset", "ऐप डेटा रीसेट हुआ"));
                  } finally {
                    button.disabled = false;
                  }
                }, () => openSheet("settings")),
            }),
          ]),
        ])
      );
      refreshBankStatus();
    }
  }

  function closeSheet() { closeVoice(); $("sheet").close(); }

  /* ---- Events ---- */
  $("btn-home").addEventListener("click", () => {
    viewingChat = false;
    renderHeaderAndHero();
    $("chat-feed").scrollTop = 0;
  });
  $("btn-chat").addEventListener("click", () => {
    viewingChat = true;
    renderHeaderAndHero();
    renderMessages();
    $("composer-input").focus();
  });
  $("btn-settings").addEventListener("click", () => openSheet("settings"));
  $("btn-minimise")?.addEventListener("click", () => {
    document.querySelector(".app-shell")?.setAttribute("hidden", "");
    const orb = $("bit-orb");
    if (orb) orb.hidden = false;
  });
  $("bit-orb")?.addEventListener("click", () => {
    document.querySelector(".app-shell")?.removeAttribute("hidden");
    const orb = $("bit-orb");
    if (orb) orb.hidden = true;
  });
  $("btn-lang").addEventListener("click", () => openSheet("language"));
  $("btn-voice-home").addEventListener("click", () => openSheet("voice"));
  $("connect-ai").addEventListener("click", () => openSheet("settings"));
  $("btn-briefing").addEventListener("click", () => handlePrompt("briefing"));
  $("btn-speaker")?.addEventListener("click", () => speakText(lastBotText));
  $("btn-plus").addEventListener("click", () => {
    const open = $("composer-menu").hidden;
    $("composer-menu").hidden = !open;
    $("btn-plus").setAttribute("aria-expanded", String(open));
  });
  $("btn-camera")?.addEventListener("click", () => $("inp-camera")?.click());
  $("btn-gallery")?.addEventListener("click", () => $("inp-gallery")?.click());
  $("inp-camera")?.addEventListener("change", (e) => setPendingAttachment(e.target.files?.[0]));
  $("inp-gallery")?.addEventListener("change", (e) => setPendingAttachment(e.target.files?.[0]));
  $("attach-remove")?.addEventListener("click", clearPendingAttachment);
  $("sheet-close").addEventListener("click", closeSheet);
  $("sheet").addEventListener("click", (event) => {
    if (event.target !== event.currentTarget) return;
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    if (event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom) closeSheet();
  });
  $("sheet").addEventListener("close", () => {
    if ($("sheet").open) return;
    closeVoice();
    const notice = $("toast");
    document.body.append(notice);
    notice.classList.remove("sheet-toast");
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && $("sheet").dataset.view === "voice" && $("sheet").open) closeSheet();
  });

  document.querySelectorAll("[data-open]").forEach((btn) => {
    btn.addEventListener("click", () => openSheet(btn.dataset.open));
  });
  document.querySelectorAll("[data-prompt]").forEach((btn) => {
    btn.addEventListener("click", () => handlePrompt(btn.dataset.prompt));
  });
  document.querySelectorAll(".persona-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.persona = btn.dataset.persona;
      saveState(); renderHeaderAndHero();
    });
  });

  $("composer-input").addEventListener("input", () => {
    const ta = $("composer-input");
    ta.style.height = "auto";
    ta.style.height = `${Math.min(112, ta.scrollHeight)}px`;
    syncSendIcon();
  });
  $("composer-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      handlePrompt($("composer-input").value);
    }
  });
  $("btn-send-mic").addEventListener("click", () => {
    if (!$("composer-input").value.trim() && !pendingAttachment) openSheet("voice");
    else handlePrompt($("composer-input").value);
  });
  $("composer-form").addEventListener("submit", (e) => {
    e.preventDefault();
    handlePrompt($("composer-input").value);
  });

  applySavedFont();
  renderHeaderAndHero();
  renderMessages();
  syncSendIcon();
  renderPixelSplash();

  function applySharedText(text) {
    if (!text) return;
    const raw = String(text).slice(0, 1500);
    // Try zero-permission bank debit parser first when a bank number is saved
    const chrome = window.Capacitor?.Plugins?.BitChrome;
    if (state.bankNumbers && chrome?.parseBankText) {
      chrome.parseBankText({ text: raw }).then((res) => {
        if (res?.matched && res.entry && mergeIncomingDebits([res.entry])) {
          toast(t("Logged shared bank debit", "शेयर किया गया बैंक डेबिट दर्ज हुआ"));
          return;
        }
        viewingChat = true;
        renderHeaderAndHero();
        $("composer-input").value = raw;
        syncSendIcon();
        $("composer-input").focus();
      }).catch(() => {
        viewingChat = true;
        renderHeaderAndHero();
        $("composer-input").value = raw;
        syncSendIcon();
        $("composer-input").focus();
      });
      return;
    }
    viewingChat = true;
    renderHeaderAndHero();
    $("composer-input").value = raw;
    syncSendIcon();
    $("composer-input").focus();
  }
  window.addEventListener("bit:shared", (event) => applySharedText(event?.detail?.text));
  window.addEventListener("bit:debit", () => drainBankDebits(true));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) drainBankDebits(true);
  });
  window.Capacitor?.Plugins?.BitChrome?.getSharedIntent?.()
    .then((res) => { if (res?.text) applySharedText(res.text); })
    .catch(() => {});
  syncBankConfig().then(() => drainBankDebits(true));
})();
