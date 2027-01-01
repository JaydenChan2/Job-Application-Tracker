package com.jobtracker.worker.http;

/** A board couldn't be read. The message is shown to users. */
public class BoardRequestException extends RuntimeException {

    public BoardRequestException(String message) {
        super(message);
    }

    public BoardRequestException(String message, Throwable cause) {
        super(message, cause);
    }
}
