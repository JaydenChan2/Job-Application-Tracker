package com.jobtracker.worker.source;

import java.util.List;
import java.util.Set;

/**
 * @param postings postings that were downloaded
 * @param unchanged keys of stored postings that are still up and didn't need downloading
 */
public record FetchResult(List<Posting> postings, Set<String> unchanged) {}
