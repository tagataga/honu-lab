FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS node
FROM eclipse-temurin:25-jre-noble@sha256:22979b66470fe2b26bfe2716793388ddcc131cc6965772f1d0383c8154138fdd
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY lib/ /app/lib/
COPY eng.traineddata /app/tessdata/eng.traineddata
COPY --chmod=0555 recognize /app/recognize
ENV HOME=/tmp AUDIVERIS_BIN=/app/recognize TESSDATA_PREFIX=/app/tessdata PARTLAB_PORT=17644 PARTLAB_PRIVATE=1
RUN node --version && chmod -R a+rX /app
COPY server.cjs /app/server.cjs
USER 10001:10001
ENTRYPOINT ["/usr/local/bin/node","/app/server.cjs"]
