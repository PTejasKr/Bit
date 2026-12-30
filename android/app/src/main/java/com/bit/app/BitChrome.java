package com.bit.app;

import android.Manifest;
import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.provider.Telephony;
import android.view.Window;
import androidx.activity.result.ActivityResult;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "BitChrome",
    permissions = {
        @Permission(alias = "sms", strings = { Manifest.permission.READ_SMS })
    }
)
public class BitChrome extends Plugin {
    private static final int DARK_BACKGROUND = Color.rgb(5, 5, 7);
    static final String WIDGET_PREFS = "bit_widgets";
    static String pendingSharedText = null;
    static String pendingSharedUri = null;

    @PluginMethod
    public void setTheme(PluginCall call) {
        boolean light = Boolean.TRUE.equals(call.getBoolean("light"));
        String color = call.getString("background");
        if (color == null || !color.matches("#[0-9A-Fa-f]{6}")) {
            call.reject("Expected a six-digit background color");
            return;
        }
        int background = Color.parseColor(color);
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            boolean lightNavigation = light && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O;
            window.setBackgroundDrawable(new ColorDrawable(background));
            getBridge().getWebView().setBackgroundColor(background);
            if (Build.VERSION.SDK_INT < 35) {
                window.setStatusBarColor(background);
                window.setNavigationBarColor(lightNavigation ? background : DARK_BACKGROUND);
            }
            WindowInsetsControllerCompat insets = WindowCompat.getInsetsController(window, window.getDecorView());
            insets.setAppearanceLightStatusBars(light);
            insets.setAppearanceLightNavigationBars(lightNavigation);
            call.resolve();
        });
    }

    @PluginMethod
    public void syncWidgets(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences.Editor ed = ctx.getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE).edit();
        ed.putString("budgetLeft", call.getString("budgetLeft", "₹0"));
        ed.putString("budgetSub", call.getString("budgetSub", "Monthly budget"));
        ed.putInt("budgetPct", call.getInt("budgetPct", 0));
        ed.putString("splitsValue", call.getString("splitsValue", "0"));
        ed.putString("splitsSub", call.getString("splitsSub", "0 active splits"));
        ed.putString("alternativesValue", call.getString("alternativesValue", "0"));
        ed.putString("alternativesSub", call.getString("alternativesSub", "0 alternatives verified"));
        ed.apply();

        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        BudgetLeftWidgetProvider.updateAll(ctx, mgr);
        SplitsWidgetProvider.updateAll(ctx, mgr);
        AlternativesWidgetProvider.updateAll(ctx, mgr);
        call.resolve(new JSObject().put("synced", true));
    }

    @PluginMethod
    public void openAssistantSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_VOICE_INPUT_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (Exception e) {
            Intent fallback = new Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS);
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(fallback);
        }
        call.resolve(new JSObject().put("opened", true));
    }

    @PluginMethod
    public void pinWidget(PluginCall call) {
        String widget = call.getString("widget", "budget");
        Context ctx = getContext();
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        Class<?> cls = BudgetLeftWidgetProvider.class;
        if ("splits".equals(widget)) cls = SplitsWidgetProvider.class;
        else if ("alternatives".equals(widget)) cls = AlternativesWidgetProvider.class;

        boolean requested = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && mgr.isRequestPinAppWidgetSupported()) {
            requested = mgr.requestPinAppWidget(new ComponentName(ctx, cls), null, null);
        }
        call.resolve(new JSObject().put("requested", requested));
    }

    @PluginMethod
    public void shareToWhatsApp(PluginCall call) {
        String text = call.getString("text", "");
        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        send.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

        for (String pkg : new String[] { "com.whatsapp", "com.whatsapp.w4b" }) {
            try {
                pm.getPackageInfo(pkg, 0);
                send.setPackage(pkg);
                ctx.startActivity(send);
                call.resolve(new JSObject().put("target", pkg));
                return;
            } catch (PackageManager.NameNotFoundException ignored) { }
        }
        Intent chooser = Intent.createChooser(send, "Share with WhatsApp group");
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(chooser);
        call.resolve(new JSObject().put("target", "chooser"));
    }

    @PluginMethod
    public void shareToWhatsAppNumber(PluginCall call) {
        String rawPhone = call.getString("phone", "");
        String text = call.getString("text", "");
        String digits = rawPhone.replaceAll("[^0-9]", "");
        if (digits.length() == 10) digits = "91" + digits;
        if (digits.isEmpty()) {
            call.reject("Invalid phone number");
            return;
        }
        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();
        Uri uri = Uri.parse("https://api.whatsapp.com/send?phone=" + digits + "&text=" + Uri.encode(text));
        Intent view = new Intent(Intent.ACTION_VIEW, uri);
        view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

        for (String pkg : new String[] { "com.whatsapp", "com.whatsapp.w4b" }) {
            try {
                pm.getPackageInfo(pkg, 0);
                view.setPackage(pkg);
                ctx.startActivity(view);
                call.resolve(new JSObject().put("target", pkg).put("phone", digits));
                return;
            } catch (PackageManager.NameNotFoundException ignored) { }
        }
        view.setPackage(null);
        ctx.startActivity(view);
        call.resolve(new JSObject().put("target", "browser").put("phone", digits));
    }

    @PluginMethod
    public void pickContact(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
        try {
            startActivityForResult(call, intent, "handlePickContact");
        } catch (Exception e) {
            call.reject("Contacts picker unavailable", e);
        }
    }

    @ActivityCallback
    private void handlePickContact(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        Uri contactUri = result.getData().getData();
        String[] projection = new String[] {
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        };
        try (Cursor cursor = getContext().getContentResolver().query(contactUri, projection, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME);
                int numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER);
                String name = nameIdx >= 0 ? cursor.getString(nameIdx) : "";
                String phone = numIdx >= 0 ? cursor.getString(numIdx) : "";
                call.resolve(new JSObject().put("name", name != null ? name.trim() : "").put("phone", phone != null ? phone.trim() : ""));
                return;
            }
        } catch (Exception e) {
            call.reject("Could not read selected contact", e);
            return;
        }
        call.resolve(new JSObject().put("cancelled", true));
    }

    private boolean isNotificationListenerEnabled() {
        Context ctx = getContext();
        String pkg = ctx.getPackageName();
        String flat = Settings.Secure.getString(ctx.getContentResolver(), "enabled_notification_listeners");
        if (flat == null || flat.isEmpty()) return false;
        for (String item : flat.split(":")) {
            ComponentName cn = ComponentName.unflattenFromString(item);
            if (cn != null && pkg.equals(cn.getPackageName())) return true;
        }
        return false;
    }

    @PluginMethod
    public void setBankConfig(PluginCall call) {
        String numbers = call.getString("numbers", "");
        boolean autoLog = Boolean.TRUE.equals(call.getBoolean("autoLog", true));
        List<String> sanitized = BankSmsParser.sanitizeNumbers(numbers);
        String joined = String.join(", ", sanitized);
        getContext().getSharedPreferences(BitNotificationListener.PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(BitNotificationListener.KEY_NUMBERS, joined)
            .putBoolean(BitNotificationListener.KEY_AUTO_LOG, autoLog)
            .apply();
        call.resolve(new JSObject().put("numbers", joined).put("count", sanitized.size()).put("autoLog", autoLog));
    }

    @PluginMethod
    public void getBankStatus(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(BitNotificationListener.PREFS, Context.MODE_PRIVATE);
        int pendingCount = 0;
        try {
            pendingCount = new JSONArray(prefs.getString(BitNotificationListener.KEY_PENDING, "[]")).length();
        } catch (Exception ignored) { }
        call.resolve(new JSObject()
            .put("notificationEnabled", isNotificationListenerEnabled())
            .put("smsGranted", getPermissionState("sms") == PermissionState.GRANTED)
            .put("numbers", prefs.getString(BitNotificationListener.KEY_NUMBERS, ""))
            .put("autoLog", prefs.getBoolean(BitNotificationListener.KEY_AUTO_LOG, true))
            .put("pendingCount", pendingCount));
    }

    @PluginMethod
    public void openNotificationAccessSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (Exception e) {
            Intent fallback = new Intent(Settings.ACTION_SETTINGS);
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(fallback);
        }
        call.resolve(new JSObject().put("opened", true));
    }

    @PluginMethod
    public void drainPendingDebits(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(BitNotificationListener.PREFS, Context.MODE_PRIVATE);
        JSArray out = new JSArray();
        try {
            JSONArray pending = new JSONArray(prefs.getString(BitNotificationListener.KEY_PENDING, "[]"));
            for (int i = 0; i < pending.length(); i++) {
                JSONObject item = pending.optJSONObject(i);
                if (item != null) out.put(new JSObject(item.toString()));
            }
            if (pending.length() > 0) {
                prefs.edit().putString(BitNotificationListener.KEY_PENDING, "[]").apply();
            }
        } catch (Exception ignored) { }
        call.resolve(new JSObject().put("entries", out));
    }

    @PluginMethod
    public void scanBankSms(PluginCall call) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            requestPermissionForAlias("sms", call, "handleSmsPermission");
            return;
        }
        performSmsScan(call);
    }

    @PermissionCallback
    private void handleSmsPermission(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            performSmsScan(call);
        } else {
            call.reject("SMS permission denied");
        }
    }

    private void performSmsScan(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(BitNotificationListener.PREFS, Context.MODE_PRIVATE);
        List<String> numbers = BankSmsParser.sanitizeNumbers(prefs.getString(BitNotificationListener.KEY_NUMBERS, ""));
        if (numbers.isEmpty()) {
            call.reject("Save your bank number or last 4 digits first");
            return;
        }
        int days = Math.max(1, Math.min(90, call.getInt("days", 31)));
        long sinceMs = System.currentTimeMillis() - (days * 86_400_000L);
        JSArray found = new JSArray();
        Set<String> seen = new HashSet<>();
        int scanned = 0;

        String[] projection = new String[] { Telephony.Sms.Inbox.BODY, Telephony.Sms.Inbox.DATE };
        String selection = Telephony.Sms.Inbox.DATE + " >= ?";
        String[] selectionArgs = new String[] { String.valueOf(sinceMs) };
        String sortOrder = Telephony.Sms.Inbox.DATE + " DESC";

        try (Cursor cursor = getContext().getContentResolver().query(
            Telephony.Sms.Inbox.CONTENT_URI, projection, selection, selectionArgs, sortOrder)) {
            if (cursor != null) {
                int bodyIdx = cursor.getColumnIndex(Telephony.Sms.Inbox.BODY);
                int dateIdx = cursor.getColumnIndex(Telephony.Sms.Inbox.DATE);
                while (cursor.moveToNext() && scanned < 600) {
                    scanned++;
                    String body = bodyIdx >= 0 ? cursor.getString(bodyIdx) : "";
                    long ts = dateIdx >= 0 ? cursor.getLong(dateIdx) : System.currentTimeMillis();
                    JSONObject parsed = BankSmsParser.parse(body, numbers, ts, "sms");
                    if (parsed == null) continue;
                    String key = parsed.optString("dedupeKey", "");
                    if (!key.isEmpty() && seen.add(key)) {
                        found.put(new JSObject(parsed.toString()));
                    }
                }
            }
        } catch (Exception e) {
            call.reject("Could not read SMS inbox", e);
            return;
        }
        call.resolve(new JSObject().put("entries", found).put("scannedCount", scanned));
    }

    @PluginMethod
    public void getSharedIntent(PluginCall call) {
        JSObject out = new JSObject();
        if (pendingSharedText != null) out.put("text", pendingSharedText);
        if (pendingSharedUri != null) out.put("uri", pendingSharedUri);
        pendingSharedText = null;
        pendingSharedUri = null;
        call.resolve(out);
    }
}
