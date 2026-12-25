package uz.jarvis.os;

/** Evaluates + - * / with the usual precedence. No Android dependencies. */
final class Calc {
    private final String s;
    private int at;

    private Calc(String s) {
        this.s = s;
    }

    static String evaluate(String expression) {
        Calc calc = new Calc(expression);
        try {
            double value = calc.sum();
            if (calc.at != calc.s.length() || Double.isNaN(value) || Double.isInfinite(value)) return "Xato";
            return new java.math.BigDecimal(value, new java.math.MathContext(12))
                    .stripTrailingZeros().toPlainString();
        } catch (NumberFormatException e) {
            return "Xato";
        }
    }

    private double sum() {
        double value = product();
        while (at < s.length() && (s.charAt(at) == '+' || s.charAt(at) == '-')) {
            value = s.charAt(at++) == '+' ? value + product() : value - product();
        }
        return value;
    }

    private double product() {
        double value = number();
        while (at < s.length() && (s.charAt(at) == '*' || s.charAt(at) == '/')) {
            value = s.charAt(at++) == '*' ? value * number() : value / number();
        }
        return value;
    }

    private double number() {
        int start = at;
        if (at < s.length() && s.charAt(at) == '-') at++;
        while (at < s.length() && (Character.isDigit(s.charAt(at)) || s.charAt(at) == '.')) at++;
        return Double.parseDouble(s.substring(start, at));
    }
}
