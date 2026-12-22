.PHONY: review-preview review

review-preview:
	@python3 scripts/review.py --preview

review:
	@python3 scripts/review.py

.PHONY: build test clean test-chrome

node_modules/.installed: package.json package-lock.json
	npm ci --no-audit --no-fund
	touch $@

build: node_modules/.installed
	npm run build
	go build -o bin/schema-editor .

test: build
	npm test
	go test .
	python3 -m unittest discover -s scripts

test-chrome: build
	node tests/chrome.mjs

clean:
	rm -rf bin dist
