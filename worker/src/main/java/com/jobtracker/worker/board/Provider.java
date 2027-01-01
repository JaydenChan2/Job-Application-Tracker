package com.jobtracker.worker.board;

import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;

public enum Provider {
    GREENHOUSE,
    LEVER,
    ASHBY;

    /** Lowercase name, as stored in the database. */
    public String id() {
        return name().toLowerCase(Locale.ROOT);
    }

    public static Optional<Provider> fromId(String id) {
        return Arrays.stream(values()).filter(p -> p.id().equals(id)).findFirst();
    }
}
