package com.jobtracker.worker.store;

import com.jobtracker.worker.source.Posting;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Transient;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.springframework.data.domain.Persistable;

/** The table is defined by JobPosting in backend/prisma/schema.prisma. */
@Entity
class JobPosting implements Persistable<String> {

    @Id
    private String key;

    private String boardKey;
    private String provider;
    private String boardSlug;
    private String company;
    private String title;
    private String location;
    private boolean remote;
    private String url;
    private Instant postedAt;
    private String description;
    private String salary;
    private String employmentType;

    @Column(columnDefinition = "text[]")
    private List<String> typeLabels;

    private String version;
    private Instant updatedAt;

    // The key is assigned, not generated, so without this Spring Data would
    // run a select before every insert to find out whether the row exists.
    @Transient
    private boolean isNew = true;

    protected JobPosting() {}

    JobPosting(Posting posting) {
        key = posting.key();
        update(posting);
    }

    /** Hibernate writes the row only if this changes something. */
    final void update(Posting posting) {
        boardKey = posting.board().key();
        provider = posting.board().provider().id();
        boardSlug = posting.board().slug();
        company = posting.company();
        title = posting.title();
        location = posting.location();
        remote = posting.remote();
        url = posting.url();
        postedAt = posting.postedAt().truncatedTo(ChronoUnit.MILLIS); // the column's precision
        description = posting.description();
        salary = posting.salary();
        employmentType = posting.employmentType();
        typeLabels = List.copyOf(posting.typeLabels());
        version = posting.version();
    }

    // Runs only for inserts and real changes, which is how the API knows what to re-read.
    @PrePersist
    @PreUpdate
    void touch() {
        updatedAt = Instant.now().truncatedTo(ChronoUnit.MILLIS);
    }

    @PostLoad
    @PostPersist
    void markStored() {
        isNew = false;
    }

    @Override
    public String getId() {
        return key;
    }

    @Override
    public boolean isNew() {
        return isNew;
    }
}
