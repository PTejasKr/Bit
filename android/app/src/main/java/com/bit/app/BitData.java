package com.bit.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "BitData")
public class BitData extends Plugin {
    private static final String ALIAS = "bit.sarvam.credentials";
    private static final int MAX_BACKUP_BYTES = 5 * 1024 * 1024;

    @PluginMethod
    public void saveBackup(PluginCall call) {
        String text = call.getString("text", "");
        if (text.isEmpty() || text.getBytes(StandardCharsets.UTF_8).length > MAX_BACKUP_BYTES) {
            call.reject("Invalid backup size");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("name", "bit-backup.json"));
        try {
            startActivityForResult(call, intent, "backupDestination");
        } catch (RuntimeException error) {
            call.reject("Could not open the file picker");
        }
    }

    @ActivityCallback
    private void backupDestination(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        Intent intent = result.getData();
        if (intent == null || intent.getData() == null) {
            call.reject("Missing backup destination");
            return;
        }
        try (OutputStream output = getContext().getContentResolver().openOutputStream(intent.getData(), "wt")) {
            if (output == null) throw new IllegalStateException("Missing output stream");
            output.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
        } catch (Exception error) {
            call.reject("Could not write the backup");
            return;
        }
        call.resolve(new JSObject().put("saved", true));
    }

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences("bit.credentials", Context.MODE_PRIVATE);
    }

    private SecretKey encryptionKey(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(ALIAS, null);
        if (existing != null || !create) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build());
        return generator.generateKey();
    }

    @PluginMethod
    public void readKey(PluginCall call) {
        try {
            SharedPreferences store = preferences();
            String ciphertext = store.getString("value", null);
            String value = "";
            if (ciphertext != null) {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                byte[] iv = Base64.decode(store.getString("iv", ""), Base64.NO_WRAP);
                cipher.init(Cipher.DECRYPT_MODE, encryptionKey(false), new GCMParameterSpec(128, iv));
                value = new String(cipher.doFinal(Base64.decode(ciphertext, Base64.NO_WRAP)), StandardCharsets.UTF_8);
            }
            call.resolve(new JSObject().put("value", value));
        } catch (Exception error) {
            call.reject("Could not read the stored key");
        }
    }

    @PluginMethod
    public void storeKey(PluginCall call) {
        String value = call.getString("value", "");
        try {
            SharedPreferences.Editor update = preferences().edit();
            if (value.isEmpty()) {
                update.remove("value").remove("iv");
            } else {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, encryptionKey(true));
                byte[] ciphertext = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
                update.putString("value", Base64.encodeToString(ciphertext, Base64.NO_WRAP))
                    .putString("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP));
            }
            if (!update.commit()) throw new IllegalStateException("Could not save the stored key");
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not save the key on this device");
        }
    }
}
