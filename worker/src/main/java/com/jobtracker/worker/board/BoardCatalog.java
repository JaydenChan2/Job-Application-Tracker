package com.jobtracker.worker.board;

import java.io.IOException;
import java.io.InputStream;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** The built-in companies plus every board users have added, without duplicates. */
@Component
public class BoardCatalog {

    private record Entry(String provider, String slug, String name) {}

    private final JdbcClient jdbc;
    private final List<Entry> defaults;

    BoardCatalog(JdbcClient jdbc, JsonMapper json) throws IOException {
        this.jdbc = jdbc;
        try (InputStream in = new ClassPathResource("default-boards.json").getInputStream()) {
            this.defaults = List.of(json.readValue(in, Entry[].class));
        }
    }

    public List<Board> activeBoards() {
        Map<String, Board> boards = new LinkedHashMap<>();
        add(boards, defaults, true);
        // Several users may have added the same board, with different names or casing.
        add(boards, jdbc.sql("""
                select provider, min(slug) as slug, min(name) as name
                from "JobBoard"
                group by provider, lower(slug)
                order by provider, slug
                """).query(Entry.class).list(), false);
        return List.copyOf(boards.values());
    }

    private static void add(Map<String, Board> boards, List<Entry> entries, boolean builtIn) {
        for (Entry entry : entries) {
            Provider.fromId(entry.provider())
                    .map(provider -> new Board(provider, entry.slug(), entry.name(), builtIn))
                    .ifPresent(board -> boards.putIfAbsent(board.key(), board));
        }
    }
}
