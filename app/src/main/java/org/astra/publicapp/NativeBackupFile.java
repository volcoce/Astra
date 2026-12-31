package org.astra.publicapp;

/** One export sent by the page: the suggested file name, a line feed, then the exact JSON text. */
final class NativeBackupFile {
    final String name;
    final String text;

    private NativeBackupFile(String name, String text) {
        this.name = name;
        this.text = text;
    }

    static NativeBackupFile parse(String message) {
        int split = message == null ? -1 : message.indexOf('\n');
        if (split < 0 || split == message.length() - 1) return null;
        String name = message.substring(0, split);
        if (!"astra.json".equals(name) && !"astra-journal.json".equals(name)) return null;
        return new NativeBackupFile(name, message.substring(split + 1));
    }
}
