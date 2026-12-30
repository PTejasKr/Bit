package com.bit.app;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Strict on-device bank debit parser.
 * Only accepts completed debits that explicitly reference one of the user's configured
 * bank account numbers or last-4 suffixes. Never retains raw SMS or OTP text.
 */
final class BankSmsParser {
    private static final Pattern DEBIT_VERB = Pattern.compile(
        "\\b(?:debited|spent|paid|sent|withdrawn|purchased?|charged)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern EXCLUDED = Pattern.compile(
        "\\b(?:credited|received|pending|failed|declined|refund(?:ed)?|revers(?:ed|al)|otp|one[-\\s]?time|verification\\s+code|will\\s+be|scheduled|reminder|request(?:ed)?|mandate\\s+created|autopay\\s+registered)\\b",
        Pattern.CASE_INSENSITIVE);
    private static final Pattern BALANCE_SPLIT = Pattern.compile(
        "\\b(?:avl|avail(?:able)?|closing|bal(?:ance)?)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern AMOUNT = Pattern.compile(
        "(?:INR|Rs\\.?|₹)\\s*([\\d,]+(?:\\.\\d{1,2})?)", Pattern.CASE_INSENSITIVE);
    private static final Pattern MERCHANT = Pattern.compile(
        "\\b(?:to(?:\\s+(?:VPA|UPI\\s*ID))?|at|towards|for|merchant)\\s+(.+?)(?=\\s+(?:on|via|ref|UPI|avl|bal|txn|dated|info|not\\s+you)\\b|[;,]|$)",
        Pattern.CASE_INSENSITIVE);

    private BankSmsParser() {}

    static List<String> sanitizeNumbers(String rawCsv) {
        List<String> out = new ArrayList<>();
        if (rawCsv == null || rawCsv.trim().isEmpty()) return out;
        for (String part : rawCsv.split("[,\\s;|]+")) {
            String digits = part.replaceAll("[^0-9]", "");
            if (digits.length() >= 3 && digits.length() <= 18 && !out.contains(digits)) {
                out.add(digits);
            }
        }
        return out;
    }

    static String matchAccountSuffix(String text, List<String> configured) {
        if (configured == null || configured.isEmpty()) return null;
        for (String num : configured) {
            // Check full configured number first
            if (Pattern.compile("(?<!\\d)" + Pattern.quote(num) + "(?!\\d)").matcher(text).find()) {
                return num.length() > 4 ? num.substring(num.length() - 4) : num;
            }
            // If user entered a full bank account number (>4 digits), also match bank-masked last 4
            if (num.length() > 4) {
                String last4 = num.substring(num.length() - 4);
                Pattern masked = Pattern.compile(
                    "(?:a/c|ac|acct|account|card|ending|no\\.?|x{2,}|\\*{2,})\\s*[^0-9]{0,8}(?<!\\d)"
                        + Pattern.quote(last4) + "(?!\\d)",
                    Pattern.CASE_INSENSITIVE);
                if (masked.matcher(text).find()) return last4;
            }
        }
        return null;
    }

    static String normalizeDigits(String input) {
        if (input == null) return "";
        StringBuilder sb = new StringBuilder(input.length());
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            if (c >= '\u0966' && c <= '\u096F') sb.append((char) ('0' + (c - '\u0966')));
            else sb.append(c);
        }
        return sb.toString().replaceAll("\\s+", " ").trim();
    }

    static long parsePaise(String raw) {
        String clean = raw.replace(",", "").trim();
        if (!clean.matches("\\d+(?:\\.\\d{1,2})?")) return -1L;
        String[] parts = clean.split("\\.");
        long whole = Long.parseLong(parts[0]);
        long frac = 0L;
        if (parts.length == 2) {
            String f = parts[1].length() == 1 ? parts[1] + "0" : parts[1];
            frac = Long.parseLong(f);
        }
        long total = whole * 100L + frac;
        return total > 0L && total <= 1_000_000_000_00L ? total : -1L;
    }

    static String categorize(String merchant) {
        String m = merchant.toLowerCase(Locale.ROOT);
        if (m.matches(".*(swiggy|zomato|cafe|coffee|tea|lunch|dinner|food|blinkit|zepto|restaurant).*")) return "Food";
        if (m.matches(".*(uber|ola|rapido|metro|bus|petrol|fuel|train|irctc).*")) return "Travel";
        if (m.matches(".*(jio|airtel|bescom|electric|wifi|broadband|netflix|hotstar|bill|recharge).*")) return "Bills";
        if (m.matches(".*(rent|\\bpg\\b|hostel).*")) return "Rent";
        if (m.matches(".*(service|activa|repair|hardware|mechanic).*")) return "Auto & Home";
        if (m.matches(".*(amazon|flipkart|myntra|shop|mall|meesho).*")) return "Shopping";
        return "Transfers";
    }

    static String isoDate(long epochMillis) {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        fmt.setTimeZone(TimeZone.getTimeZone("Asia/Kolkata"));
        return fmt.format(new Date(epochMillis));
    }

    static String dedupeKey(String date, long amountPaise, String accountLast4, String merchant) {
        String m = merchant.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "");
        if (m.length() > 24) m = m.substring(0, 24);
        return date + "|" + amountPaise + "|" + accountLast4 + "|" + m;
    }

    static JSONObject parse(String rawText, List<String> configuredNumbers, long timestampMs, String source) {
        if (configuredNumbers == null || configuredNumbers.isEmpty()) return null;
        String clean = normalizeDigits(rawText);
        if (clean.length() < 12) return null;
        if (!DEBIT_VERB.matcher(clean).find() || EXCLUDED.matcher(clean).find()) return null;

        String accountLast4 = matchAccountSuffix(clean, configuredNumbers);
        if (accountLast4 == null) return null;

        String beforeBalance = BALANCE_SPLIT.split(clean, 2)[0];
        Matcher amtMatcher = AMOUNT.matcher(beforeBalance);
        String amountStr = null;
        int amtCount = 0;
        while (amtMatcher.find()) {
            amountStr = amtMatcher.group(1);
            amtCount++;
            if (amtCount > 1) return null;
        }
        if (amtCount != 1 || amountStr == null) return null;
        long amountPaise = parsePaise(amountStr);
        if (amountPaise <= 0L) return null;

        String merchant = "Bank debit";
        Matcher mMatcher = MERCHANT.matcher(beforeBalance);
        if (mMatcher.find()) {
            String candidate = mMatcher.group(1).trim().replaceAll("[.:\\-]+$", "");
            if (candidate.length() >= 2) {
                merchant = candidate.length() > 80 ? candidate.substring(0, 80) : candidate;
            }
        }

        String date = isoDate(timestampMs > 0L ? timestampMs : System.currentTimeMillis());
        String key = dedupeKey(date, amountPaise, accountLast4, merchant);

        try {
            return new JSONObject()
                .put("id", source + "-" + Math.abs(key.hashCode()) + "-" + (timestampMs / 1000L))
                .put("dedupeKey", key)
                .put("merchant", merchant)
                .put("amountPaise", amountPaise)
                .put("category", categorize(merchant))
                .put("date", date)
                .put("accountLast4", accountLast4)
                .put("source", source);
        } catch (JSONException ignored) {
            return null;
        }
    }
}
