package com.jobtracker.worker.board;

import java.util.Locale;

/** A company's job board. {@code builtIn} is false for boards that users added. */
public record Board(Provider provider, String slug, String name, boolean builtIn) {

    /** Identifies the board across the API and the worker: provider:slug, lowercased. */
    public String key() {
        return provider.id() + ":" + slug.toLowerCase(Locale.ROOT);
    }

    /** For logs, which are public when the worker runs in GitHub Actions. */
    public String label() {
        return builtIn ? key() : provider.id() + ":(added by a user)";
    }
}
