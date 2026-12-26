# syntax=docker/dockerfile:1

# The libraries are built first, with an empty program, so that a change of our
# own code does not build them again.
FROM rust:1-bookworm AS api-libraries
WORKDIR /app
COPY api/Cargo.toml api/Cargo.lock ./
RUN mkdir src && printf 'fn main() {}\n' > src/main.rs

FROM api-libraries AS api-dev
RUN rustup component add rustfmt clippy
RUN cargo build --locked
COPY api/ ./
RUN cargo build --locked
ENV BIND_ADDR=0.0.0.0:8080 \
    PATH="/app/target/debug:${PATH}"
EXPOSE 8080
CMD ["/app/target/debug/skill-trail", "serve"]

FROM api-libraries AS api-build
RUN cargo build --release --locked
COPY api/ ./
RUN cargo build --release --locked

FROM node:24-bookworm-slim AS web-deps
RUN npm install --global pnpm@11.28.5
WORKDIR /app
COPY web/package.json web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./

FROM web-deps AS web-dev
ENV HOST=0.0.0.0
EXPOSE 5173
CMD ["pnpm", "dev"]

FROM web-deps AS web-build
# The server sends the compressed copies, which makes the first visit much shorter.
RUN pnpm build && gzip --best --keep dist/assets/*.js dist/assets/*.css

FROM debian:bookworm-slim AS runtime
ARG REVISION=local
ARG SOURCE=https://github.com/divanchyshyn/skill-trail
LABEL org.opencontainers.image.source=$SOURCE \
      org.opencontainers.image.revision=$REVISION
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --create-home app
COPY --from=api-build /app/target/release/skill-trail /usr/local/bin/skill-trail
COPY --from=web-build /app/dist /app/web
ENV BIND_ADDR=0.0.0.0:8080
ENV STATIC_DIR=/app/web
EXPOSE 8080
USER app
CMD ["skill-trail", "serve"]
