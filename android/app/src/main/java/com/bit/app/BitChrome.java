package com.bit.app;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BitChrome")
public class BitChrome extends Plugin {
    private static final int DARK_BACKGROUND = Color.rgb(11, 18, 22);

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
            // Older Android versions cannot draw dark navigation icons.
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
}
