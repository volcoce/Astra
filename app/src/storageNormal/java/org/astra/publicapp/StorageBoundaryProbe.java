package org.astra.publicapp;

import android.content.Context;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

/** Release and ordinary Preview: no fault injection. */
final class StorageBoundaryProbe {
    private StorageBoundaryProbe() {}
    static void arm(Context context, String phase) { throw new AssertionError("isolated test build required"); }
    static boolean reached(String phase) { return false; }
    static void beforeWrite(File base, FileOutputStream output, byte[] envelope) throws IOException {}
    static void afterWrite(File base) throws IOException {}
    static String pageScript() { return ""; }
}
