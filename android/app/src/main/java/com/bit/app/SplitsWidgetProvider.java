package com.bit.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class SplitsWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        SharedPreferences prefs = ctx.getSharedPreferences(BitChrome.WIDGET_PREFS, Context.MODE_PRIVATE);
        String value = prefs.getString("splitsValue", "0");
        String sub = prefs.getString("splitsSub", "0 active splits");
        for (int id : ids) {
            RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.widget_splits);
            rv.setTextViewText(R.id.widget_splits_value, value);
            rv.setTextViewText(R.id.widget_splits_sub, sub);
            Intent open = new Intent(ctx, MainActivity.class);
            PendingIntent pi = PendingIntent.getActivity(ctx, 202, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            rv.setOnClickPendingIntent(R.id.widget_splits_root, pi);
            mgr.updateAppWidget(id, rv);
        }
    }

    static void updateAll(Context ctx, AppWidgetManager mgr) {
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, SplitsWidgetProvider.class));
        if (ids.length > 0) new SplitsWidgetProvider().onUpdate(ctx, mgr, ids);
    }
}
