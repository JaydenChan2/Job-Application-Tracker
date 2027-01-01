package com.jobtracker.worker.http;

import java.time.Duration;

/** Thread.sleep, replaceable in tests. */
@FunctionalInterface
interface Sleeper {

    void sleep(Duration duration) throws InterruptedException;
}
