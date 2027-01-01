package com.jobtracker.worker;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * A real Postgres with the Prisma migrations applied, in a schema of its own.
 * Runs in Docker via Testcontainers, or on the server given by TEST_DATABASE_URL
 * (for machines without Docker). Applying the actual migrations means the tests
 * fail if the entities and the Prisma schema drift apart.
 */
final class TestDatabase {

    private static final Path MIGRATIONS = Path.of("../backend/prisma/migrations");

    private TestDatabase() {}

    /** DATABASE_URL of a fresh schema, removed again when the tests finish. */
    static String create() throws SQLException, IOException {
        String server = System.getenv("TEST_DATABASE_URL");
        if (server == null) {
            var container = new PostgreSQLContainer("postgres:16-alpine");
            container.start(); // Testcontainers removes it when the JVM exits
            server = "postgresql://%s:%s@%s:%d/%s".formatted(
                    container.getUsername(),
                    container.getPassword(),
                    container.getHost(),
                    container.getFirstMappedPort(),
                    container.getDatabaseName());
        }
        String base = server;
        String schema = "worker_test_" + UUID.randomUUID().toString().replace("-", "");
        try (Connection db = connect(base); var statement = db.createStatement()) {
            statement.execute("create schema " + schema);
            statement.execute("set search_path to " + schema);
            for (Path migration : migrations()) statement.execute(Files.readString(migration));
        }
        Runtime.getRuntime().addShutdownHook(new Thread(() -> drop(base, schema)));
        return base + "?schema=" + schema + "&sslmode=disable";
    }

    private static void drop(String server, String schema) {
        try (Connection db = connect(server); var statement = db.createStatement()) {
            statement.execute("drop schema " + schema + " cascade");
        } catch (SQLException e) {
            // The container is already gone, and the schema with it.
        }
    }

    private static Connection connect(String url) throws SQLException {
        var uri = java.net.URI.create(url);
        String[] login = uri.getUserInfo().split(":", 2);
        return DriverManager.getConnection(
                "jdbc:postgresql://" + uri.getHost() + ":" + uri.getPort() + uri.getPath(),
                login[0],
                login.length > 1 ? login[1] : "");
    }

    private static List<Path> migrations() throws IOException {
        try (Stream<Path> folders = Files.list(MIGRATIONS)) {
            return folders.filter(Files::isDirectory).sorted().map(f -> f.resolve("migration.sql")).toList();
        }
    }
}
