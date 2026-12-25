.PHONY: review-preview review

review-preview:
	@python3 scripts/review.py --preview

review:
	@python3 scripts/review.py

.PHONY: build test clean test-chrome dev

frontend/node_modules/.installed: frontend/package.json frontend/package-lock.json
	npm --prefix frontend ci --no-audit --no-fund
	touch $@

dev: frontend/node_modules/.installed
	VERSION=dev npm --prefix frontend run dev

build: frontend
	cd backend && CGO_ENABLED=0 go build -o ../bin/datastore-schema-editor ./cmd/datastore-schema-editor

test: build
	npm --prefix frontend test
	cd backend && go test ./...
	python3 -m unittest discover -s scripts

test-chrome: build
	node frontend/tests/chrome.mjs

clean:
	rm -rf bin frontend/dist backend/web/dist

IMAGE ?= datastore-schema-editor:local
VERSION ?= $(shell test -z "$$(git status --porcelain 2>/dev/null)" && git tag --points-at HEAD --sort=-version:refname 2>/dev/null | grep -E '^v[0-9]+[.][0-9]+[.][0-9]+$$' | head -1)
export VERSION := $(or $(VERSION),dev)

.PHONY: version docker test-e2e frontend

version:
	@printf '%s\n' "$$VERSION" | grep -Ex 'dev|v[0-9]+[.][0-9]+[.][0-9]+'

docker: version
	docker build --build-arg VERSION -t "$(IMAGE)" .

test-e2e: test-chrome

frontend: frontend/node_modules/.installed
	GO_NOTICES="$$(go env GOROOT)" npm --prefix frontend run build
	rm -rf backend/web/dist
	cp -R frontend/dist backend/web/dist

.PHONY: binaries

binaries: frontend
	mkdir -p bin/release
	cp backend/web/dist/LICENSE.txt backend/web/dist/THIRD_PARTY_NOTICES.txt bin/release/
	set -e; cd backend; for target in linux/amd64 linux/arm64 darwin/amd64 darwin/arm64 windows/amd64; do \
		os=$${target%/*}; arch=$${target#*/}; suffix=; \
		if [ "$$os" = windows ]; then suffix=.exe; fi; \
		CGO_ENABLED=0 GOOS=$$os GOARCH=$$arch go build -trimpath \
			-o "../bin/release/$$os-$$arch/datastore-schema-editor$$suffix" ./cmd/datastore-schema-editor; \
	done
