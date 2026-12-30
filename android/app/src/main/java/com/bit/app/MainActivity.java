package com.bit.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BitChrome.class);
        registerPlugin(BitData.class);
        registerPlugin(BitAuth.class);
        super.onCreate(savedInstanceState);
        BitNotificationListener.onNewDebitCallback = () -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().post(() ->
                    getBridge().getWebView().evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('bit:debit'));",
                        null
                    )
                );
            }
        };
        handleIncomingIntent(getIntent(), false);
    }

    @Override
    protected void onDestroy() {
        BitNotificationListener.onNewDebitCallback = null;
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent, true);
    }

    private void handleIncomingIntent(Intent intent, boolean dispatchNow) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_SEND.equals(action)) {
            String text = intent.getStringExtra(Intent.EXTRA_TEXT);
            Uri stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (text != null) BitChrome.pendingSharedText = text;
            if (stream != null) BitChrome.pendingSharedUri = stream.toString();
            if (dispatchNow && getBridge() != null && getBridge().getWebView() != null && text != null) {
                String safe = JSONObject.quote(text);
                getBridge().getWebView().post(() ->
                    getBridge().getWebView().evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('bit:shared',{detail:{text:" + safe + "}}));",
                        null
                    )
                );
            }
        }
    }
}
