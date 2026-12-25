package uz.registan.globus;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.util.regex.Pattern;

/** Manzil satridagi matn: tayyor havola, sayt nomi yoki Google qidiruvi. */
final class Address {
    private static final Pattern HOST = Pattern.compile(
            "(?i)^(localhost|(\\d{1,3}\\.){3}\\d{1,3}|([\\p{L}\\p{N}-]+\\.)+\\p{L}{2,})(:\\d{1,5})?([/?#].*)?$");

    static String resolve(String input) {
        String text = input.trim();
        if (text.isEmpty()) return null;
        if (text.regionMatches(true, 0, "http://", 0, 7) || text.regionMatches(true, 0, "https://", 0, 8)) {
            return text;
        }
        if (text.indexOf(' ') < 0 && HOST.matcher(text).matches()) return "https://" + text;
        try {
            return "https://www.google.com/search?q=" + URLEncoder.encode(text, "UTF-8");
        } catch (UnsupportedEncodingException e) {
            throw new AssertionError(e);
        }
    }
}
