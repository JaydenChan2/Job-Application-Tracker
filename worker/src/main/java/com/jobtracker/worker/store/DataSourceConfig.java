package com.jobtracker.worker.store;

import com.jobtracker.worker.WorkerProperties;
import com.zaxxer.hikari.HikariDataSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class DataSourceConfig {

    // Small, because the hosted database allows few connections and the API needs some too.
    private static final int MAX_CONNECTIONS = 4;

    @Bean
    HikariDataSource dataSource(WorkerProperties properties) {
        DatabaseUrl url = DatabaseUrl.parse(properties.databaseUrl());
        var dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(url.jdbcUrl());
        dataSource.setUsername(url.username());
        dataSource.setPassword(url.password());
        dataSource.setMaximumPoolSize(MAX_CONNECTIONS);
        // Every board's thread may want a connection at once, so allow some queueing.
        dataSource.setConnectionTimeout(60_000);
        return dataSource;
    }
}
