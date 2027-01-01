package com.jobtracker.worker.source;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class TextTest {

    @Test
    void decodesEntities() {
        assertThat(Text.decodeEntities("Tom &amp; Jerry &#8212; &#x2022; &rsquo;s &nbsp;x")).isEqualTo("Tom & Jerry — • ’s  x");
        assertThat(Text.decodeEntities("&bogus; &#0; &#xFFFFFFF; &#99999999999;"))
                .isEqualTo("&bogus; &#0; &#xFFFFFFF; &#99999999999;");
        assertThat(Text.decodeEntities("&#36;100 C:\\x")).isEqualTo("$100 C:\\x");
    }

    @Test
    void keepsParagraphsAndBulletsLists() {
        assertThat(Text.fromHtml("<p>About us</p><ul><li>Python</li><li>SQL</li></ul>")).isEqualTo("About us\n\n• Python\n• SQL");
    }

    @Test
    void handlesGreenhousesEscapedHtml() {
        assertThat(Text.fromHtml("&lt;h2&gt;Role&lt;/h2&gt;&lt;p&gt;Build &amp;amp; ship&lt;/p&gt;")).isEqualTo("Role\nBuild & ship");
    }

    @Test
    void dropsScriptsAndExtraSpace() {
        assertThat(Text.fromHtml("<style>p{}</style><p>Hi</p><script>alert(1)</script>")).isEqualTo("Hi");
        assertThat(Text.fromHtml("<p>a   b</p><br><br><br><br><p>c</p>")).isEqualTo("a b\n\nc");
        assertThat(Text.fromHtml(null)).isEmpty();
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "Pay: $25.00 - $32.50 per hour. SQL | $25.00 - $32.50 per hour",
        "Base pay $150,000 – $180,000 USD | $150,000 – $180,000 USD",
        "from US$90k to US$120k/year, plus | US$90k to US$120k/year",
        "We raised $50 million |",
    })
    void findsSalaries(String text, String expected) {
        assertThat(Text.findSalary(text)).isEqualTo(expected);
    }

    @Test
    void findsSalariesWithNonBreakingSpaces() {
        assertThat(Text.findSalary("$100,000\u00a0-\u00a0$120,000")).isEqualTo("$100,000 - $120,000");
    }

    @Test
    void truncatesWithoutSplittingAnEmoji() {
        assertThat(Text.truncate("ab🎉c", 3)).isEqualTo("ab");
        assertThat(Text.truncate("ab🎉c", 4)).isEqualTo("ab🎉");
    }

    @Test
    void removesCharactersPostgresRejects() {
        assertThat(Text.clean("\u00a0 a\0b ")).isEqualTo("ab");
    }
}
