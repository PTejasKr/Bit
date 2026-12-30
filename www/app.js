/* bit — Complete offline-first money AI assistant for Android (integer paise math). */
(function () {
  "use strict";

  const STORE_KEY = "bit.wallet.v1";
  const SARVAM_BASE = "https://api.sarvam.ai";
  const CATEGORIES = ["Food", "Travel", "Bills", "Auto & Home", "Rent", "Shopping", "Transfers"];

  const defaultState = () => ({
    lang: "en-IN",
    persona: "calm",
    monthlyBudgetPaise: 3000000,
    apiKey: "",
    entries: [
      { id: "seed-1", merchant: "Swiggy", category: "Food", amountPaise: 34000, date: todayISO() },
      { id: "seed-2", merchant: "Uber", category: "Travel", amountPaise: 18500, date: todayISO() },
    ],
    splits: [],
    messages: [],
  });

  function todayISO() {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
  }

  function loadState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (!parsed) return defaultState();
      return { ...defaultState(), ...parsed };
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    const messages = state.messages.filter(message => !message.pending);
    localStorage.setItem(STORE_KEY, JSON.stringify({ ...state, messages }));
  }

  let state = loadState();
  let viewingChat = state.messages.length > 0;
  let mediaRecorder = null;
  let openingMic = false;
  let lastBotText = state.messages.slice().reverse().find(message => message.role === "bot" && !message.error)?.text || "";

  const $ = (id) => document.getElementById(id);
  const t = (en, hi) => (state.lang === "hi-IN" ? hi : en);

  function toPaise(raw) {
    const clean = String(raw ?? "").trim().replace(/,/g, "");
    if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) return null;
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
    const amounts = beforeBal.match(/(?:INR|Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)/gi) || [];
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
    const sms = parseSmsText(text);
    if (sms) return sms;
    const match = text.match(/\b(?:spent|paid|bought|added)\b[^₹\d]{0,16}(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)(?:\s*(?:on|for|at|to)\s+([a-zA-Z0-9 &_-]{2,40}))?/i);
    if (!match) return null;
    const amountPaise = toPaise(match[1]);
    if (!amountPaise) return null;
    const merchant = (match[2] || "Expense").trim();
    return { merchant, amountPaise, category: categorize(merchant) };
  }

  function renderHeaderAndHero() {
    const { spent, limit, left, used, fill } = budgetSnapshot();
    $("balance-amount").textContent = money(Math.abs(left));
    $("balance-label").textContent = left < 0 ? t("over budget", "बजट से अधिक") : t("left to spend", "खर्च के लिए बाकी");
    $("budget-card").classList.toggle("is-over", left < 0);
    $("budget-detail").textContent = money(spent) + t(" spent of ", " खर्च, कुल ") + money(limit);
    setMeter($("budget-meter"), fill, used);
    document.documentElement.lang = state.lang;
    $("btn-lang").textContent = state.lang === "hi-IN" ? "EN" : "HI";
    $("btn-lang").setAttribute("aria-label", t("Switch to Hindi", "अंग्रेज़ी चुनें"));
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
  }

  function renderMessages() {
    const container = $("messages");
    container.replaceChildren();
    state.messages.forEach((m) => {
      const bubble = el("div", { class: `msg ${m.role}${m.error ? " error" : ""}` }, [
        m.text,
        m.meta ? el("small", { text: m.meta }) : null,
      ]);
      container.append(bubble);
    });
    const feed = $("chat-feed");
    if (viewingChat) feed.scrollTop = feed.scrollHeight;
  }

  function pushMessage(role, text, meta = "", pending = false) {
    const message = { role, text, meta, pending };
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
    const p = prompt.toLowerCase();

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

  async function callSarvamChat(userText) {
    const spent = spentThisMonth();
    const left = state.monthlyBudgetPaise - spent;
    const tone = state.persona === "funny"
      ? "witty and playful about spending without insulting"
      : state.persona === "friendly"
        ? "warm, encouraging, and concise"
        : "crisp, analytical, banking-app clear";
    const langRule = state.lang === "hi-IN"
      ? "Reply in simple Hindi (Devanagari) with English brand words."
      : "Reply concisely in clear Indian English.";
    const systemPrompt =
      `You are bit, a concise personal money AI assistant for India. Tone: ${tone}. ${langRule} ` +
      `Current wallet (integer paise source of truth): budget=${money(state.monthlyBudgetPaise)}, ` +
      `spent=${money(spent)}, remaining=${money(left)}. Recent entries: ` +
      state.entries.slice(0, 6).map((e) => `${e.merchant} ${money(e.amountPaise)} (${e.category})`).join("; ") +
      ". Keep answers short (2–5 sentences). Never invent bank balances.";

    const res = await fetch(`${SARVAM_BASE}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": state.apiKey.trim(),
      },
      body: JSON.stringify({
        model: "sarvam-105b",
        reasoning_effort: null,
        messages: [
          { role: "system", content: systemPrompt },
          ...state.messages.filter(message => !message.pending).slice(-6).map((m) => ({
            role: m.role === "bot" ? "assistant" : "user",
            content: m.text,
          })),
          { role: "user", content: userText },
        ],
        max_tokens: 600,
      }),
    });
    if (!res.ok) {
      throw new Error(`Sarvam HTTP ${res.status}`);
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error("Empty reply");
    return content;
  }

  async function handlePrompt(raw) {
    const text = String(raw || "").trim();
    if (!text || mediaRecorder || openingMic) return;
    viewingChat = true;
    $("composer-input").value = "";
    $("composer-input").style.height = "";
    syncSendIcon();
    $("composer-menu").hidden = true;
    $("btn-plus").setAttribute("aria-expanded", "false");

    pushMessage("user", text === "briefing" ? t("Daily briefing", "दैनिक सार") : text);

    // Handle deterministic expense logging locally right away even with API key set.
    if (text !== "briefing" && parseNaturalExpense(text)) {
      const reply = localReply(text);
      pushMessage("bot", reply.text, reply.meta);
      return;
    }

    if (!state.apiKey.trim()) {
      const reply = localReply(text);
      pushMessage("bot", reply.text, reply.meta);
      return;
    }

    const pending = pushMessage("bot", t("Thinking…", "सोच रहा हूँ…"), "", true);
    try {
      const reply = await callSarvamChat(
        text === "briefing" ? "Give me a crisp daily budget briefing." : text
      );
      if (!state.messages.includes(pending)) return;
      Object.assign(pending, { text: reply, meta: "Sarvam AI", pending: false });
      lastBotText = reply;
      saveState();
      renderMessages();
    } catch (err) {
      if (!state.messages.includes(pending)) return;
      const fallback = localReply(text);
      Object.assign(pending, {
        text: `${fallback.text}\n(${err.message})`,
        meta: t("Fallback to local mode", "लोकल फ़ॉलबैक"),
        pending: false,
      });
      lastBotText = fallback.text;
      saveState();
      renderMessages();
    }
  }

  async function speakText(text) {
    const content = (text || lastBotText || localReply("briefing").text).trim();
    if (!content) return;
    if (state.apiKey.trim()) {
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
            target_language_code: state.lang,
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
      u.lang = state.lang;
      window.speechSynthesis.speak(u);
      toast(t("Reading aloud", "बोलकर सुना रहे हैं"));
    } else {
      toast(t("Voice playback unavailable", "आवाज़ उपलब्ध नहीं"));
    }
  }

  async function toggleRecording() {
    if (mediaRecorder) {
      if (mediaRecorder.state === "recording") mediaRecorder.stop();
      return;
    }
    if (openingMic) return;
    if (!state.apiKey.trim()) {
      openSheet("settings");
      toast(t("Add Sarvam API key in Settings for voice", "आवाज़ के लिए सेटिंग्स में Sarvam कुंजी जोड़ें"));
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      toast(t("Microphone unavailable on this device", "माइक उपलब्ध नहीं है"));
      return;
    }
    let stream;
    openingMic = true;
    syncSendIcon();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m)) || "";
      mediaRecorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const audioChunks = [];
      mediaRecorder.ondataavailable = (e) => { if (e.data.size) audioChunks.push(e.data); };
      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const type = mediaRecorder?.mimeType || "audio/webm";
        mediaRecorder = null;
        syncSendIcon();
        const blob = new Blob(audioChunks, { type });
        if (!blob.size) return;
        toast(t("Transcribing…", "लिख रहे हैं…"));
        try {
          const fd = new FormData();
          fd.append("file", blob, type.includes("mp4") ? "voice.mp4" : "voice.webm");
          fd.append("model", "saaras:v4");
          fd.append("mode", "codemix");
          const res = await fetch(`${SARVAM_BASE}/speech-to-text`, {
            method: "POST",
            headers: { "api-subscription-key": state.apiKey.trim() },
            body: fd,
          });
          if (!res.ok) throw new Error(`STT HTTP ${res.status}`);
          const data = await res.json();
          if (data?.transcript) {
            const input = $("composer-input");
            if (input.value.trim()) {
              input.value += `\n${data.transcript}`;
              input.dispatchEvent(new Event("input"));
            } else {
              handlePrompt(data.transcript);
            }
          }
        } catch (err) {
          toast(err.message);
        }
      };
      mediaRecorder.start();
      toast(t("Listening… tap again to stop", "सुन रहे हैं… रोकने के लिए फिर दबाएँ"));
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      mediaRecorder = null;
      toast(t("Microphone permission denied", "माइक की अनुमति नहीं मिली"));
    } finally {
      openingMic = false;
      syncSendIcon();
    }
  }

  function syncSendIcon() {
    const hasText = Boolean($("composer-input").value.trim());
    const recording = Boolean(mediaRecorder);
    const btn = $("btn-send-mic");
    $("icon-mic").hidden = hasText || recording;
    $("icon-send").hidden = !hasText || recording;
    $("icon-stop").hidden = !recording;
    btn.disabled = openingMic;
    btn.classList.toggle("recording", recording);
    const label = hasText ? t("Send message", "संदेश भेजें") : t("Speak to bit", "bit से बोलें");
    btn.setAttribute("aria-label", recording ? t("Stop recording", "रिकॉर्डिंग रोकें") : label);
  }

  /* ---- Slide-up sheets ---- */
  function openSheet(kind) {
    const titles = {
      budget: t("Budget & expenses", "बजट और खर्च"),
      bills: t("Bill check & autopay guard", "बिल जाँच और ऑटोपे सुरक्षा"),
      split: t("Split a bill", "बिल बाँटें"),
      settings: t("Settings", "सेटिंग्स"),
    };
    $("sheet-title").textContent = titles[kind];
    const body = $("sheet-body");
    body.replaceChildren();
    const sheet = $("sheet");
    if (!sheet.open) sheet.showModal();
    body.scrollTop = 0;
    $("sheet-title").focus();

    if (kind === "budget") {
      const { spent, limit, left, used, fill } = budgetSnapshot();
      const meter = el("div", {
        class: left < 0 ? "meter is-over" : "meter",
        role: "meter", "aria-valuemin": 0, "aria-valuemax": 100,
      }, [el("span")]);
      setMeter(meter, fill, used);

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
              state.monthlyBudgetPaise = val;
              saveState(); renderHeaderAndHero(); openSheet("budget");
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
              const parsed = parseSmsText(rawName);
              const merchant = parsed ? parsed.merchant : rawName;
              const amountPaise = parsed ? parsed.amountPaise : toPaise($("inp-exp-amt").value);
              const category = parsed ? parsed.category : $("inp-exp-cat").value;
              if (!merchant || !amountPaise) { toast(t("Enter shop name and amount", "नाम और राशि भरें")); return; }
              state.entries.unshift({
                id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
                merchant, amountPaise, category, date: todayISO(),
              });
              saveState(); renderHeaderAndHero(); openSheet("budget");
              toast(t("Expense saved", "खर्च सहेजा गया"));
            },
          }),
        ]),
        el("div", { class: "card" }, [
          el("h3", { text: t("Recent entries", "हाल के खर्च") }),
          ...state.entries.slice(0, 10).map((row) =>
            el("div", { class: "list-item" }, [
              el("div", {}, [
                el("strong", { text: row.merchant }),
                el("small", { text: `${row.category} · ${row.date}` }),
              ]),
              el("strong", { text: money(row.amountPaise) }),
            ])
          ),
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
              t("Fair MRP / ref (₹)", "सही MRP (₹)"),
              el("input", { id: "inp-q-fair", type: "number", inputmode: "decimal", step: "0.01", placeholder: "54" }),
            ]),
          ]),
          el("div", { id: "bill-check-out", class: "muted-note tool-result", role: "status" }),
          el("button", {
            type: "button",
            class: "btn-primary",
            text: t("Check difference", "अंतर जाँचें"),
            onclick: () => {
              const name = $("inp-q-name").value.trim() || t("this item", "इस मद");
              const quoted = toPaise($("inp-q-quoted").value);
              const fair = toPaise($("inp-q-fair").value);
              if (!quoted || !fair) { toast(t("Enter both amounts", "दोनों राशियाँ भरें")); return; }
              const diff = quoted - fair;
              const out = $("bill-check-out");
              if (diff > 0) {
                const msg = t(
                  `Overcharged by ${money(diff)} on ${name}. Polite reply: “The listed MRP for ${name} is ${money(fair)}. Could you revise the quote from ${money(quoted)}?”`,
                  `${name} पर ${money(diff)} ज़्यादा हैं। संदेश: “${name} की MRP ${money(fair)} है। क्या बिल ${money(quoted)} से कम कर सकते हैं?”`
                );
                out.textContent = msg;
                lastBotText = msg;
              } else {
                out.textContent = t(`Fair quote! ${money(quoted)} is at or below ${money(fair)}.`, `सही कीमत! ${money(quoted)}, ${money(fair)} के अंदर है।`);
              }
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
      body.append(
        el("div", { class: "card" }, [
          el("div", { class: "pair" }, [
            el("label", { class: "field" }, [
              t("Total bill (₹)", "कुल बिल (₹)"),
              el("input", { id: "inp-sp-total", type: "number", inputmode: "decimal", step: "0.01", placeholder: "1200" }),
            ]),
            el("label", { class: "field" }, [
              t("People", "लोग"),
              el("input", { id: "inp-sp-n", type: "number", inputmode: "numeric", min: "2", max: "50", step: "1", value: "2" }),
            ]),
          ]),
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
              const rows = shares.map((share, i) => `${t("Person", "व्यक्ति")} ${i + 1}: ${money(share)}`);
              const shareText = `${t("Bill split", "बिल विभाजन")} (${money(total)}):\n${rows.join("\n")}`;
              out.append(el("div", { text: shareText, class: "split-result" }));
              const actions = el("div", { class: "split-actions" });
              actions.append(el("button", {
                type: "button",
                class: "btn-secondary",
                text: t("Copy split", "हिस्से कॉपी करें"),
                onclick: async () => {
                  try {
                    await navigator.clipboard.writeText(shareText);
                    toast(t("Split copied", "हिस्से कॉपी हो गए"));
                  } catch {
                    toast(t("Could not copy. Select the split text to copy it.", "कॉपी नहीं हो सका। हिस्सों का टेक्स्ट चुनकर कॉपी करें।"));
                  }
                },
              }));
              const share = shares.at(-1);
              if (share > 0 && vpa && /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(vpa)) {
                const am = (share / 100).toFixed(2);
                actions.append(el("a", {
                  href: `upi://pay?pa=${encodeURIComponent(vpa)}&pn=bit&am=${am}&cu=INR`,
                  class: "btn-secondary",
                  text: `${t("Open UPI link for", "UPI लिंक खोलें")} ${money(share)}`,
                }));
              }
              out.append(actions);
            },
          }),
        ])
      );
      return;
    }

    if (kind === "settings") {
      body.append(
        el("div", { class: "card" }, [
          el("fieldset", { class: "theme-options" }, [
            el("legend", { text: t("Appearance", "दिखावट") }),
            ...[
              ["system", t("System", "सिस्टम")],
              ["light", t("Light", "हल्का")],
              ["dark", t("Dark", "गहरा")],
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
          el("h3", { text: t("Sarvam AI Key (stored only on this device)", "Sarvam AI कुंजी (सिर्फ इसी फोन पर सेव)") }),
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
          el("div", { class: "pair" }, [
            el("button", {
              type: "button",
              class: "btn-primary",
              text: t("Save key", "कुंजी सहेजें"),
              onclick: () => {
                state.apiKey = $("inp-api-key").value.trim();
                saveState(); renderHeaderAndHero();
                toast(state.apiKey ? t("Sarvam AI connected", "Sarvam AI जुड़ गया") : t("Key cleared", "कुंजी हटाई गई"));
                closeSheet();
              },
            }),
            el("button", {
              type: "button",
              class: "btn-danger",
              text: t("Clear key", "कुंजी हटाएँ"),
              onclick: () => {
                state.apiKey = "";
                $("inp-api-key").value = "";
                saveState(); renderHeaderAndHero();
                toast(t("Key cleared", "कुंजी हटाई गई"));
              },
            }),
          ]),
        ]),
        el("div", { class: "card" }, [
          el("h3", { text: t("Conversation", "बातचीत") }),
          el("button", {
            type: "button",
            class: "btn-secondary",
            text: t("Clear chat history", "चैट साफ़ करें"),
            onclick: () => {
              state.messages = [];
              viewingChat = false;
              lastBotText = "";
              saveState(); renderHeaderAndHero(); renderMessages(); closeSheet();
            },
          }),
          el("button", {
            type: "button",
            class: "btn-danger",
            text: t("Reset all app data", "सारा डेटा रीसेट करें"),
            onclick: () => {
              const keepKey = state.apiKey;
              state = defaultState();
              viewingChat = false;
              lastBotText = "";
              state.apiKey = keepKey;
              saveState(); renderHeaderAndHero(); renderMessages(); closeSheet();
              toast(t("App data reset", "डेटा रीसेट हुआ"));
            },
          }),
        ])
      );
    }
  }

  function closeSheet() { $("sheet").close(); }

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
  $("btn-lang").addEventListener("click", () => {
    state.lang = state.lang === "hi-IN" ? "en-IN" : "hi-IN";
    saveState(); renderHeaderAndHero(); syncSendIcon();
  });
  $("btn-briefing").addEventListener("click", () => handlePrompt("briefing"));
  $("btn-speaker").addEventListener("click", () => speakText(lastBotText));
  $("btn-plus").addEventListener("click", () => {
    const open = $("composer-menu").hidden;
    $("composer-menu").hidden = !open;
    $("btn-plus").setAttribute("aria-expanded", String(open));
  });
  $("sheet-close").addEventListener("click", closeSheet);
  $("sheet").addEventListener("click", (event) => {
    if (event.target !== event.currentTarget) return;
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    if (event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom) closeSheet();
  });
  $("sheet").addEventListener("close", () => {
    const notice = $("toast");
    document.body.append(notice);
    notice.classList.remove("sheet-toast");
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
    if (mediaRecorder || !$("composer-input").value.trim()) toggleRecording();
    else handlePrompt($("composer-input").value);
  });
  $("composer-form").addEventListener("submit", (e) => {
    e.preventDefault();
    handlePrompt($("composer-input").value);
  });

  renderHeaderAndHero();
  renderMessages();
  syncSendIcon();
})();
