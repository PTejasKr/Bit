package com.bit.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class BudgetLeftWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        SharedPreferences prefs = ctx.getSharedPreferences(BitChrome.WIDGET_PREFS, Context.MODE_PRIVATE);
        String value = prefs.getString("budgetLeft", "Open bit");
        String sub = prefs.getString("budgetSub", "Monthly budget");
        int pct = prefs.getInt("budgetPct", 0);
        for (int id : ids) {
            RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.widget_budget_left);
            rv.setTextViewText(R.id.widget_budget_value, value);
            rv.setTextViewText(R.id.widget_budget_sub, sub);
            rv.setProgressBar(R.id.widget_budget_progress, 100, pct, false);
            Intent open = new Intent(ctx, MainActivity.class);
            PendingIntent pi = PendingIntent.getActivity(ctx, 201, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            rv.setOnClickPendingIntent(R.id.widget_budget_root, pi);
            mgr.updateAppWidget(id, rv);
        }
    }

    static void updateAll(Context ctx, AppWidgetManager mgr) {
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, BudgetLeftWidgetProvider.class));
        if (ids.length > 0) new BudgetLeftWidgetProvider().onUpdate(ctx, mgr, ids);
    }
}
