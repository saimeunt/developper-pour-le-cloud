# L'image rust:1-alpine contient tout ce qu'il faut pour compiler. Est-ce ce qu'on veut livrer ?
FROM rust:1-alpine
WORKDIR /app
COPY . .
RUN cargo build --release
CMD ["./target/release/redirecteur"]
