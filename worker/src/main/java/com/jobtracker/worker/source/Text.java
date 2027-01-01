package com.jobtracker.worker.source;

import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Text clean-up shared by the providers. */
final class Text {

    // Java's \s leaves out the non-breaking spaces that job descriptions are full of.
    private static final String SPACE = "[\\s\\u00a0\\u202f]";

    private static final Map<String, String> ENTITIES = Map.ofEntries(
            Map.entry("amp", "&"),
            Map.entry("lt", "<"),
            Map.entry("gt", ">"),
            Map.entry("quot", "\""),
            Map.entry("apos", "'"),
            Map.entry("nbsp", " "),
            Map.entry("ndash", "–"),
            Map.entry("mdash", "—"),
            Map.entry("rsquo", "’"),
            Map.entry("lsquo", "‘"),
            Map.entry("rdquo", "”"),
            Map.entry("ldquo", "“"),
            Map.entry("hellip", "…"),
            Map.entry("bull", "•"),
            Map.entry("middot", "·"));

    private static final Pattern ENTITY = ignoreCase("&(#x[0-9a-f]+|#\\d+|[a-z]+);");
    private static final Pattern ESCAPED_TAG = ignoreCase("&lt;[a-z/]");
    private static final Pattern SCRIPT = ignoreCase("<(script|style)[^>]*>[\\s\\S]*?</\\1>");
    private static final Pattern LIST_ITEM = ignoreCase("<li[^>]*>");
    // "</li>" needs no break of its own: the next "<li>" or "</ul>" starts a new line.
    private static final Pattern BLOCK_END = ignoreCase("<(br|/p|/div|/h[1-6]|/ul|/ol|/tr)[^>]*>");
    private static final Pattern TAG = Pattern.compile("<[^>]+>");
    private static final Pattern SPACES = Pattern.compile("[ \\t\\u00a0]+");
    private static final Pattern SPACED_NEWLINE = Pattern.compile(" *\\n *");
    private static final Pattern BLANK_LINES = Pattern.compile("\\n{3,}");
    private static final Pattern EDGES = Pattern.compile("^" + SPACE + "+|" + SPACE + "+$");
    private static final Pattern REMOTE = ignoreCase("\\bremote\\b");

    private static final String AMOUNT = "\\d{1,3}(?:[,.]\\d{3})*(?:\\.\\d+)?_?k?";
    private static final Pattern SALARY = ignoreCase(("(?:US|CA|C)?\\$_?" + AMOUNT
                    + "_*(?:-|–|—|to)_*(?:US|CA|C)?\\$?_?" + AMOUNT
                    + "(?:_*(?:USD|CAD))?(?:_*(?:/|per)_*(?:hour|hr|year|yr|annum))?")
            .replace("_", SPACE));

    private Text() {}

    private static Pattern ignoreCase(String regex) {
        return Pattern.compile(regex, Pattern.CASE_INSENSITIVE);
    }

    /** Plain text from an HTML fragment, keeping paragraph and list breaks. */
    static String fromHtml(String html) {
        if (html == null) return "";
        // Greenhouse escapes its HTML ("&lt;p&gt;"), so decode once before stripping tags.
        String text = ESCAPED_TAG.matcher(html).find() ? decodeEntities(html) : html;
        text = SCRIPT.matcher(text).replaceAll(" ");
        text = LIST_ITEM.matcher(text).replaceAll("\n• ");
        text = BLOCK_END.matcher(text).replaceAll("\n");
        text = TAG.matcher(text).replaceAll(" ");
        text = decodeEntities(text);
        text = SPACES.matcher(text).replaceAll(" ");
        text = SPACED_NEWLINE.matcher(text).replaceAll("\n");
        text = BLANK_LINES.matcher(text).replaceAll("\n\n");
        return trim(text);
    }

    static String decodeEntities(String text) {
        return ENTITY.matcher(text).replaceAll(match -> {
            String code = match.group(1);
            String decoded = code.charAt(0) == '#'
                    ? decodeCodePoint(code.substring(1))
                    : ENTITIES.get(code.toLowerCase(Locale.ROOT));
            return Matcher.quoteReplacement(decoded != null ? decoded : match.group());
        });
    }

    private static String decodeCodePoint(String digits) {
        boolean hex = Character.toLowerCase(digits.charAt(0)) == 'x';
        try {
            int codePoint = hex ? Integer.parseInt(digits.substring(1), 16) : Integer.parseInt(digits);
            return codePoint > 0 && Character.isValidCodePoint(codePoint) ? Character.toString(codePoint) : null;
        } catch (NumberFormatException e) {
            return null; // too large for an int
        }
    }

    /** First pay range mentioned in the text, or null. */
    static String findSalary(String text) {
        var match = SALARY.matcher(text);
        return match.find() ? trim(match.group().replaceAll(SPACE + "+", " ")) : null;
    }

    static boolean mentionsRemote(String... parts) {
        for (String part : parts) if (part != null && REMOTE.matcher(part).find()) return true;
        return false;
    }

    static String clean(String text) {
        return trim(removeNulls(text));
    }

    static String cleanOrNull(String text) {
        String cleaned = clean(text);
        return cleaned.isEmpty() ? null : cleaned;
    }

    /** Postgres text can't hold U+0000, which does turn up in JSON. */
    static String removeNulls(String text) {
        return text == null ? "" : text.replace("\0", "");
    }

    /** Cuts to at most {@code max} chars without splitting a surrogate pair. */
    static String truncate(String text, int max) {
        if (text.length() <= max) return text;
        return text.substring(0, Character.isHighSurrogate(text.charAt(max - 1)) ? max - 1 : max);
    }

    private static String trim(String text) {
        return EDGES.matcher(text).replaceAll("");
    }
}
