package com.bit.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class AlternativesWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        SharedPreferences prefs = ctx.getSharedPreferences(BitChrome.WIDGET_PREFS, Context.MODE_PRIVATE);
        String value = prefs.getString("alternativesValue", "0");
        String sub = prefs.getString("alternativesSub", "0 alternatives verified");
        for (int id : ids) {
            RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.widget_alternatives);
            rv.setTextViewText(R.id.widget_alt_value, value);
            rv.setTextViewText(R.id.widget_alt_sub, sub);
            Intent open = new Intent(ctx, MainActivity.class);
            PendingIntent pi = PendingIntent.getActivity(ctx, 203, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            rv.setOnClickPendingIntent(R.id.widget_alt_root, pi);
            mgr.updateAppWidget(id, rv);
        }
    }

    static void updateAll(Context ctx, AppWidgetManager mgr) {
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, AlternativesWidgetProvider.class));
        if (ids.length > 0) new AlternativesWidgetProvider().onUpdate(ctx, mgr, ids);
    }
}
