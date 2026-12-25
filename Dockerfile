FROM --platform=$BUILDPLATFORM golang:1.27-bookworm AS compiler

FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS frontend
WORKDIR /src
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY LICENSE index.html tsconfig.json vite.config.ts ./
COPY scripts/notices.mjs scripts/
COPY src/ src/
COPY public/ public/
COPY --from=compiler /usr/local/go/LICENSE /usr/local/go/PATENTS /go-notices/
ARG VERSION=dev
RUN GO_NOTICES=/go-notices npm run build

FROM compiler AS backend
WORKDIR /src
COPY go.mod main.go ./
COPY --from=frontend /src/dist dist/
ARG TARGETOS
ARG TARGETARCH
RUN CGO_ENABLED=0 GOOS="$TARGETOS" GOARCH="$TARGETARCH" go build -o /schema-editor .

FROM scratch
COPY --from=backend /schema-editor /schema-editor
USER 65532:65532
ENV HTTP_ADDR=0.0.0.0:8080
EXPOSE 8080
ENTRYPOINT ["/schema-editor"]
