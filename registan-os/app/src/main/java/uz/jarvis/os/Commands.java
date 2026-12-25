package uz.jarvis.os;

import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Turns a spoken or typed phrase into an action. Has no Android dependencies. */
final class Commands {
    enum Type { OPEN_APP, DIAL, SEARCH_WEB, SETTINGS, TORCH_ON, TORCH_OFF, TIME, BATTERY, CAMERA, MUSIC, ALARM, WALLPAPER, LOCK, UNLOCK, ENROLL }

    static final class Command {
        final Type type;
        final String argument;

        Command(Type type, String argument) {
            this.type = type;
            this.argument = argument;
        }
    }

    static Command parse(String input, List<String> appNames) {
        // Speech services write the Uzbek apostrophe in several ways.
        String text = input.trim().toLowerCase(Locale.ROOT).replaceAll("[ʻʼ‘’`]", "'");
        Command builtIn = builtIn(text);
        if (builtIn != null) return builtIn;
        String digits = text.replaceAll("[^0-9+]", "");
        if (digits.length() >= 3 && text.matches("[0-9+ ()-]+( (ga )?(qo'ng'iroq|tel)( qil)?)?")) {
            return new Command(Type.DIAL, digits);
        }
        String name = text.replaceAll("(ni)? (och|ochib ber)$", "").replaceAll("^(open|och) ", "").trim();
        if (name.equals("sozlamalar") || name.equals("sozlamalarni")) {
            return new Command(Type.SETTINGS, "");
        }
        for (String app : appNames) {
            if (app.toLowerCase(Locale.ROOT).equals(name)) return new Command(Type.OPEN_APP, app);
        }
        if (name.length() >= 3) {
            for (String app : appNames) {
                if (app.toLowerCase(Locale.ROOT).startsWith(name)) return new Command(Type.OPEN_APP, app);
            }
        }
        return new Command(Type.SEARCH_WEB, input.trim());
    }

    private static final Pattern ALARM =
            Pattern.compile("(?:soat )?(\\d{1,2})(?:[: ](\\d{2}))? ?(?:ga|da) budilnik( qo'y)?");

    private static Command builtIn(String text) {
        if (text.matches("markazga ulash|ulash")) return new Command(Type.ENROLL, "");
        if (text.matches("qulf rejimi( yoq)?")) return new Command(Type.LOCK, "");
        if (text.matches("chiqish|qulf rejimini o'chir")) return new Command(Type.UNLOCK, "");
        if (text.matches("(fonar|chiroq)(ni)?( yoq)?")) return new Command(Type.TORCH_ON, "");
        if (text.matches("(fonar|chiroq)(ni)? o'chir")) return new Command(Type.TORCH_OFF, "");
        if (text.matches("soat necha( bo'ldi)?")) return new Command(Type.TIME, "");
        if (text.matches("(batareya|quvvat)( qancha)?")) return new Command(Type.BATTERY, "");
        if (text.matches("kamera(ni)?( och)?|rasmga ol")) return new Command(Type.CAMERA, "");
        if (text.matches("musiqa( qo'y| och)?")) return new Command(Type.MUSIC, "");
        if (text.matches("(jonli )?fon(ni)?( qo'y)?")) return new Command(Type.WALLPAPER, "");
        if (text.matches("budilnik( qo'y)?")) return new Command(Type.ALARM, "");
        Matcher alarm = ALARM.matcher(text);
        if (alarm.matches()) {
            int hour = Integer.parseInt(alarm.group(1));
            int minute = alarm.group(2) == null ? 0 : Integer.parseInt(alarm.group(2));
            if (hour < 24 && minute < 60) return new Command(Type.ALARM, hour + ":" + minute);
        }
        return null;
    }
}
