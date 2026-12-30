package com.bit.app;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * On-device notification listener that extracts completed bank debit transactions
 * matching ONLY the user's configured bank account number(s). Raw text is never saved.
 */
public class BitNotificationListener extends NotificationListenerService {
    static final String PREFS = "bit_bank";
    static final String KEY_NUMBERS = "bankNumbers";
    static final String KEY_AUTO_LOG = "autoLog";
    static final String KEY_PENDING = "pendingDebits";
    static final String KEY_SEEN = "seenKeys";
    private static final int MAX_PENDING = 100;
    private static final int MAX_SEEN = 300;

    static volatile Runnable onNewDebitCallback = null;

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        String pkg = sbn.getPackageName();
        if (pkg == null || pkg.startsWith("com.bit.app")) return;

        SharedPreferences prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_AUTO_LOG, true)) return;

        List<String> numbers = BankSmsParser.sanitizeNumbers(prefs.getString(KEY_NUMBERS, ""));
        if (numbers.isEmpty()) return;

        Notification notification = sbn.getNotification();
        if (notification == null || notification.extras == null) return;
        Bundle extras = notification.extras;
        CharSequence title = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence text = extras.getCharSequence(Notification.EXTRA_TEXT);
        CharSequence bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);

        String body = (bigText != null && bigText.length() > 0) ? bigText.toString() : (text != null ? text.toString() : "");
        String combined = (title != null ? title.toString() + " " : "") + body;

        JSONObject parsed = BankSmsParser.parse(combined, numbers, sbn.getPostTime(), "notif");
        if (parsed == null) return;

        enqueueIfNew(prefs, parsed);
    }

    static synchronized boolean enqueueIfNew(SharedPreferences prefs, JSONObject entry) {
        String key = entry.optString("dedupeKey", "");
        if (key.isEmpty()) return false;

        Set<String> seen = new HashSet<>(prefs.getStringSet(KEY_SEEN, new HashSet<>()));
        if (seen.contains(key)) return false;

        JSONArray pending;
        try {
            pending = new JSONArray(prefs.getString(KEY_PENDING, "[]"));
        } catch (Exception e) {
            pending = new JSONArray();
        }
        pending.put(entry);
        while (pending.length() > MAX_PENDING) {
            pending.remove(0);
        }

        if (seen.size() >= MAX_SEEN) {
            seen.clear();
        }
        seen.add(key);

        prefs.edit()
            .putString(KEY_PENDING, pending.toString())
            .putStringSet(KEY_SEEN, seen)
            .apply();

        Runnable cb = onNewDebitCallback;
        if (cb != null) cb.run();
        return true;
    }
}
