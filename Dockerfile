FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS frontend
WORKDIR /src
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY scripts/notices.mjs scripts/
COPY src/ src/
COPY public/ public/
ARG VERSION=dev
RUN npm run build

FROM --platform=$BUILDPLATFORM golang:1.27-bookworm AS backend
WORKDIR /src
COPY LICENSE go.mod main.go ./
COPY --from=frontend /src/dist dist/
ARG TARGETOS
ARG TARGETARCH
RUN cp LICENSE dist/LICENSE.txt && \
    cat "$(go env GOROOT)/LICENSE" "$(go env GOROOT)/PATENTS" >> dist/THIRD_PARTY_NOTICES.txt && \
    CGO_ENABLED=0 GOOS="$TARGETOS" GOARCH="$TARGETARCH" go build -o /schema-editor .

FROM scratch
COPY --from=backend /schema-editor /schema-editor
USER 65532:65532
ENV HTTP_ADDR=0.0.0.0:8080
EXPOSE 8080
ENTRYPOINT ["/schema-editor"]
