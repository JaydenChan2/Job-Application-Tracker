package com.jobtracker.worker.store;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class DatabaseUrlTest {

    @Test
    void convertsAHostedUrlAndRequiresTls() {
        var url = DatabaseUrl.parse("postgresql://app.ref:p%40ss+1@db.example.com:6543/postgres?pgbouncer=true&connection_limit=1");
        assertThat(url.jdbcUrl()).isEqualTo("jdbc:postgresql://db.example.com:6543/postgres?sslmode=require");
        assertThat(url.username()).isEqualTo("app.ref");
        assertThat(url.password()).isEqualTo("p@ss+1");
        assertThat(url.toString()).doesNotContain("p@ss");
    }

    @Test
    void convertsALocalUrl() {
        var url = DatabaseUrl.parse("postgres://jobtracker@localhost/jobtracker?schema=test");
        assertThat(url.jdbcUrl()).isEqualTo("jdbc:postgresql://localhost:5432/jobtracker?currentSchema=test");
        assertThat(url.password()).isNull();
    }

    @Test
    void keepsAnExplicitSslMode() {
        assertThat(DatabaseUrl.parse("postgresql://u:p@postgres:5432/db?sslmode=disable").jdbcUrl()).endsWith("?sslmode=disable");
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "mysql://u:secret@h/db", "postgresql://u:sec ret@h/db", "nonsense"})
    void rejectsOtherValuesWithoutRepeatingThem(String value) {
        assertThatThrownBy(() -> DatabaseUrl.parse(value))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageStartingWith("DATABASE_URL")
                .hasMessageNotContaining("sec")
                .hasNoCause();
    }
}
