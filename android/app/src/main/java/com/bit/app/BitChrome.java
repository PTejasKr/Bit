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
    @PluginMethod
    public void setTheme(PluginCall call) {
        boolean light = Boolean.TRUE.equals(call.getBoolean("light"));
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            // Older Android versions cannot draw dark navigation icons.
            boolean lightNavigation = light && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O;
            int background = Color.parseColor(light ? "#EDF3F2" : "#0B1216");
            window.setBackgroundDrawable(new ColorDrawable(background));
            if (Build.VERSION.SDK_INT < 35) {
                window.setStatusBarColor(background);
                window.setNavigationBarColor(lightNavigation ? background : Color.parseColor("#0B1216"));
            }
            WindowInsetsControllerCompat insets = WindowCompat.getInsetsController(window, window.getDecorView());
            insets.setAppearanceLightStatusBars(light);
            insets.setAppearanceLightNavigationBars(lightNavigation);
            call.resolve();
        });
    }
}
