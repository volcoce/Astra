package org.astra.publicapp;

import android.content.Context;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Compiled only in the opt-in isolated debug variant; armed in-process by instrumentation. */
final class StorageBoundaryProbe {
    private static volatile String armed, reached;
    private static final CountDownLatch NEVER = new CountDownLatch(1);
    private StorageBoundaryProbe() {}

    static void arm(Context context, String phase) {
        if (!BuildConfig.ENCRYPTED_STORAGE_TEST
                || !"org.astra.publicapp.preview.storagetest".equals(context.getPackageName())
                || armed != null || !phase.matches("boundary-(first-write|native-commit|readback|marker|cleanup)")) {
            throw new AssertionError("invalid isolated boundary probe");
        }
        armed = phase;
    }

    static boolean reached(String phase) { return phase.equals(reached); }

    static void beforeWrite(File base, FileOutputStream output, byte[] envelope) throws IOException {
        if (!"boundary-first-write".equals(armed)) return;
        if (base.exists() || envelope.length <= 32) throw new IOException("not the first vault write");
        // Interrupt the actual AtomicFile output, not a separately recreated file.
        output.write(envelope, 0, 32);
        output.getFD().sync();
        park(armed);
    }

    static void afterWrite(File base) throws IOException {
        if (!"boundary-native-commit".equals(armed)) return;
        if (!base.isFile()) throw new IOException("vault commit missing");
        // Real finishWrite returned, before the vault's authenticated read-back.
        park(armed);
    }

    private static void park(String phase) throws IOException {
        reached = phase;
        try { NEVER.await(120, TimeUnit.SECONDS); }
        catch (InterruptedException error) { Thread.currentThread().interrupt(); throw new IOException(error); }
        throw new IOException("host did not stop at native boundary");
    }

    /**
     * Stop the migration at one real localStorage call, then let nothing else be written. The packaged
     * script is untouched: this runs before it, in the armed process only.
     */
    static String pageScript() {
        String phase = armed;
        if (phase == null) return "";
        String stop = "window.__astraStorageProbe='" + phase + "';throw Error('synthetic boundary');";
        switch (phase) {
            case "boundary-readback": // Vault opened and authenticated; ownership marker not written yet.
                return wrap("setItem", "astra-native-storage-v1", stop);
            case "boundary-marker": // Marker written; legacy copy still present.
                return wrap("setItem", "astra-native-storage-v1", "original.apply(this,args);" + stop);
            case "boundary-cleanup": // Legacy copy removed; confirmation still pending.
                return wrap("removeItem", "astra-public-v1", "original.apply(this,args);" + stop);
            default: return "";
        }
    }

    private static String wrap(String method, String key, String action) {
        return "(()=>{const original=Storage.prototype." + method + ";Storage.prototype." + method
                + "=function(...args){if(args[0]==='" + key + "'){" + action + "}return original.apply(this,args)}})();";
    }
}
