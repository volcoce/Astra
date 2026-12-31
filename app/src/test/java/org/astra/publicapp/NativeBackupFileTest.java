package org.astra.publicapp;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class NativeBackupFileTest {
    @Test
    public void splitsTheNameFromTheUntouchedContent() {
        NativeBackupFile file = NativeBackupFile.parse("astra.json\n{\"note\":\"é\\n☽\"}\n");
        assertEquals("astra.json", file.name);
        assertEquals("{\"note\":\"é\\n☽\"}\n", file.text);
        assertEquals("astra-journal.json", NativeBackupFile.parse("astra-journal.json\n{}").name);
    }

    @Test
    public void rejectsUnknownNamesAndEmptyContent() {
        for (String message : new String[] {null, "", "astra.json", "astra.json\n", "\n{}", "other.json\n{}",
                "../astra.json\n{}", "ASTRA.json\n{}"}) {
            assertNull(message, NativeBackupFile.parse(message));
        }
    }
}
