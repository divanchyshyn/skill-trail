FROM rust:1-bookworm AS builder
WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY web ./web
RUN cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN useradd --system --uid 10001 --create-home app
COPY --from=builder /build/target/release/skill-trail-spike /usr/local/bin/skill-trail-spike
USER app
ENV PORT=8080
EXPOSE 8080
CMD ["/usr/local/bin/skill-trail-spike"]
