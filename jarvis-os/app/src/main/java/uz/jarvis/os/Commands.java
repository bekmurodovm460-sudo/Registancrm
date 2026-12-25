package uz.jarvis.os;

import java.util.List;
import java.util.Locale;

/** Turns a spoken or typed phrase into an action. Has no Android dependencies. */
final class Commands {
    enum Type { OPEN_APP, DIAL, SEARCH_WEB, SETTINGS }

    static final class Command {
        final Type type;
        final String argument;

        Command(Type type, String argument) {
            this.type = type;
            this.argument = argument;
        }
    }

    static Command parse(String input, List<String> appNames) {
        String text = input.trim().toLowerCase(Locale.ROOT);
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
}
