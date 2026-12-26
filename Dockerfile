FROM --platform=$BUILDPLATFORM golang:1.27-bookworm AS compiler

FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY LICENSE THIRD_PARTY_NOTICES.txt ../
COPY frontend/ ./
COPY scripts/notices.mjs ../scripts/
COPY --from=compiler /usr/local/go/LICENSE /usr/local/go/PATENTS /go-notices/
ARG VERSION=dev
RUN GO_NOTICES=/go-notices npm run build

FROM compiler AS backend
WORKDIR /src/backend
COPY backend/ ./
COPY --from=frontend /src/frontend/dist ./web/dist
ARG TARGETOS
ARG TARGETARCH
RUN CGO_ENABLED=0 GOOS="$TARGETOS" GOARCH="$TARGETARCH" go build -o /datastore-schema-editor ./cmd/datastore-schema-editor

FROM scratch
COPY LICENSE /licenses/LICENSE.txt
COPY THIRD_PARTY_NOTICES.txt /licenses/
COPY --from=backend /datastore-schema-editor /datastore-schema-editor
USER 65532:65532
ENV HTTP_ADDR=0.0.0.0:8080
EXPOSE 8080
ENTRYPOINT ["/datastore-schema-editor"]
