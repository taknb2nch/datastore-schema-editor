.PHONY: review-preview review

review-preview:
	@python3 scripts/review.py --preview

review:
	@python3 scripts/review.py

.PHONY: build test clean test-chrome

node_modules/.installed: package.json package-lock.json
	npm ci --no-audit --no-fund
	touch $@

build: frontend
	CGO_ENABLED=0 go build -o bin/schema-editor .

test: build
	npm test
	go test .
	python3 -m unittest discover -s scripts

test-chrome: build
	node tests/chrome.mjs

clean:
	rm -rf bin dist

IMAGE ?= datastore-schema-editor:local
VERSION ?= $(shell git tag --points-at HEAD --sort=-version:refname 2>/dev/null | grep -E '^v[0-9]+[.][0-9]+[.][0-9]+$$' | head -1)
export VERSION := $(or $(VERSION),dev)

.PHONY: version docker test-e2e frontend

version:
	@echo "$(VERSION)"

docker:
	docker build --build-arg VERSION="$(VERSION)" -t "$(IMAGE)" .

test-e2e: test-chrome

frontend: node_modules/.installed
	npm run build
	cp LICENSE dist/LICENSE.txt
	cat "$$(go env GOROOT)/LICENSE" "$$(go env GOROOT)/PATENTS" >> dist/THIRD_PARTY_NOTICES.txt

.PHONY: binaries

binaries: frontend
	mkdir -p bin/release
	set -e; for target in linux/amd64 linux/arm64 darwin/amd64 darwin/arm64 windows/amd64; do \
		os=$${target%/*}; arch=$${target#*/}; suffix=; \
		if [ "$$os" = windows ]; then suffix=.exe; fi; \
		CGO_ENABLED=0 GOOS=$$os GOARCH=$$arch go build -trimpath \
			-o "bin/release/schema-editor-$$os-$$arch$$suffix" .; \
	done
