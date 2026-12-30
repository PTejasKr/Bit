package com.bit.app;

import android.content.Context;
import android.os.CancellationSignal;
import androidx.annotation.NonNull;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.util.concurrent.Executors;

/**
 * Native Google Sign-In powered by Android Credential Manager.
 * Requires the user's Google Cloud OAuth 2.0 Web Client ID (no hardcoded third-party IDs).
 */
@CapacitorPlugin(name = "BitAuth")
public class BitAuth extends Plugin {

    @PluginMethod
    public void signInGoogle(PluginCall call) {
        String webClientId = call.getString("webClientId", "").trim();
        if (webClientId.isEmpty() || !webClientId.endsWith(".apps.googleusercontent.com")) {
            call.reject("Enter a valid Google OAuth Web Client ID ending in .apps.googleusercontent.com");
            return;
        }
        Context context = getActivity();
        if (context == null) {
            call.reject("Activity unavailable");
            return;
        }
        CredentialManager manager = CredentialManager.create(context);
        GetGoogleIdOption googleIdOption = new GetGoogleIdOption.Builder()
            .setServerClientId(webClientId)
            .setFilterByAuthorizedAccounts(false)
            .setAutoSelectEnabled(false)
            .build();
        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(googleIdOption)
            .build();

        CancellationSignal signal = new CancellationSignal();
        manager.getCredentialAsync(
            context,
            request,
            signal,
            Executors.newSingleThreadExecutor(),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse response) {
                    Credential credential = response.getCredential();
                    if (credential instanceof CustomCredential
                        && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                        try {
                            GoogleIdTokenCredential id = GoogleIdTokenCredential.createFrom(credential.getData());
                            JSObject out = new JSObject()
                                .put("email", id.getId())
                                .put("displayName", id.getDisplayName() != null ? id.getDisplayName() : "")
                                .put("givenName", id.getGivenName() != null ? id.getGivenName() : "")
                                .put("familyName", id.getFamilyName() != null ? id.getFamilyName() : "")
                                .put("picture", id.getProfilePictureUri() != null ? id.getProfilePictureUri().toString() : "");
                            call.resolve(out);
                            return;
                        } catch (Exception e) {
                            call.reject("Could not parse Google credential", e);
                            return;
                        }
                    }
                    call.reject("Unexpected credential type received");
                }

                @Override
                public void onError(@NonNull GetCredentialException e) {
                    call.reject(e.getMessage() != null ? e.getMessage() : "Google sign-in cancelled");
                }
            }
        );
    }

    @PluginMethod
    public void signOutGoogle(PluginCall call) {
        Context context = getActivity();
        if (context == null) {
            call.resolve();
            return;
        }
        CredentialManager manager = CredentialManager.create(context);
        manager.clearCredentialStateAsync(
            new ClearCredentialStateRequest(),
            new CancellationSignal(),
            Executors.newSingleThreadExecutor(),
            new CredentialManagerCallback<Void, ClearCredentialException>() {
                @Override
                public void onResult(Void unused) {
                    call.resolve(new JSObject().put("signedOut", true));
                }

                @Override
                public void onError(@NonNull ClearCredentialException e) {
                    call.resolve(new JSObject().put("signedOut", true));
                }
            }
        );
    }
}
